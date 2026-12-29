# Corps de base : squelette réduit, carrure d'un passant plutôt que d'un super-héros, maillage affiné.
import numpy as np
from gltf import Gltf, to_game
from scipy.sparse import coo_matrix

HEIGHT = 24.0  # taille du personnage dans le jeu (14 unités = 1 m)

SIDE = {
    "clavicle": "spine_03",
    "upperarm": "clavicle",
    "lowerarm": "upperarm",
    "twist": "lowerarm",  # moitié basse de l'avant-bras : elle suit à moitié la rotation de la main
    "hand": "lowerarm",
    "fingers": "hand",
    "fingertips": "fingers",
    "thumb": "hand",
    "thumbtip": "thumb",
    "thigh": "pelvis",
    "calf": "thigh",
    "foot": "calf",
    "ball": "foot",
}
PARENT = {
    "pelvis": None,
    "spine_01": "pelvis",
    "spine_02": "spine_01",
    "spine_03": "spine_02",
    "neck": "spine_03",
    "head": "neck",
}
for s in "lr":
    for b, p in SIDE.items():
        PARENT[f"{b}_{s}"] = f"{p}_{s}" if p in SIDE else p
BONES = list(PARENT)
INDEX = {b: i for i, b in enumerate(BONES)}

FINGERS = ("index", "middle", "ring", "pinky")


def sources(bone):
    """Os du fichier d'origine dont ce bone tient la place (le premier donne sa rotation)."""
    b, _, s = bone.rpartition("_") if bone[-2:] in ("_l", "_r") else (bone, "", "")
    if not s:
        return [{"neck": "neck_01", "head": "Head"}.get(bone, bone)]
    if b == "fingers":
        return [f"{f}_01_{s}" for f in ("middle", "index", "ring", "pinky")]
    if b == "fingertips":
        return [f"{f}_02_{s}" for f in ("middle", "index", "ring", "pinky")]
    return [{"thumb": f"thumb_01_{s}", "thumbtip": f"thumb_02_{s}", "twist": f"lowerarm_{s}"}.get(b, bone)]


def owner(name):
    """Bone du jeu qui reprend les sommets d'un os d'origine."""
    for b in BONES:
        if "twist" not in b and name in sources(b):
            return b
    base, _, s = name.rpartition("_")
    if base.startswith("thumb"):
        return f"thumbtip_{s}"
    if base.startswith(FINGERS):
        return f"fingertips_{s}"
    if base.startswith("ball"):
        return f"ball_{s}"
    return "head" if "Head" in name or "head" in name else "pelvis"


# échelle [le long du corps devant-derrière, hauteur, largeur] ou épaisseur d'un membre
MALE = {
    "spine_03": (0.86, 1, 0.84),
    "spine_02": (0.94, 1, 0.92),
    "spine_01": (1.0, 1, 0.99),
    "neck": (0.88, 1, 0.84),
    "clavicle": (0.84, 0.92, 1),
    "upperarm": 0.74,
    "lowerarm": 0.82,
    "thigh": 0.92,
    "calf": 0.88,
}
FEMALE = {
    "spine_03": (0.93, 1, 0.95),
    "spine_02": (0.98, 1, 1.02),
    "spine_01": (1.0, 1, 1.02),
    "pelvis": (0.94, 1, 0.94),
    "clavicle": (0.95, 1, 1),
    "upperarm": 0.92,
    "lowerarm": 0.94,
    "thigh": 0.88,
    "calf": 0.92,
}
SHOULDERS = {"m": 0.034, "f": 0.006}  # épaules ramenées vers le centre, en mètres
WEIGHT_KEYS = ("pos", "nrm", "uv", "w")


def smoothstep(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


class Body:
    def __init__(self, path, sex):
        g = Gltf(path)
        self.sex = sex
        rest = {k: to_game(p) for k, (_, p) in g.rest().items()}
        self.joint = np.array([np.mean([rest[s] for s in sources(b)], 0) for b in BONES])
        for s in "lr":
            a, b = self.joint[INDEX[f"lowerarm_{s}"]], self.joint[INDEX[f"hand_{s}"]]
            self.joint[INDEX[f"twist_{s}"]] = a + (b - a) * 0.5
        self.skin = self.read(g, "uper")
        self.eyes = self.read(g, "Eyes")
        self.brows = self.read(g, "Eyebrows")
        self.edit(MALE if sex == "m" else FEMALE)

    def weights(self, m):
        w = np.zeros((len(m["pos"]), len(BONES)))
        to = [INDEX[owner(n)] for n in m["names"]]
        for k in range(4):
            np.add.at(w, (np.arange(len(w)), np.array(to)[m["joint"][:, k]]), m["weight"][:, k])
        for s in "lr":
            # l'avant-bras se partage entre son os et celui de torsion, de plus en plus vers le poignet
            a, b, t = (INDEX[f"{n}_{s}"] for n in ("lowerarm", "hand", "twist"))
            z0, z1 = self.joint[a][2], self.joint[b][2]
            k = smoothstep(0.1, 0.8, (m["pos"][:, 2] - z0) / (z1 - z0))
            w[:, t] += w[:, a] * k
            w[:, a] *= 1 - k
        return w

    def read(self, g, name):
        m = g.mesh(name)
        return {"pos": m["pos"], "nrm": m["nrm"], "uv": m["uv"], "tri": m["tri"], "w": self.weights(m)}

    def edit(self, table):
        """Affine chaque os (échelle autour de son axe, déplacement) et mélange selon les poids de la peau."""
        n = len(BONES)
        A, t = np.tile(np.eye(3), (n, 1, 1)), np.zeros((n, 3))
        for i, b in enumerate(BONES):
            base = b[:-2] if b[-2:] in ("_l", "_r") else b
            v = table.get("lowerarm" if base == "twist" else base)
            if v is not None:
                if np.isscalar(v):
                    v = (v, v, 1) if base in ("upperarm", "lowerarm", "twist") else (v, 1, v)
                A[i] = np.diag(v)
            p = self.joint[i]
            t[i] = p - A[i] @ p
            if base in ("upperarm", "lowerarm", "twist", "hand", "fingers", "fingertips", "thumb", "thumbtip"):
                t[i][2] -= np.sign(p[2]) * SHOULDERS[self.sex]
        # l'épaule suit le bras, pas le torse rétréci
        for m in (self.skin, self.eyes, self.brows):
            m["pos"] = np.einsum("vb,bij,vj->vi", m["w"], A, m["pos"]) + m["w"] @ t
        moved = self.joint.copy()
        for i, b in enumerate(BONES):
            if b[:-2] in ("upperarm", "lowerarm", "twist", "hand", "fingers", "fingertips", "thumb", "thumbtip"):
                moved[i][2] -= np.sign(moved[i][2]) * SHOULDERS[self.sex]
        self.joint = moved
        # à l'échelle du jeu, pieds à 0
        low = self.skin["pos"][:, 1].min()
        k = self.scale = HEIGHT / (1.81 - low) * (1 if self.sex == "m" else 0.985)
        self.lift = low
        for m in (self.skin, self.eyes, self.brows):
            m["pos"] = (m["pos"] - [0, low, 0]) * k
        self.joint = (self.joint - [0, low, 0]) * k


def weld(pos, eps=1e-3):
    """Indice du sommet unique de chaque sommet (les coutures d'UV dédoublent les sommets)."""
    _, first, inv = np.unique(np.round(pos / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return first, inv.reshape(-1)


def subdivide(m):
    """Coupe chaque triangle en quatre ; toutes les données des sommets sont interpolées."""
    tri = m["tri"]
    e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
    uniq, inv = np.unique(e, axis=0, return_inverse=True)
    n, inv = len(m["pos"]), inv.reshape(-1)
    out = {
        k: np.concatenate([v, (v[uniq[:, 0]] + v[uniq[:, 1]]) / 2])
        for k, v in m.items()
        if k != "tri"
    }
    a, b, c = (inv[i * len(tri) : (i + 1) * len(tri)] + n for i in range(3))
    out["tri"] = np.concatenate(
        [np.stack(t, 1) for t in ((tri[:, 0], a, c), (a, tri[:, 1], b), (c, b, tri[:, 2]), (a, b, c))]
    )
    return out


def submesh(m, keep):
    """Garde les triangles choisis et retire les sommets devenus inutiles."""
    tri = m["tri"][keep]
    used, inv = np.unique(tri, return_inverse=True)
    out = {k: v[used] for k, v in m.items() if k != "tri"}
    out["tri"] = inv.reshape(-1, 3)
    return out


def join(parts):
    out, n = {}, 0
    for k in parts[0]:
        if k != "tri":
            out[k] = np.concatenate([p[k] for p in parts])
    tri = []
    for p in parts:
        tri.append(p["tri"] + n)
        n += len(p["pos"])
    out["tri"] = np.concatenate(tri)
    return out


def adjacency(tri, n):
    i = np.concatenate([tri[:, [0, 1, 2]].ravel(), tri[:, [1, 2, 0]].ravel()])
    j = np.concatenate([tri[:, [1, 2, 0]].ravel(), tri[:, [0, 1, 2]].ravel()])
    a = coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr()
    a.data[:] = 1
    return a


def smooth(m, steps, amount=None, lock=None):
    """Lisse la surface (Taubin : sans la faire fondre). amount : force par sommet, entre 0 et 1."""
    first, inv = weld(m["pos"])
    p = m["pos"][first].copy()
    a = adjacency(inv[m["tri"]], len(first))
    deg = np.maximum(np.asarray(a.sum(1)).ravel(), 1)[:, None]
    k = np.ones((len(first), 1)) if amount is None else np.asarray(amount)[first][:, None]
    if lock is not None:
        k = k * ~np.asarray(lock)[first][:, None]
    for _ in range(steps):
        for f in (0.5, -0.52):
            p += f * k * (a @ p / deg - p)
    m["pos"] = p[inv]
    return m


def normals(pos, tri, inv=None):
    """Normales de sommets lisses, communes aux deux côtés d'une couture (inv : résultat de weld)."""
    if inv is None:
        inv = weld(pos)[1]
    f = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    n = np.zeros((inv.max() + 1, 3))
    for k in range(3):
        np.add.at(n, inv[tri[:, k]], f)
    n = n[inv]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
