# Accessoires : coiffures, chapeaux, casques, sacs, poussette, chien... Chacun tient à un os.
import numpy as np
from body import INDEX, normals, smooth, smoothstep, submesh, weld
from mesh import simplify, soft_normals

# matières : une couleur par personnage pour les premières, fixe pour les autres (src/render/three/crowd.js)
SKIN, EYE, TOP, BOTTOM, SHOES, HAIR, HAT, BAG, DARK, METAL, WOOD, CRUST, GEAR, WHITE = range(14)
EXTRA = 7  # os ajoutés à l'affichage (build.py)


def grid(pos, closed=True):
    """Surface d'une grille de points (anneaux x tour)."""
    n, k = pos.shape[:2]
    i = np.arange(n * k).reshape(n, k)
    j = np.roll(i, -1, 1) if closed else i[:, 1:]
    i0, i1, j0, j1 = i[:-1, : j.shape[1]].ravel(), i[1:, : j.shape[1]].ravel(), j[:-1].ravel(), j[1:].ravel()
    return pos.reshape(-1, 3), np.concatenate([np.stack([i0, j0, j1], 1), np.stack([i0, j1, i1], 1)])


def part(pos, tri, bone, mat, uv=None, w=None):
    pos = np.asarray(pos, float)
    if w is None:
        w = np.zeros((len(pos), len(INDEX) + EXTRA))
        w[:, bone] = 1
    return {
        "pos": pos,
        "tri": np.asarray(tri),
        "nrm": normals(pos, np.asarray(tri)),
        "uv": np.zeros((len(pos), 2)) if uv is None else uv,
        "fab": np.zeros((len(pos), 2)),
        "w": w,
        "mat": np.full(len(pos), mat),
    }


def outward(pos, tri, c):
    """Oriente les triangles vers l'extérieur du point c."""
    n = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    flip = (n * (pos[tri].mean(1) - c)).sum() < 0
    return tri[:, ::-1] if flip else tri


def lathe(profile, c, bone, mat, sides=16, squash=(1, 1), tilt=0.0):
    """Révolution : profile est une liste (rayon, hauteur) ; squash étire vers l'avant et sur les côtés."""
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    p = np.array([[[r * np.cos(t) * squash[0], y, r * np.sin(t) * squash[1]] for t in a] for r, y in profile])
    pos, tri = grid(p)
    s, k = np.sin(tilt), np.cos(tilt)
    pos = np.stack([pos[:, 0] * k - pos[:, 1] * s, pos[:, 0] * s + pos[:, 1] * k, pos[:, 2]], 1)
    return part(pos + c, tri[:, ::-1] if profile[-1][1] > profile[0][1] else tri, bone, mat)


def tube(path, r, bone, mat, sides=6, cap=True):
    path = np.asarray(path, float)
    r = np.broadcast_to(r, len(path)).astype(float)
    d = np.gradient(path, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    u = np.cross(d[0], [0, 1.0, 0] if abs(d[0][1]) < 0.9 else [1.0, 0, 0])
    rings = []
    for p, t, q in zip(path, d, r):
        u = u - t * (u @ t)  # le repère suit la courbe sans se tordre
        u /= np.linalg.norm(u)
        v = np.cross(t, u)
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        rings.append(p + q * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v))
    if cap:
        rings = [np.tile(path[0], (sides, 1))] + rings + [np.tile(path[-1], (sides, 1))]
    pos, tri = grid(np.array(rings))
    return part(pos, tri[:, ::-1], bone, mat)


def block(c, size, bone, mat, bevel=0.12, turn=(0, 0, 0)):
    """Pavé aux arêtes adoucies."""
    n = 5
    g = np.linspace(-1, 1, n)
    pos, tri = [], []
    for axis in range(3):
        for s in (-1, 1):
            a, b = np.meshgrid(g, g, indexing="ij")
            f = np.zeros((n, n, 3))
            f[..., axis], f[..., (axis + 1) % 3], f[..., (axis + 2) % 3] = s, a, b
            p, t = grid(f, closed=False)
            tri.append((t if s > 0 else t[:, ::-1]) + sum(map(len, pos)))
            pos.append(p)
    pos, tri = np.concatenate(pos), np.concatenate(tri)
    half = np.array(size) / 2
    b = min(bevel, half.min() * 0.9)
    core = np.clip(np.sign(pos) * np.where(np.abs(pos) > 0.9, 1, np.where(np.abs(pos) > 0.2, 1 - 0.0, 0)), -1, 1) * (half - b)
    d = np.where(np.abs(pos) > 0.9, np.sign(pos), 0)
    d = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    pos = core + d * b
    for axis, a in enumerate(turn):
        if a:
            i, j = (axis + 1) % 3, (axis + 2) % 3
            pi, pj = pos[:, i].copy(), pos[:, j].copy()
            pos[:, i], pos[:, j] = pi * np.cos(a) - pj * np.sin(a), pi * np.sin(a) + pj * np.cos(a)
    out = part(pos + c, tri, bone, mat)
    first, inv = weld(out["pos"])
    t = inv[tri]
    ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
    out = {k: v[first] for k, v in out.items() if k != "tri"} | {"tri": t[ok]}
    out["nrm"] = normals(out["pos"], out["tri"])
    return out


def merge(parts):
    n, tri = 0, []
    for p in parts:
        tri.append(p["tri"] + n)
        n += len(p["pos"])
    return {k: np.concatenate([p[k] for p in parts]) for k in parts[0] if k != "tri"} | {"tri": np.concatenate(tri)}


def arc(c, r, a0, a1, n, squash=(1, 1), dy=lambda t: 0):
    t = np.linspace(a0, a1, n)
    return np.stack([c[0] + r * np.cos(t) * squash[0], c[1] + np.array([dy(x) for x in t]), c[2] + r * np.sin(t) * squash[1]], 1)


def shell(tailor, keep, off, steps, target, mat, weights=True):
    """Coque posée sur le corps (gilet, protections) : la surface choisie, lissée puis épaissie."""
    m = {k: tailor.hi[k] for k in ("pos", "uv", "tri", "w")}
    m = submesh(m, keep(m["pos"][m["tri"]].mean(1)))
    m = {k: v.copy() for k, v in m.items()}
    n = soft_normals(m["pos"], m["tri"], 30)
    m["pos"] = m["pos"] + n * off
    smooth(m, steps)
    m["nrm"] = soft_normals(m["pos"], m["tri"], 6)
    m["uv"] = m["uv"] * 0
    m = simplify(m, target, 0)
    w = np.zeros((len(m["pos"]), len(INDEX) + EXTRA))
    w[:, : len(INDEX)] = m["w"]
    # le bord replié vers le corps donne l'épaisseur
    out = part(m["pos"], m["tri"], 0, mat, w=w)
    out["nrm"] = m["nrm"]
    return out


def dog(root):
    """Chien : des boules fondues entre elles, puis une peau."""
    from skimage.measure import marching_cubes

    def cap(p, a, b, ra, rb):
        a, b = np.array(a, float), np.array(b, float)
        k = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        return np.linalg.norm(p - a - k[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * k)

    limbs = {(x, z): [((x, 4.4, z * 0.85), (x - 0.35 * np.sign(x), 2.4, z), 0.75, 0.42), ((x - 0.35 * np.sign(x), 2.4, z), (x, 0.35, z), 0.42, 0.34), ((x, 0.35, z), (x + 0.5, 0.25, z), 0.36, 0.3)] for x in (-2.7, 2.7) for z in (-0.8, 0.8)}
    solid = [
        ((-2.6, 5, 0), (0, 4.8, 0), 1.15, 1.2), ((0, 4.8, 0), (2.7, 5.1, 0), 1.2, 1.45), ((2.8, 5.6, 0), (4.2, 7.6, 0), 1.0, 0.8),
        ((4.3, 7.9, 0), (4.9, 7.9, 0), 0.95, 0.85), ((4.9, 7.6, 0), (6.6, 7.3, 0), 0.62, 0.42), ((-3.4, 5.4, 0), (-5.6, 7.2, 0), 0.38, 0.16),
        ((4.1, 8.4, 0.75), (3.7, 7.3, 1.15), 0.32, 0.22), ((4.1, 8.4, -0.75), (3.7, 7.3, -1.15), 0.32, 0.22),
    ]  # fmt: skip
    step = 0.17
    lo = np.array([-6.4, -0.4, -2.4])
    shape = (np.array([14, 10.4, 4.8]) / step).astype(int)
    p = lo + np.stack(np.meshgrid(*[np.arange(s) for s in shape], indexing="ij"), -1) * step
    d = np.full(shape, 9.0)
    for c in solid + [c for v in limbs.values() for c in v]:
        e = cap(p, *c)
        h = np.clip(0.5 + 0.5 * (e - d) / 0.45, 0, 1)
        d = e + (d - e) * h - 0.45 * h * (1 - h)
    pos, tri, _, _ = marching_cubes(d, 0)
    pos = lo + pos * step
    m = {"pos": pos, "tri": outward(pos, tri.astype(int), pos.mean(0)), "uv": np.zeros((len(pos), 2))}
    m["nrm"] = soft_normals(pos, m["tri"], 2)
    m = simplify(m, 520, 0)
    w = np.zeros((len(m["pos"]), len(INDEX) + EXTRA))
    w[:, root] = 1
    for i, (x, z) in enumerate(limbs):
        k = smoothstep(4.6, 3.4, m["pos"][:, 1]) * (np.abs(m["pos"][:, 0] - x) < 1.6) * (np.sign(m["pos"][:, 2]) == np.sign(z))
        w[:, root + 1 + i] = k
        w[:, root] -= k
    out = part(m["pos"], m["tri"], 0, BAG, w=w)
    out["nrm"] = m["nrm"]
    return out
