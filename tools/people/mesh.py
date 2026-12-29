# Du vêtement simulé (des dizaines de milliers de triangles) au maillage du jeu : UV, simplification, et relief
# des plis cuit dans une texture.
from ctypes import POINTER, c_float, c_size_t, c_ubyte, c_uint

import meshoptimizer
import numpy as np
from body import adjacency, normals, submesh, weld
from meshoptimizer._loader import lib
from numba import njit

# le paquet Python oublie de déclarer les types de cette fonction : sans eux, ses arguments sont mal passés
_F, _U = POINTER(c_float), POINTER(c_uint)
lib.meshopt_simplifyWithAttributes.argtypes = [
    _U, _U, c_size_t, _F, c_size_t, c_size_t, _F, c_size_t, _F, c_size_t, POINTER(c_ubyte), c_size_t, c_float, c_uint, _F,
]  # fmt: skip
lib.meshopt_simplifyWithAttributes.restype = c_size_t


def seams(m, uv_of):
    """
    UV par région, avec couture : un triangle à cheval sur le tour complet passe tout entier d'un côté.
    m["fabs"][région] : angle autour du membre et hauteur ; uv_of(région, angle, hauteur) : place dans la texture.
    """
    tri, reg = m["tri"], m["region"][m["tri"]]
    reg = np.where(reg[:, 1] == reg[:, 2], reg[:, 1], reg[:, 0])  # la majorité
    fab = m["fabs"][reg[:, None], tri]
    a = fab[:, :, 0]
    ref = np.arctan2(np.sin(a).mean(1), np.cos(a).mean(1))[:, None]
    turned = ref + np.angle(np.exp(1j * (a - ref)))
    wrap = np.round((turned - a) / (2 * np.pi)).astype(int)
    key = np.stack([tri.ravel(), np.repeat(reg, 3), wrap.ravel()], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    src, region = tri.ravel()[first], np.repeat(reg, 3)[first]
    out = {k: m[k][src] for k in ("pos", "w", "worn")}
    out["tri"], out["region"] = inv.reshape(-1, 3), region
    out["fab"] = np.stack([turned.ravel()[first], fab[:, :, 1].ravel()[first]], 1)
    out["uv"] = uv_of(region, out["fab"][:, 0], out["fab"][:, 1])
    return out


def simplify(m, target, uv_weight=0.4):
    """Garde un sous-ensemble des sommets : toutes leurs données restent justes."""
    tri = m["tri"].astype(np.uint32).ravel()
    pos = m["pos"].astype(np.float32)
    nrm = m["nrm"].astype(np.float32)
    attr = np.concatenate([nrm * 0.35, m["uv"].astype(np.float32) * uv_weight * 10], 1).astype(np.float32)
    out = np.zeros(len(tri), np.uint32)
    n = meshoptimizer.simplify_with_attributes(
        out, tri, np.ascontiguousarray(pos), np.ascontiguousarray(attr), np.ones(attr.shape[1], np.float32),
        target_index_count=int(target) * 3, target_error=1.0,
    )  # fmt: skip
    r = dict(m, tri=out[:n].reshape(-1, 3).astype(int))
    return submesh({k: v for k, v in r.items() if isinstance(v, np.ndarray)}, np.ones(n // 3, bool))


def soft_normals(pos, tri, steps):
    """Normales lissées : celles du maillage simplifié, dont la texture ne garde que l'écart."""
    first, inv = weld(pos)
    n = normals(pos, tri, inv)[first]
    a = adjacency(inv[tri], len(first))
    deg = np.maximum(np.asarray(a.sum(1)).ravel(), 1)[:, None]
    for _ in range(steps):
        n = 0.5 * n + 0.5 * (a @ n) / deg
    n = n[inv]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


@njit(cache=True)
def _raster(out, hit, tri, uv, data, size):
    for t in range(len(tri)):
        a, b, c = tri[t]
        ax, ay, bx, by, cx, cy = uv[a, 0] * size, uv[a, 1] * size, uv[b, 0] * size, uv[b, 1] * size, uv[c, 0] * size, uv[c, 1] * size
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-12:
            continue
        for y in range(max(0, int(min(ay, by, cy) - 0.5)), min(size - 1, int(max(ay, by, cy) + 0.5)) + 1):
            for x in range(max(0, int(min(ax, bx, cx) - 0.5)), min(size - 1, int(max(ax, bx, cx) + 0.5)) + 1):
                px, py = x + 0.5, y + 0.5
                u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area
                v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area
                w = 1 - u - v
                if u < -0.001 or v < -0.001 or w < -0.001:
                    continue
                hit[y, x] = True
                for k in range(data.shape[1]):
                    out[y, x, k] = data[a, k] * u + data[b, k] * v + data[c, k] * w


def raster(tri, uv, data, size):
    out, hit = np.zeros((size, size, data.shape[1])), np.zeros((size, size), bool)
    _raster(out, hit, tri.astype(np.int64), uv.astype(float), data.astype(float), size)
    return out, hit


def bleed(img, hit, steps=12):
    """Étend les couleurs au-delà des coutures, sinon les mipmaps y font des traits."""
    img, hit = img.copy(), hit.copy()
    for _ in range(steps):
        total, n = np.zeros_like(img), np.zeros(hit.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            h = np.roll(hit, (dy, dx), (0, 1))
            total += np.roll(img, (dy, dx), (0, 1)) * h[..., None]
            n += h
        new = ~hit & (n > 0)
        img[new] = total[new] / n[new][:, None]
        hit |= new
    return img


def relief(m, fine, soft):
    """
    Relief (x, y) d'une normale fine par rapport à la normale soft, dans le repère que three.js déduit des UV :
    n = S x + T y + N z, où S et T sont les gradients de u et v ramenés à l'échelle du plus grand.
    """
    tri, p, uv = m["tri"], m["pos"], m["uv"]
    e1, e2 = p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]
    d1, d2 = uv[tri[:, 1]] - uv[tri[:, 0]], uv[tri[:, 2]] - uv[tri[:, 0]]
    n = np.cross(e1, e2)
    nn = np.maximum((n * n).sum(1, keepdims=True), 1e-14)
    # gradient de u : vecteur du plan dont le produit scalaire avec chaque arête donne la variation de u
    g1, g2 = np.cross(e2, n) / nn, np.cross(n, e1) / nn
    S = np.zeros((len(p), 3))
    T = np.zeros((len(p), 3))
    area = np.sqrt(nn)
    for k in range(3):
        np.add.at(S, tri[:, k], (g1 * d1[:, :1] + g2 * d2[:, :1]) * area)
        np.add.at(T, tri[:, k], (g1 * d1[:, 1:] + g2 * d2[:, 1:]) * area)
    S -= soft * (S * soft).sum(1, keepdims=True)
    T -= soft * (T * soft).sum(1, keepdims=True)
    big = np.maximum(np.maximum(np.linalg.norm(S, axis=1), np.linalg.norm(T, axis=1)), 1e-12)[:, None]
    B = np.stack([S / big, T / big, soft], -1)
    B += np.eye(3) * 1e-6
    x = np.linalg.solve(B, fine[..., None])[..., 0]
    x /= np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)
    return x


def cavity(m, steps=30, k=1.6):
    """Creux des plis : plus sombres, comme s'ils recevaient moins de ciel."""
    first, inv = weld(m["pos"])
    p0 = m["pos"][first]
    p = p0.copy()
    a = adjacency(inv[m["tri"]], len(first))
    deg = np.maximum(np.asarray(a.sum(1)).ravel(), 1)[:, None]
    for _ in range(steps):
        p += 0.5 * (a @ p / deg - p)
    n = normals(m["pos"], m["tri"], inv)[first]
    d = ((p0 - p) * n).sum(1)
    return np.clip(1 + np.minimum(d, 0) * k * 4, 0.35, 1)[inv]
