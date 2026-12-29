# Vêtements : une surface taillée sur le corps, un peu trop grande, qui tombe sous la gravité (dynamique par
# contraintes de position). Les plis sont donc ceux du tissu, pas un dessin. La simulation se fait bras le long
# du corps, puis le vêtement revient dans la pose de repos du squelette.
import numpy as np
from body import BONES, INDEX, PARENT, adjacency, normals, smoothstep, weld
from gltf import axis_angle, qmul, qrot
from numba import njit
from scipy.spatial import cKDTree


def pose_matrices(joint, turn):
    """Matrices 3x4 d'une pose : turn donne la rotation de quelques os, dans les axes du corps au repos."""
    q = np.tile([0.0, 0, 0, 1], (len(BONES), 1))
    p = joint.copy()
    for i, b in enumerate(BONES):
        mine = turn.get(b, np.array([0.0, 0, 0, 1]))
        if PARENT[b]:
            k = INDEX[PARENT[b]]
            q[i], p[i] = qmul(q[k], mine), p[k] + qrot(q[k], joint[i] - joint[k])
        else:
            q[i] = mine
    m = np.zeros((len(BONES), 3, 4))
    for c in range(3):
        m[:, :, c] = qrot(q, np.eye(3)[c])
    m[:, :, 3] = p - np.einsum("bij,bj->bi", m[:, :, :3], joint)
    return m


def standing(arm=72, elbow=14, leg=2.5):
    """Debout, bras presque le long du corps."""
    r = np.radians
    return {
        "upperarm_l": axis_angle([1, 0, 0], -r(arm)),
        "upperarm_r": axis_angle([1, 0, 0], r(arm)),
        "lowerarm_l": axis_angle([0, 1, 0], -r(elbow)),
        "lowerarm_r": axis_angle([0, 1, 0], r(elbow)),
        "thigh_l": axis_angle([1, 0, 0], r(leg)),
        "thigh_r": axis_angle([1, 0, 0], -r(leg)),
    }


def skinning(w, m, pos):
    a = np.einsum("vb,bij->vij", w, m)
    return a, np.einsum("vij,vj->vi", a[:, :, :3], pos) + a[:, :, 3]


def unskin(w, m, pos):
    a = np.einsum("vb,bij->vij", w, m)
    return np.linalg.solve(a[:, :, :3], (pos - a[:, :, 3])[..., None])[..., 0]


class Solid:
    """Distance signée à un corps fermé, sur une grille."""

    def __init__(self, pos, tri, cell=0.16, pad=2.0):
        n = normals(pos, tri)
        self.lo, self.cell = pos.min(0) - pad, cell
        shape = np.ceil((pos.max(0) + pad - self.lo) / cell).astype(int) + 1
        g = np.stack(np.meshgrid(*[np.arange(s) for s in shape], indexing="ij"), -1).reshape(-1, 3)
        x = self.lo + g * cell
        d, i = cKDTree(pos).query(x, k=4, workers=-1)
        side = np.einsum("nkj,nkj->nk", x[:, None] - pos[i], n[i])
        near = side.mean(1)
        near = np.where(d[:, 0] > 0.6, d[:, 0] * np.sign(near), near)
        self.d = np.minimum(near, x[:, 1] - pos[:, 1].min() - 0.15).reshape(shape)  # et le sol
        self.at = x

    def wear(self, pos, tri):
        """Le même corps avec un vêtement dessus : le suivant passera par-dessus."""
        n, out = normals(pos, tri), object.__new__(Solid)
        d, i = cKDTree(pos).query(self.at, distance_upper_bound=0.8, workers=-1)
        near = np.isfinite(d) & (self.at[:, 1] < pos[:, 1].max() - 0.7)  # sans la ceinture : son bord ferait une marche
        side = np.full(len(d), 9.0)
        side[near] = np.einsum("nj,nj->n", self.at[near] - pos[i[near]], n[i[near]])
        side += 0.25 * smoothstep(pos[:, 1].max() - 1.4, pos[:, 1].max() - 0.7, self.at[:, 1])
        out.lo, out.cell, out.at = self.lo, self.cell, self.at
        out.d = np.minimum(self.d, side.reshape(self.d.shape))
        return out


@njit(cache=True, fastmath=True)
def _sample(d, lo, cell, p):
    x, y, z = (p[0] - lo[0]) / cell, (p[1] - lo[1]) / cell, (p[2] - lo[2]) / cell
    i, j, k = int(x), int(y), int(z)
    if i < 0 or j < 0 or k < 0 or i >= d.shape[0] - 1 or j >= d.shape[1] - 1 or k >= d.shape[2] - 1:
        return 9.0, 0.0, 0.0, 0.0
    x -= i
    y -= j
    z -= k
    c = d[i : i + 2, j : j + 2, k : k + 2]
    c00, c10 = c[0, 0, 0] * (1 - x) + c[1, 0, 0] * x, c[0, 1, 0] * (1 - x) + c[1, 1, 0] * x
    c01, c11 = c[0, 0, 1] * (1 - x) + c[1, 0, 1] * x, c[0, 1, 1] * (1 - x) + c[1, 1, 1] * x
    c0, c1 = c00 * (1 - y) + c10 * y, c01 * (1 - y) + c11 * y
    gx = ((c[1, 0, 0] - c[0, 0, 0]) * (1 - y) + (c[1, 1, 0] - c[0, 1, 0]) * y) * (1 - z) + (
        (c[1, 0, 1] - c[0, 0, 1]) * (1 - y) + (c[1, 1, 1] - c[0, 1, 1]) * y
    ) * z
    gy = (c10 - c00) * (1 - z) + (c11 - c01) * z
    gz = c1 - c0
    g = (gx * gx + gy * gy + gz * gz) ** 0.5 + 1e-9
    return c0 * (1 - z) + c1 * z, gx / g, gy / g, gz / g


@njit(cache=True, fastmath=True)
def _run(p, edge, rest, stiff, free, d, lo, cell, thick, gravity, steps, iters, friction):
    v = np.zeros_like(p)
    old = p.copy()
    for s in range(steps):
        for i in range(len(p)):
            for c in range(3):
                old[i, c] = p[i, c]
                p[i, c] += (v[i, c] * 0.985 + gravity[i, c]) * free[i]
        for _ in range(iters):
            for e in range(len(edge)):
                a, b = edge[e, 0], edge[e, 1]
                wa, wb = free[a], free[b]
                if wa + wb == 0:
                    continue
                x, y, z = p[b, 0] - p[a, 0], p[b, 1] - p[a, 1], p[b, 2] - p[a, 2]
                q = (x * x + y * y + z * z) ** 0.5 + 1e-9
                k = stiff[e]
                if q < rest[e]:
                    k *= 0.55  # un tissu se plisse plus facilement qu'il ne s'étire
                k *= (q - rest[e]) / q / (wa + wb)
                p[a, 0] += x * k * wa
                p[a, 1] += y * k * wa
                p[a, 2] += z * k * wa
                p[b, 0] -= x * k * wb
                p[b, 1] -= y * k * wb
                p[b, 2] -= z * k * wb
            for i in range(len(p)):
                if free[i] == 0:
                    continue
                h, nx, ny, nz = _sample(d, lo, cell, p[i])
                if h < thick[i]:
                    push = thick[i] - h
                    p[i, 0] += nx * push
                    p[i, 1] += ny * push
                    p[i, 2] += nz * push
                    # frottement : le tissu glisse mal sur le corps
                    mx, my, mz = p[i, 0] - old[i, 0], p[i, 1] - old[i, 1], p[i, 2] - old[i, 2]
                    m = mx * nx + my * ny + mz * nz
                    p[i, 0] -= (mx - m * nx) * friction
                    p[i, 1] -= (my - m * ny) * friction
                    p[i, 2] -= (mz - m * nz) * friction
        for i in range(len(p)):
            for c in range(3):
                v[i, c] = p[i, c] - old[i, c]
    return p


def drape(m, solid, start, rest_of, pinned, thick=0.12, steps=260, iters=14, gravity=0.004, bend=0.12, friction=0.12, pull=None):
    """
    Laisse tomber le tissu m (sommets soudés) à partir de start. rest_of(a, b) : longueur au repos des arêtes ;
    pinned : sommets cousus (col, ceinture) ; pull : direction de chute de chaque sommet (le bas par défaut).
    """
    first, inv = weld(m["pos"])
    tri = inv[m["tri"]]
    a = adjacency(tri, len(first))
    i, j = a.nonzero()
    e = np.stack([i, j], 1)[i < j]
    # flexion : distance entre voisins de voisins, moins raide
    far = (a @ a).tocoo()
    keep = (far.row < far.col) & (far.data >= 2)
    far = np.stack([far.row[keep], far.col[keep]], 1)
    linked = set(map(tuple, e.tolist()))
    far = np.array([x for x in map(tuple, far.tolist()) if x not in linked])
    rng = np.random.default_rng(3)
    edge = np.concatenate([e, far])
    rest = rest_of(first[edge[:, 0]], first[edge[:, 1]])
    stiff = np.concatenate([np.full(len(e), 0.9), np.full(len(far), bend)])
    o = rng.permutation(len(edge))
    down = np.tile([0.0, -1, 0], (len(first), 1)) if pull is None else pull[first]
    p = start[first].copy()
    p += rng.normal(0, 0.01, p.shape)
    p = _run(
        p, edge[o], rest[o], stiff[o], (~pinned[first]).astype(float), np.ascontiguousarray(solid.d), solid.lo, solid.cell,
        np.broadcast_to(thick, len(m["pos"]))[first].astype(float), down * gravity, steps, iters, friction,
    )  # fmt: skip
    return p[inv]
