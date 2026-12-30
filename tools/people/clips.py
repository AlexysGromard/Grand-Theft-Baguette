# Animations : rotations locales par rapport à la pose de repos (elles vont donc à tous les corps), et bassin.
import numpy as np
from body import BONES, INDEX, PARENT, sources
from gltf import Gltf, qinv, qmul, qrot, to_game

FPS = 30
# nom dans le jeu : (fichier, clip ou suite de clips, boucle)
CLIPS = {
    "idle": (1, "Idle_Loop", True),
    "talk": (1, "Idle_Talking_Loop", True),
    "arms": (2, "Idle_FoldArms_Loop", True),
    "leap": (1, "Jump_Start", False),
    "air": (1, "Jump_Loop", True),
    "land": (1, "Jump_Land", False),
    "jab": (1, "Punch_Jab", False),
    "cross": (1, "Punch_Cross", False),
    "hook": (2, "Melee_Hook+Melee_Hook_Rec", False),
    "aim": (1, "Pistol_Aim_Neutral", False),
    "chest": (1, "Hit_Chest", False),
    "head": (1, "Hit_Head", False),
    "death": (1, "Death01", False),
    "rise": (2, "LayToIdle", False),
    "drive": (1, "Driving_Loop", True),
    "sit": (1, "Sitting_Idle_Loop", True),
    "chat": (1, "Sitting_Talking_Loop", True),
    "crouch": (1, "Crouch_Idle_Loop", True),
}


def qnlerp(a, b, k):
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    q = a + (b - a) * k
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def fk(joint, local, hip):
    """Rotations et positions des os dans le repère du personnage ; local : (images, os, 4), hip : (images, 3)."""
    q, p = np.zeros_like(local), np.zeros(local.shape[:2] + (3,))
    for i, b in enumerate(BONES):
        if PARENT[b] is None:
            q[:, i], p[:, i] = local[:, i], joint[i] + hip
        else:
            k = INDEX[PARENT[b]]
            q[:, i], p[:, i] = qmul(q[:, k], local[:, i]), p[:, k] + qrot(q[:, k], joint[i] - joint[k])
    return q, p


def locals_of(q):
    out = np.zeros_like(q)
    for i, b in enumerate(BONES):
        out[:, i] = q[:, i] if PARENT[b] is None else qmul(qinv(q[:, INDEX[PARENT[b]]]), q[:, i])
    return out


class Library:
    def __init__(self, paths, body):
        self.files = [Gltf(p) for p in paths]
        self.body = body
        self.rest = [g.rest() for g in self.files]

    def read(self, file, name):
        parts = [self.read_one(file, n) for n in name.split("+")]
        return tuple(np.concatenate(v) for v in zip(*parts))

    def read_one(self, file, name):
        g, rest = self.files[file - 1], self.rest[file - 1]
        _, frames = g.clip(name, FPS)
        q = np.zeros((len(frames), len(BONES), 4))
        for i, b in enumerate(BONES):
            src = sources(b)[0]
            r = qinv(rest[src][0])
            for f, w in enumerate(frames):
                d = qmul(w[src][0], r)
                q[f, i] = np.append(to_game(d[:3]), d[3])
        j = self.body.joint
        ratio = j[INDEX["thigh_r"]][1] / to_game(rest["thigh_r"][1])[1]
        hip = np.array([to_game(w["pelvis"][1] - rest["pelvis"][1]) for w in frames]) * ratio
        return locals_of(q), hip

    def feet(self, local, hip):
        """Point d'appui de chaque pied (l'avant et le talon), à chaque image."""
        q, p = fk(self.body.joint, local, hip)
        out = []
        for s in "rl":
            f, b = INDEX[f"foot_{s}"], INDEX[f"ball_{s}"]
            sole = p[:, b] + qrot(q[:, b], np.array([0.3, -0.25, 0]))
            heel = p[:, f] + qrot(q[:, f], np.array([-0.55, -self.body.joint[f][1] + 0.05, 0]))
            out.append(np.stack([heel, sole], 1))
        return np.array(out)  # pied, image, (talon, pointe), xyz


def resample(local, hip, n):
    x = np.linspace(0, len(local) - 1, n + 1)
    i = np.minimum(x.astype(int), len(local) - 2)
    f = (x - i)[:, None]
    return qnlerp(local[i], local[i + 1], f[:, None]), hip[i] + (hip[i + 1] - hip[i]) * f


def between(a, b):
    """Plus petite rotation qui amène la direction a sur b."""
    a, b = a / np.linalg.norm(a, axis=-1, keepdims=True), b / np.linalg.norm(b, axis=-1, keepdims=True)
    q = np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1)
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def solve_leg(joint, q, p, side, target):
    """Amène la cheville sur target en pliant la hanche et le genou, sans tourner le pied."""
    t, c, f, b = (INDEX[f"{n}_{side}"] for n in ("thigh", "calf", "foot", "ball"))
    l1, l2 = np.linalg.norm(joint[c] - joint[t]), np.linalg.norm(joint[f] - joint[c])
    hip, knee, ankle = p[:, t], p[:, c], p[:, f]
    v = target - hip
    d = np.clip(np.linalg.norm(v, axis=1, keepdims=True), 0.3, (l1 + l2) * 0.9995)
    v = v / np.linalg.norm(v, axis=1, keepdims=True)
    # le genou reste dans son plan
    pole = knee - hip
    pole = pole - v * (pole * v).sum(1, keepdims=True)
    pole += [1e-3, 0, 0]
    pole /= np.linalg.norm(pole, axis=1, keepdims=True)
    x = (l1**2 - l2**2 + d**2) / (2 * d)
    y = np.sqrt(np.maximum(l1**2 - x**2, 0))
    k2 = hip + v * x + pole * y
    a2 = hip + v * d
    q, p = q.copy(), p.copy()
    q[:, t] = qmul(between(knee - hip, k2 - hip), q[:, t])
    q[:, c] = qmul(between(ankle - knee, a2 - k2), q[:, c])
    p[:, b] += a2 - ankle
    p[:, c], p[:, f] = k2, a2
    return q, p


def runs(on):
    """Intervalle d'appui dans une boucle : (début, longueur) du plus long."""
    n = len(on)
    best = (0, 0)
    for s in range(n):
        k = 0
        while k < n and on[(s + k) % n]:
            k += 1
        if k > best[1]:
            best = (s, k)
    return best


def gait(joint, local, hip, frames=32):
    """
    Pas sans glissement : pendant l'appui, la pointe du pied recule exactement à la vitesse du sol. Renvoie la
    boucle (frames + 1 images), la longueur du cycle en unités et le glissement restant.
    """
    local, hip = resample(local, hip, frames)
    q, p = fk(joint, local, hip)
    q, p, hip = q[:-1], p[:-1], hip[:-1]
    t = np.arange(frames)
    spans, speed = {}, []
    for s in "rl":
        b, f = INDEX[f"ball_{s}"], INDEX[f"foot_{s}"]
        tip = p[:, b] + qrot(q[:, b], np.array([0.3, -0.25, 0]))
        v = (np.roll(tip[:, 0], -1) - np.roll(tip[:, 0], 1)) / 2
        on = (tip[:, 1] < tip[:, 1].min() + 0.5) & (v < 0.25 * v.min())
        spans[s] = runs(on)
        k = (spans[s][0] + np.arange(spans[s][1])) % frames
        speed.append(np.median(-v[k]))
    V = np.mean(speed)
    for s in "rl":
        b, f = INDEX[f"ball_{s}"], INDEX[f"foot_{s}"]
        s0, n = spans[s]
        k = (s0 + np.arange(n)) % frames
        ball, i = p[:, b].copy(), np.arange(n)
        want = ball[k].copy()
        want[:, 0] = np.mean(ball[k, 0] + V * i) - V * i
        want[:, 2] = ball[k, 2].mean()
        tip = p[:, b] + qrot(q[:, b], np.array([0.3, -0.25, 0]))
        heel = p[:, f] + qrot(q[:, f], np.array([-0.55, -joint[f][1] + 0.05, 0]))
        low = np.minimum(tip[:, 1], heel[:, 1])
        delta = np.zeros((frames, 3))
        delta[k] = want - ball[k]
        delta[k, 1] = -low[k]
        # hors appui, la correction passe doucement d'un bout à l'autre
        m = frames - n
        a, c = delta[k[-1]], delta[k[0]]
        for j in range(1, m + 1):
            x = j / (m + 1)
            x = x * x * (3 - 2 * x)
            i2 = (s0 + n - 1 + j) % frames
            delta[i2] = a * (1 - x) + c * x
            delta[i2, 1] = max(delta[i2, 1], -low[i2])
        q, p = solve_leg(joint, q, p, s, p[:, f] + delta)
    slip = []
    for s in "rl":
        k = (spans[s][0] + np.arange(spans[s][1])) % frames
        x = p[k, INDEX[f"ball_{s}"], 0] + V * np.arange(len(k))
        slip.append(x.max() - x.min())
    out = locals_of(q)
    # le pas commence quand le pied droit se pose
    o = spans["r"][0]
    k = np.append((t + o) % frames, o)
    return out[k], hip[k], V * frames, max(slip), spans


def longer(local, k):
    """Marche plus allongée : les cuisses et les bras balancent k fois plus autour de leur position moyenne."""
    out = local.copy()
    for b in ("thigh_l", "thigh_r", "upperarm_l", "upperarm_r"):
        q = local[:, INDEX[b]]
        q = q * np.sign((q * q[0]).sum(1, keepdims=True))
        mean = q.mean(0) / np.linalg.norm(q.mean(0))
        d = qmul(q, qinv(mean))
        d[:, :3] *= k if b.startswith("thigh") else 0.5 + 0.5 * k
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        out[:, INDEX[b]] = qmul(d, np.tile(mean, (len(q), 1)))
    return out


def gaits(lib):
    """Quatre allures de même phase, du pas de promenade au sprint : elles se mélangent selon la vitesse."""
    joint = lib.body.joint
    walk, jog, sprint = (gait(joint, *lib.read(1, n)) for n in ("Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop"))
    mix = lambda k: (qnlerp(walk[0], jog[0], k), walk[1] + (jog[1] - walk[1]) * k)
    q, h = mix(0.06)
    return {
        "walk": walk,
        "stride": gait(joint, longer(q, 1.42), h),
        "jog": gait(joint, *mix(0.7)),
        "sprint": sprint,
    }
