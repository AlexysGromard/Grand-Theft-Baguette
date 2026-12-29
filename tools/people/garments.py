# Patrons des vêtements : ce qu'on découpe sur le corps, l'ampleur, les ourlets, et la place dans la texture.
import numpy as np
from body import INDEX, adjacency, join, normals, smooth, smoothstep, subdivide, submesh, weld
from cloth import Solid, drape, pose_matrices, skinning, standing, unskin
from scipy.sparse.csgraph import connected_components

ARM_Z = 2.6  # emmanchure, à partir de l'axe du corps


def clip(m, field):
    """Coupe le maillage là où field s'annule et garde le côté positif : un ourlet net, pas en dents de scie."""
    m = dict(m, f=field)
    tri = m["tri"]
    s = field[tri] > 0
    n = s.sum(1)
    whole = tri[n == 3]
    data = {k: v for k, v in m.items() if k != "tri"}
    extra, faces, count = [], [whole], len(field)
    for want in (1, 2):
        t, q = tri[n == want], s[n == want]
        if not len(t):
            continue
        # le sommet seul de son côté passe en premier
        lone = np.argmax(q if want == 1 else ~q, 1)
        t = np.take_along_axis(t, (lone[:, None] + np.arange(3)) % 3, 1)
        cut = []
        for other in (1, 2):
            a, b = t[:, 0], t[:, other]
            k = field[a] / (field[a] - field[b])
            extra.append({x: v[a] + (v[b] - v[a]) * k.reshape(-1, *[1] * (v.ndim - 1)) for x, v in data.items()})
            cut.append(np.arange(len(t)) + count)
            count += len(t)
        if want == 1:
            faces.append(np.stack([t[:, 0], cut[0], cut[1]], 1))
        else:
            faces.append(np.stack([cut[0], t[:, 1], t[:, 2]], 1))
            faces.append(np.stack([cut[0], t[:, 2], cut[1]], 1))
    out = {k: np.concatenate([v] + [e[k] for e in extra]) for k, v in data.items()}
    out["tri"] = np.concatenate(faces)
    # soude les points de coupe presque confondus, puis retire les triangles écrasés
    out = submesh(out, np.ones(len(out["tri"]), bool))
    out.pop("f")
    return out


def sew(m, eps=0.02):
    """Une seule copie de chaque sommet : le vêtement a ses propres UV, celles du corps ne servent plus."""
    first, inv = weld(m["pos"], eps)
    tri = inv[m["tri"]]
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    out = {k: v[first] for k, v in m.items() if k != "tri"}
    out["tri"] = tri[ok]
    return submesh(out, np.ones(ok.sum(), bool))


def largest(m):
    """Ne garde que le plus grand morceau d'un seul tenant."""
    _, part = connected_components(adjacency(m["tri"], len(m["pos"])))
    return submesh(m, part[m["tri"][:, 0]] == np.bincount(part).argmax())


def border(tri):
    """Arêtes orientées du bord."""
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    seen = set(map(tuple, e.tolist()))
    return np.array([x for x in map(tuple, e.tolist()) if (x[1], x[0]) not in seen])


def extend(m, pick, rows, step):
    """Prolonge le bord choisi par des rangées de tissu libre ; step(positions, rang) donne la rangée suivante."""
    edges = border(m["tri"])
    edges = edges[pick(m["pos"][edges].mean(1))]
    ids = np.unique(edges)
    at = {v: i for i, v in enumerate(ids)}
    counts = np.unique(edges, return_counts=True)[1]
    if (counts != 2).any():
        print("ourlet ouvert :", (counts != 2).sum())
    loop = np.array([[at[a], at[b]] for a, b in edges])
    out, prev, pos = [m], ids, m["pos"][ids]
    data = {k: [v] for k, v in m.items() if k != "tri"}
    tri, n = [m["tri"]], len(m["pos"])
    for r in range(rows):
        pos = step(pos, r)
        for k, v in data.items():
            v.append(pos if k == "pos" else m[k][ids])
        now = np.arange(len(ids)) + n
        n += len(ids)
        a, b = loop[:, 0], loop[:, 1]
        tri += [np.stack([prev[b], prev[a], now[a]], 1), np.stack([prev[b], now[a], now[b]], 1)]
        prev = now
    del out
    return {k: np.concatenate(v) for k, v in data.items()} | {"tri": np.concatenate(tri)}


def skirt_weights(m, joint, top):
    """Un pan libre suit les deux cuisses à la fois : chacune de son côté, à moitié au milieu."""
    p = m["pos"]
    k = 0.85 * smoothstep(top + 0.6, top - 2.2, p[:, 1])[:, None]
    right = (0.5 + 0.5 * np.tanh(p[:, 2] / 0.9))[:, None]
    w = m["w"] * (1 - k)
    w[:, [INDEX["pelvis"]]] += k * 0.15
    w[:, [INDEX["thigh_r"]]] += k * 0.85 * right
    w[:, [INDEX["thigh_l"]]] += k * 0.85 * (1 - right)
    for b in ("calf_l", "calf_r"):
        w[:, INDEX["thigh" + b[4:]]] += w[:, INDEX[b]]
        w[:, INDEX[b]] = 0
    m["w"] = w / w.sum(1, keepdims=True)


class Tailor:
    """Taille les vêtements d'un corps. Chaque vêtement : pos, tri, w, fab (repère du tissu) et region."""

    def __init__(self, body):
        self.body = body
        hi = subdivide({k: body.skin[k] for k in ("pos", "uv", "tri", "w")})
        self.hi = smooth(hi, 12)
        self.pose = pose_matrices(body.joint, standing())
        self.shoes = self.shoe()
        solid = join([{k: self.hi[k] for k in ("pos", "tri", "w")}, {k: self.shoes[k] for k in ("pos", "tri", "w")}])
        self.posed = skinning(solid["w"], self.pose, solid["pos"])[1]
        self.solid = Solid(self.posed, solid["tri"])
        self.j = {b: body.joint[i] for b, i in INDEX.items()}

    def shoe(self):
        """Basket : des sections le long du pied, de la semelle au cou-de-pied."""
        foot = self.hi["pos"][(self.hi["pos"][:, 1] < 1.2) & (self.hi["pos"][:, 2] > 0)]
        x0, x1 = foot[:, 0].min() - 0.12, foot[:, 0].max() + 0.2
        n, around, parts = 26, 22, []
        t = (1 - np.cos(np.linspace(0, np.pi, n))) / 2
        x = x0 + (x1 - x0) * t
        mid, half = np.zeros(n), np.zeros(n)
        for i, v in enumerate(x):
            z = foot[np.abs(foot[:, 0] - np.clip(v, x0 + 0.35, x1 - 0.55)) < 0.18][:, 2]
            mid[i], half[i] = (z.min() + z.max()) / 2, (z.max() - z.min()) / 2 + 0.1
        k = np.array([0.25, 0.5, 0.25])
        for _ in range(3):
            mid[1:-1] = np.convolve(mid, k, "valid")
            half[1:-1] = np.convolve(half, k, "valid")
        half *= np.sqrt(np.clip(1 - np.abs(2 * t - 1) ** 5, 0.0004, 1))
        top = np.interp(t, [0, 0.03, 0.1, 0.36, 0.5, 0.68, 0.85, 0.96, 1], [0.5, 0.95, 1.55, 1.6, 1.24, 0.92, 0.74, 0.6, 0.4])
        for _ in range(2):
            top[1:-1] = np.convolve(top, k, "valid")
        toe = 0.12 * smoothstep(0.75, 1, t)  # la pointe se relève
        ang = np.linspace(-0.5, 0.5, around + 1) * 2 * np.pi  # 0 : dessus, bords : sous la semelle
        c, s = np.cos(ang), np.sin(ang)
        shape_z, shape_y = np.sign(s) * np.abs(s) ** 0.75, np.sign(c) * np.abs(c) ** 0.8
        pos = np.zeros((n, around + 1, 3))
        for i in range(n):
            y = toe[i] + np.where(shape_y > 0, 0.3 + shape_y * (top[i] - 0.3), 0.3 + shape_y * 0.3)
            taper = np.where(shape_y > 0, 1 - 0.42 * np.clip((y - 0.35) / 1.3, 0, 1) * (top[i] > 1.0), 1.0)
            pos[i] = np.stack([np.full(around + 1, x[i]), y, mid[i] + shape_z * half[i] * taper], 1)
        idx = np.arange(n * (around + 1)).reshape(n, -1)
        a, b, d, e = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel()
        tri = np.concatenate([np.stack([a, d, b], 1), np.stack([a, e, d], 1)])
        uv = np.stack(np.meshgrid(t, np.linspace(0, 1, around + 1), indexing="ij"), -1).reshape(-1, 2)
        for side, sign in (("r", 1), ("l", -1)):
            p = pos.reshape(-1, 3) * [1, 1, sign]
            w = np.zeros((len(p), len(self.body.joint)))
            k = smoothstep(0.1, 1.0, p[:, 0] - self.body.joint[INDEX[f"ball_{side}"]][0] + 0.55)
            w[:, INDEX[f"ball_{side}"]], w[:, INDEX[f"foot_{side}"]] = k, 1 - k
            parts.append({"pos": p, "tri": tri if sign > 0 else tri[:, ::-1], "w": w, "fab": uv.copy()})
        return join(parts)

    def cut(self, field, extra=1):
        """Surface du corps où field est positif, affinée pour porter des plis."""
        m = {k: self.hi[k] for k in ("pos", "tri", "w")}
        t = field(m["pos"])[m["tri"]]
        m = submesh(m, (t > -0.4).any(1))
        for _ in range(extra):
            m = subdivide(m)
        smooth(m, 20)
        m = largest(sew(clip(m, field(m["pos"]))))
        m["w"] /= m["w"].sum(1, keepdims=True)
        return m

    def ring(self, p):
        """Distance à l'axe du cou, qui penche vers l'avant : l'encolure est plus basse devant."""
        neck = self.j["neck"]
        x = p[:, 0] - neck[0] - 0.32 + 0.1 * (p[:, 1] - neck[1])
        return np.hypot(np.where(x < 0, x * 1.4, x * 0.92), p[:, 2])

    def fall(self, m, start, rest, pinned, **kw):
        """Simule en pose debout puis revient à la pose de repos."""
        a, posed = skinning(m["w"], self.pose, start)
        if "thick" not in kw:
            kw["thick"] = 0.12
        out = drape(dict(m, pos=start), self.solid, posed, rest, pinned, **kw)
        m["worn"] = out
        m["pos"] = unskin(m["w"], self.pose, out)
        return m

    # ----- bas

    def trousers(self):
        j = self.j
        waist, knee = 14.0 / 24 * self.hi["pos"][:, 1].max(), j["calf_r"][1]
        m = self.cut(lambda p: np.minimum(waist - p[:, 1], np.minimum(p[:, 1] - 2.3, 5 - np.abs(p[:, 2]))))
        zc = j["thigh_r"][2]

        def axis(p):
            y = p[:, 1]
            x = np.interp(y, [0.8, j["foot_r"][1], knee, j["thigh_r"][1]], [j["foot_r"][0] + 0.25, j["foot_r"][0] + 0.2, j["calf_r"][0], j["thigh_r"][0]])
            return np.stack([x, y, np.sign(p[:, 2]) * zc], 1)

        # du tissu libre sous la cheville, jusqu'à la chaussure
        m = extend(m, lambda p: p[:, 1] < 3, 2, lambda p, r: p - [0, 0.26, 0])
        p = m["pos"]
        ax = axis(p)
        d = p - ax
        r = np.linalg.norm(d, axis=1, keepdims=True)
        female = self.body.sex == "f"
        wide = np.interp(p[:, 1], [0, 3, knee, 10, 13], [0.8, 0.8, 0.9, 1.15, 1.45] if female else [0.92, 0.92, 1.02, 1.3, 1.55])
        leg = smoothstep(j["thigh_r"][1] - 0.4, j["thigh_r"][1] - 2.2, p[:, 1])[:, None]
        body = p + normals(p, m["tri"]) * 0.14
        start = body + (ax + d / r * np.maximum(r + 0.16, wide[:, None]) - body) * leg

        def rest(a, b):
            e = start[a] - start[b]
            y = (start[a] + start[b])[:, 1] / 2
            tall = np.interp(y, [0.6, 3, knee - 1, knee + 1, 11, 14], [1.12, 1.1, 1.06, 1.06, 1.05, 1.0])
            return np.sqrt((e[:, 1] * tall) ** 2 + (e[:, 0] ** 2 + e[:, 2] ** 2) * 1.05)

        self.fall(m, start, rest, p[:, 1] > waist - 0.25, steps=320, gravity=0.0045)
        self.solid = self.solid.wear(m["worn"], m["tri"])  # les hauts tombent par-dessus
        # angle 0 : couture extérieure ; l'entrejambe est aux bords
        m["fabs"] = np.stack([np.stack([np.arctan2(d[:, 0], (p[:, 2] - s * zc) * s), p[:, 1]], 1) for s in (1, -1)])
        m["region"] = np.where(p[:, 2] > 0, 0, 1)
        return m

    # ----- hauts

    def top(self, sleeve, hem, loose, collar=1.12, rows=0, thick=0.16, cuff=1.0, long=1.1, fall=0.6, rib=0.0):
        """sleeve : fin de la manche (part du bras) ; hem : bas du vêtement ; loose : ampleur (1 : près du corps)."""
        j = self.j
        neck, sh, hand = j["neck"], j["upperarm_r"], j["hand_r"]
        end = sh[2] + (hand[2] - sh[2]) * sleeve
        crotch = j["thigh_r"][1] - 0.3

        def field(p):
            # encolure : au ras du cou, sans descendre sur la poitrine
            round_ = np.maximum(self.ring(p) - collar, neck[1] - 0.3 + 0.5 * np.minimum(np.abs(p[:, 2]), 1.3) ** 2 - p[:, 1])
            f = np.where(p[:, 1] > sh[1] - 1, np.minimum(round_, neck[1] + 0.9 - p[:, 1]), 9)
            return np.minimum(np.minimum(f, p[:, 1] - max(hem, crotch)), end - np.abs(p[:, 2]))

        m = self.cut(field)
        flat = max(hem, crotch)
        if rows:
            m = extend(m, lambda p: (p[:, 1] < flat + 0.3) & (np.abs(p[:, 2]) < 4), rows, lambda p, r: p - [0, (flat - hem) / rows, 0])
            skirt_weights(m, j, crotch)
        p = m["pos"]
        z = np.abs(p[:, 2])
        arm = smoothstep(sh[2] - 0.2, sh[2] + 0.8, z)[:, None]
        n = normals(p, m["tri"])
        # buste : un cylindre aplati qui tombe droit depuis la poitrine
        ang = np.arctan2(p[:, 2], p[:, 0] - neck[0])
        c = np.array([j["spine_02"][0] - 0.1, 0, 0])
        d = (p - c) * [1, 0, 1]
        r = np.linalg.norm(d, axis=1)
        dirs, ref = np.linspace(-np.pi, np.pi, 49), []
        for a0 in dirs:
            near = np.abs((ang - a0 + np.pi) % (2 * np.pi) - np.pi) < 0.2
            chest = near & (np.abs(p[:, 1] - (sh[1] - 2.4)) < 1.2) & (z < sh[2])
            hips = near & (p[:, 1] < crotch + 1.4) & (z < 4)
            ref.append(max(r[chest].max(initial=1.2) * 0.97, r[hips].max(initial=1.2)))
        straight = np.interp(ang, dirs, ref)
        low = smoothstep(sh[1] - 1.8, sh[1] - 3.6, p[:, 1])
        grow = np.maximum(r + 0.16, r + (straight - r) * fall * low) * (1 + (loose - 1) * low * 0.7)
        torso = p + n * 0.18
        torso = torso + (c + d / np.maximum(r, 0.3)[:, None] * grow[:, None] + p * [0, 1, 0] - torso) * low[:, None]
        # manches : un tube autour de l'os
        ax = np.stack([np.full(len(p), sh[0]), np.full(len(p), sh[1]), p[:, 2]], 1)
        e = p - ax
        q = np.linalg.norm(e, axis=1, keepdims=True)
        wide = np.interp(z, [sh[2], sh[2] + 1.6, j["lowerarm_r"][2], hand[2]], np.array([1.0, 0.92, 0.82, 0.68 * cuff]) * loose)
        if self.body.sex == "f":
            wide = wide * 0.9
        tube = ax + e / np.maximum(q, 0.05) * np.maximum(q + 0.13, wide[:, None])
        start = torso + (tube - torso) * arm

        def rest(a, b):
            v = start[a] - start[b]
            za, y = np.abs(start[a] + start[b])[:, 2] / 2, (start[a] + start[b])[:, 1] / 2
            on = smoothstep(sh[2], sh[2] + 0.6, za)
            along = 1 + (long + 0.06 - 1) * on * smoothstep(sh[2] + 1, hand[2], za) + 0.05 * on
            tall = 1 + 0.05 * smoothstep(sh[1] - 2, sh[1] - 5, y) * (1 - on)
            # bord-côte : l'ourlet et les poignets serrent
            tight = 1 - rib * np.maximum(on * smoothstep(end - 0.5, end - 0.35, za), (1 - on) * smoothstep(hem + 0.75, hem + 0.6, y))
            around = np.hypot(v[:, 0], np.where(on > 0.5, v[:, 1], v[:, 2])) * tight
            return np.hypot(around, np.where(on > 0.5, v[:, 2] * along, v[:, 1] * tall))

        pinned = (np.maximum(self.ring(p) - collar, neck[1] - 0.3 + 0.5 * np.minimum(np.abs(p[:, 2]), 1.3) ** 2 - p[:, 1]) < 0.2) & (p[:, 1] > sh[1] - 1)
        self.fall(m, start, rest, pinned, thick=np.where(z > sh[2] + 0.5, np.minimum(thick, 0.16), thick), steps=320, gravity=0.0045)
        torso_v = p[:, 1] - 0.55 * np.hypot(p[:, 0], p[:, 2]) * smoothstep(sh[1] - 1.5, sh[1] + 0.4, p[:, 1])
        sleeve_uv = np.stack([np.arctan2(e[:, 0], e[:, 1]), z], 1)
        m["fabs"] = np.stack([np.stack([ang, torso_v], 1), sleeve_uv, sleeve_uv])
        m["region"] = np.where(p[:, 2] > ARM_Z, 1, np.where(p[:, 2] < -ARM_Z, 2, 0))
        return m

    def skirt(self, hem=7.4):
        """Jupe droite, un peu évasée, jusqu'au genou."""
        j = self.j
        waist, crotch = 14.0 / 24 * self.hi["pos"][:, 1].max(), j["thigh_r"][1] - 0.3
        m = self.cut(lambda p: np.minimum(waist - p[:, 1], np.minimum(p[:, 1] - crotch, 5 - np.abs(p[:, 2]))))
        rows = 14
        m = extend(m, lambda p: p[:, 1] < crotch + 0.3, rows, lambda p, r: p - [0, (crotch - hem) / rows, 0])
        skirt_weights(m, j, crotch)
        p = m["pos"]
        c = np.array([j["pelvis"][0], 0, 0])
        d = (p - c) * [1, 0, 1]
        r = np.linalg.norm(d, axis=1, keepdims=True)
        flare = (1 + 0.3 * smoothstep(crotch + 1.5, hem, p[:, 1]))[:, None]
        round_ = np.hypot(d[:, 0] / 1.75, d[:, 2] / 2.15)[:, None]  # au ras de l'entrejambe, le corps n'est plus un ovale
        k = smoothstep(crotch + 1.6, crotch, p[:, 1])[:, None]
        start = c + p * [0, 1, 0] + d / np.maximum(r, 0.1) * ((r + 0.12) * (1 - k) + r / np.maximum(round_, 0.1) * k) * flare

        def rest(a, b):
            v = start[a] - start[b]
            return np.linalg.norm(v, axis=1) * 1.03

        self.fall(m, start, rest, p[:, 1] > waist - 0.25, steps=320, gravity=0.0045)
        m["fabs"] = np.stack([np.arctan2(d[:, 2], d[:, 0]), p[:, 1]], 1)[None]
        m["region"] = np.zeros(len(p), int)
        return m
