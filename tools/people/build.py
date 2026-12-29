# Prépare les personnages du jeu à partir des packs CC0 de Quaternius (voir CREDITS.md) : public/people/.
#   uv run --with numpy --with scipy --with numba --with pillow --with meshoptimizer --with scikit-image \
#     python -I tools/people/build.py <dossier des packs> public/people
# <dossier des packs> contient les archives décompressées, une par dossier : universal-base-characters,
# universal-animation-library et universal-animation-library-2. Demande cwebp ; prend environ deux minutes.
import glob
import json
import os
import struct
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extras as X
from body import BONES, INDEX, PARENT, Body, join, smoothstep, subdivide, submesh
from cloth import skinning
from clips import CLIPS, FPS, Library, gaits
from garments import Tailor
from gltf import Gltf, to_game
from mesh import bleed, cavity, raster, relief, seams, simplify, soft_normals
from scipy.spatial import cKDTree

SIZE = 1024
ROOT = len(BONES)  # os ajoutés à l'affichage : le personnage, le chien, ses quatre pattes, l'objet tenu en main
EXTRA = X.EXTRA
PARTS = [
    "head", "hands", "arms", "legs", "tee", "pull", "coat", "pants", "skirt", "shoes",
    "short", "buzz", "long", "buns", "beard", "beret", "cap", "helmet", "nape", "vest", "guards",
    "backpack", "bag", "glasses", "hood", "scarf", "stroller", "dog", "rod", "pole", "baguette", "mask", "crash",
]  # fmt: skip
PART = {n: i for i, n in enumerate(PARTS)}
LAYERS = ["skin-m", "skin-f", "hair-1", "hair-2", "tee-m", "pull-m", "coat-m", "pants-m", "tee-f", "pull-f", "coat-f", "pants-f", "skirt-f"]
FLAT = 255


# ----- place des vêtements dans leur texture


def top_uv(lo, hi, z0, z1):
    def uv(reg, a, v):
        torso = np.stack([0.5 + a / (2 * np.pi) * 0.92, 0.02 + (hi - v) / (hi - lo) * 0.46], 1)
        sleeve = np.stack([np.where(reg == 1, 0.25, 0.75) + a / (2 * np.pi) * 0.44, 0.54 + (v - z0) / (z1 - z0) * 0.44], 1)
        return np.where((reg == 0)[:, None], torso, sleeve)

    return uv


def legs_uv(lo, hi):
    return lambda reg, a, v: np.stack([np.where(reg == 0, 0.25, 0.75) + a / (2 * np.pi) * 0.45, 0.02 + (hi - v) / (hi - lo) * 0.96], 1)


def tube_uv(lo, hi):
    return lambda reg, a, v: np.stack([0.5 + a / (2 * np.pi) * 0.94, 0.02 + (hi - v) / (hi - lo) * 0.96], 1)


# ----- détails cousus : hauteur (en unités) et teinte (0.5 : neutre) en tout point du tissu


def line(x, at, w):
    return np.exp(-(((x - at) / w) ** 2))


def box_edge(x, y, x0, x1, y0, y1, w):
    inside = np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y))
    return np.exp(-((inside / w) ** 2)), inside > 0


def sew_pants(a, y, reg, body):
    """Jean : coutures, poches, braguette, revers, et l'usure des cuisses et des genoux."""
    top = body.joint[INDEX["thigh_r"]][1] + 1.0
    knee = body.joint[INDEX["calf_r"]][1]
    # a : pi/2 devant, -pi/2 derrière, 0 dehors
    h = -0.05 * line(a, 0, 0.03) + 0.03 * line(np.abs(a), 0.07, 0.03)
    t = 0.5 - 0.1 * line(a, 0, 0.05) - 0.12 * line(np.abs(np.abs(a) - np.pi), 0, 0.05)
    # poches avant en biais, poches arrière
    e = (a > 0.05) & (a < 1.2) & (y > top - 1.7)
    slant = y - (top - 1.6 + 1.3 * np.clip(a / 1.1, 0, 1.2))
    h += e * -0.06 * line(slant, 0, 0.06)
    t -= e * 0.2 * line(slant, 0, 0.07)
    edge, inside = box_edge(a, y, -2.15, -0.95, top - 2.6, top - 1.1, 0.045)
    h += inside * 0.025 - 0.03 * edge
    t -= 0.12 * edge
    t += (y > top - 1.9) * (np.abs(a) > 2.7) * (a > 0) * -0.12 * line(np.abs(a), 3.0, 0.06)
    t -= 0.12 * line(y, 1.35, 0.05)
    worn = np.clip(np.sin(np.clip(a, 0, np.pi)), 0, 1) ** 2
    t += 0.13 * worn * (np.exp(-(((y - (knee + 3.0)) / 1.9) ** 2)) + 0.8 * np.exp(-(((y - knee) / 0.9) ** 2)))
    t += 0.07 * np.exp(-(((np.abs(a + np.pi / 2)) / 0.7) ** 2)) * np.exp(-(((y - top + 2) / 1.6) ** 2))
    return h, t


def ribs(x, k=9.0):
    return 0.035 * np.abs(np.sin(x * k))


def sew_knit(a, v, reg, body, end, hem, rib):
    """Maille : bord-côtes au col, aux poignets et en bas ; coutures d'épaule."""
    h, t = np.zeros_like(a), np.full_like(a, 0.5)
    torso = reg == 0
    if rib:
        low = torso & (v < hem + 0.8)
        cuff = ~torso & (v > end - 0.55)
        h += low * ribs(a * 2.4) + cuff * ribs(a, 7)
        t -= 0.14 * torso * line(v, hem + 0.8, 0.05) + 0.14 * ~torso * line(v, end - 0.55, 0.05)
    else:
        t -= 0.12 * torso * line(v, hem + 0.35, 0.04) + 0.12 * ~torso * line(v, end - 0.25, 0.04)
        h += 0.02 * torso * (v < hem + 0.35) + 0.02 * ~torso * (v > end - 0.25)
    t -= 0.1 * ~torso * line(v, 2.75, 0.05)  # emmanchure
    return h, t


def sew_coat(a, v, reg, body, end, hem):
    """Veste : bord de fermeture, revers, boutons, poches plaquées, dos fendu."""
    sh = body.joint[INDEX["upperarm_r"]][1]
    torso = reg == 0
    h, t = np.zeros_like(a), np.full_like(a, 0.5)
    base = sh - 5.0  # le premier bouton fermé
    open_ = 0.62 * np.clip((v - base) / (sh - 0.6 - base), 0, 1.2)  # demi-largeur de l'ouverture
    lapel = open_ + 0.36 * np.clip((v - base) / 1.6, 0, 1) * np.clip((sh + 0.2 - v) / 2.2, 0.35, 1)
    up = torso & (v > base)
    h += up * (np.abs(a) > open_) * (np.abs(a) < lapel) * 0.09 - 0.05 * up * line(np.abs(a), open_, 0.03)
    t -= up * (0.22 * line(np.abs(a), lapel, 0.025) + 0.2 * line(np.abs(a), open_, 0.03))
    down = torso & (v <= base + 0.1)
    h += down * 0.05 * (a > 0.03) * (a < 1)
    t -= down * 0.26 * line(a, 0.03, 0.02)
    for y in (base - 0.15, base - 1.35):
        d = np.hypot((a - 0.13) * 2.0, v - y)
        h += torso * 0.06 * (d < 0.13)
        t -= torso * 0.3 * line(d, 0.13, 0.05)
    edge, inside = box_edge(np.abs(a), v, 0.75, 1.5, sh - 7.6, sh - 7.2, 0.05)
    h += torso * inside * 0.05
    t -= torso * 0.18 * edge
    t -= torso * (v < hem + 2.2) * 0.2 * line(np.abs(np.abs(a) - np.pi), 0, 0.03)
    t -= 0.12 * ~torso * line(v, 2.75, 0.05) + 0.12 * ~torso * line(v, end - 0.2, 0.04)
    return h, t


def sew_skirt(a, y, reg, body):
    top = body.joint[INDEX["thigh_r"]][1] + 1.0
    t = 0.5 - 0.12 * line(np.abs(a), np.pi / 2, 0.02) - 0.12 * line(y, 7.75, 0.05)
    return 0.02 * (y > top), t


# ----- cuisson


def occlusion(solid, pos, nrm):
    """Ce que le corps cache du ciel : on avance le long de la normale et on regarde s'il est tout près."""
    out = np.zeros(len(pos))
    for h, k in ((0.5, 0.35), (1.0, 0.3), (2.0, 0.22), (3.5, 0.13)):
        i = np.clip(((pos + nrm * h - solid.lo) / solid.cell).astype(int), 0, np.array(solid.d.shape) - 1)
        out += k * np.clip((h - solid.d[i[:, 0], i[:, 1], i[:, 2]]) / h, 0, 1)
    return np.clip(1 - 0.85 * out, 0.25, 1)


def soften(img, hit, sigma):
    """Flou gaussien qui ignore les texels vides."""
    r = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    out = np.dstack([img * hit[..., None], hit.astype(float)])
    for axis in (0, 1):
        out = sum(c * np.roll(out, i - r, axis) for i, c in enumerate(k))
    return np.where(hit[..., None], out[..., :-1] / np.maximum(out[..., -1:], 1e-6), img)


def bake(g, solid, pose, sew):
    """Texture d'un vêtement : x et y de la normale, occlusion, teinte des coutures."""
    fine = soft_normals(g["pos"], g["tri"], 1)
    n = relief(g, fine, g["nrm"])
    w = g["w"]
    a, at = skinning(w, pose, g["pos"])
    turned = np.einsum("vij,vj->vi", a[:, :, :3], g["nrm"])
    ao = cavity(g) * occlusion(solid, at, turned)
    img, hit = raster(g["tri"], g["uv"], np.column_stack([n[:, :2], ao, g["fab"], g["region"]]), SIZE)
    # les replis des emmanchures et de l'ourlet se chevauchent dans la planche : sans lissage, ils font des taches
    img[..., :3] = soften(np.dstack([np.clip(img[..., :2], -0.55, 0.55), np.maximum(img[..., 2], 0.5)]), hit, 3.5)
    h, tint = sew(img[..., 3], img[..., 4], np.round(img[..., 5]).astype(int))
    # taille d'un texel, pour la pente des coutures
    p, uv, tri = g["pos"], g["uv"], g["tri"]
    e = p[tri[:, 1]] - p[tri[:, 0]]
    d = np.abs(uv[tri[:, 1]] - uv[tri[:, 0]]) * SIZE
    texel = np.median(np.linalg.norm(e, axis=1) / np.maximum(np.linalg.norm(d, axis=1), 1e-6))
    h = np.where(hit, h, 0)
    inner = hit & np.roll(hit, 1, 0) & np.roll(hit, -1, 0) & np.roll(hit, 1, 1) & np.roll(hit, -1, 1)
    img[..., 0] -= inner * (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * texel)
    img[..., 1] -= inner * (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * texel)
    out = np.dstack([img[..., 0] * 0.5 + 0.5, img[..., 1] * 0.5 + 0.5, img[..., 2], np.broadcast_to(tint, h.shape)])
    out = bleed(out, hit)
    out[~hit & (out.sum(-1) == 0)] = [0.5, 0.5, 1, 0.5]
    return np.clip(out, 0, 1)


def webp(path, img, q):
    img = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    with tempfile.TemporaryDirectory() as tmp:
        Image.fromarray(img).save(f"{tmp}/a.png")
        subprocess.run(["cwebp", "-quiet", "-m", "6", "-q", str(q), f"{tmp}/a.png", "-o", path], check=True)


def tiles(img):
    """Quatre images grises côte à côte : la compression les garde nettes."""
    return np.concatenate([img[..., k] for k in range(4)], 1)


def srgb(x):
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)


def linear(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def load(path, size=SIZE):
    return np.asarray(Image.open(path).convert("RGB").resize((size, size), Image.LANCZOS)) / 255


EYE_AT, EYE_SIZE = (0.34, 0.885), 0.1  # place de l'oeil, sur la peau cachée du bassin


def skin_maps(body, tailor, textures, hair):
    """Peau : couleur rapportée à la moyenne (le jeu la multiplie par un teint), relief du visage, sourcils."""
    name = "Male" if body.sex == "m" else "Female"
    light = {"Male": "T_Superhero_Male_Ligh.png", "Female": "T_Superhero_Female_Light_BaseColor.png"}[name]
    rgb = linear(load(f"{textures}/{light}"))
    m = {k: body.skin[k] for k in ("pos", "uv", "tri", "w")}
    m = subdivide(m)
    m["nrm"] = soft_normals(m["pos"], m["tri"], 1)
    a, at = skinning(m["w"], tailor.pose, m["pos"])
    ao = occlusion(tailor.bare, at, np.einsum("vij,vj->vi", a[:, :, :3], m["nrm"]))
    face = m["w"][:, INDEX["head"]] + sum(m["w"][:, INDEX[f"{b}_{s}"]] for s in "lr" for b in ("hand", "fingers", "fingertips", "thumb", "thumbtip"))
    img, hit = raster(m["tri"], m["uv"], np.column_stack([m["pos"], ao, face]), SIZE)
    head = m["w"][:, INDEX["head"]] > 0.9
    y = m["pos"][:, 1]
    cheek = head & (np.abs(m["pos"][:, 2]) > 0.5) & (m["pos"][:, 0] > 0.3)
    u = (m["uv"][cheek] * SIZE).astype(int)
    mean = np.median(rgb[u[:, 1], u[:, 0]], 0)
    ratio = np.clip(rgb / mean * 0.5, 0, 1)
    n = load(f"{textures}/T_Superhero_{name}_Normal.png") * 2 - 1
    k = 0.25 + 0.75 * np.clip(img[..., 4], 0, 1)
    # sourcils et cils : la peau tout contre leur maillage
    def close(mesh, d0, d1):
        t = mesh["tri"]
        pts = np.concatenate([mesh["pos"], mesh["pos"][t].mean(1), (mesh["pos"][t[:, 0]] + mesh["pos"][t[:, 1]]) / 2])
        out = np.zeros(hit.shape)
        near = hit & (img[..., 1] > y[head].min())
        d, _ = cKDTree(pts).query(img[near][:, :3], workers=-1)
        out[near] = smoothstep(d1, d0, d)
        return out

    # sourcils affinés autour de leur ligne moyenne
    brows = dict(body.brows, pos=body.brows["pos"].copy())
    p = brows["pos"]
    high = p[:, 1] > body.eyes["pos"][:, 1].mean() + 0.115
    line_ = np.polynomial.Polynomial.fit(np.abs(p[high, 2]), p[high, 1], 2)
    p[high, 1] += (line_(np.abs(p[high, 2])) - p[high, 1]) * 0.45
    mask = np.maximum(close(brows, 0.02, 0.06), 0.5 * close(hair, 0.12, 0.3))
    out = np.dstack([0.5 + 0.5 * n[..., 0] * k, 0.5 - 0.5 * n[..., 1] * k, img[..., 3], mask])
    out = bleed(out, hit)
    x0, y0, s = int(EYE_AT[0] * SIZE), int(EYE_AT[1] * SIZE), int(EYE_SIZE * SIZE)
    eye = load(f"{textures}/T_Eye_Brown.png", s)
    color = srgb(ratio)
    color[y0 : y0 + s, x0 : x0 + s] = eye
    out[y0 : y0 + s, x0 : x0 + s] = [0.5, 0.5, 1, 0]
    return color, out


def tag(m, part, mat, layer):
    n = len(m["pos"])
    region = m.get("region", np.zeros(n))
    w = m["w"]
    if w.shape[1] < ROOT + EXTRA:
        w = np.concatenate([w, np.zeros((n, ROOT + EXTRA - w.shape[1]))], 1)
    return {
        "pos": m["pos"], "nrm": m["nrm"], "uv": m["uv"], "fab": m.get("fab", np.zeros((n, 2))), "w": w, "tri": m["tri"],
        "tag": np.stack([np.full(n, PART[part]), np.broadcast_to(mat, n), np.full(n, layer), region], 1),
    }  # fmt: skip


def person(body, textures, layers, hair):
    """Toutes les pièces d'un corps, en deux finesses."""
    s = body.sex
    t = Tailor(body)
    t.bare = t.solid
    layer = {n: LAYERS.index(f"{n}-{s}") for n in ("skin", "tee", "pull", "coat", "pants") } | {"skirt": LAYERS.index("skirt-f")}
    near, far = [], []

    def add(m, part, mat, lay, n, f):
        for out, k in ((near, n), (far, f)):
            if k:
                out.append(tag(simplify(m, k) if len(m["tri"]) > k else m, part, mat, lay))

    # peau
    sk = {k: body.skin[k] for k in ("pos", "uv", "tri", "w")}
    sk["nrm"] = soft_normals(sk["pos"], sk["tri"], 1)
    c = sk["pos"][sk["tri"]].mean(1)
    sh, hand = t.j["upperarm_r"], t.j["hand_r"]
    z = np.abs(c[:, 2])
    head = (c[:, 1] > sh[1] - 1.5) & (t.ring(c) < 2.0) & (z < 1.9)
    add(submesh(sk, head), "head", X.SKIN, layer["skin"], 1500, 320)
    # de loin, trop peu de triangles pour suivre le col : la poitrine rentre sous les vêtements
    chest = far[-1]
    chest["pos"] = chest["pos"] - chest["nrm"] * 0.4 * smoothstep(sh[1] + 1.6, sh[1] + 0.4, chest["pos"][:, 1])[:, None]
    add(submesh(sk, z > hand[2] - 0.75), "hands", X.SKIN, layer["skin"], 640, 110)
    add(submesh(sk, (z > sh[2] + 0.9) & (z < hand[2] - 0.55)), "arms", X.SKIN, layer["skin"], 300, 90)
    if s == "f":
        add(submesh(sk, (c[:, 1] < 9.5) & (c[:, 1] > 1.0) & (z < 4)), "legs", X.SKIN, layer["skin"], 420, 110)
    eyes = {k: body.eyes[k] for k in ("pos", "uv", "tri", "w")}
    eyes["nrm"] = soft_normals(eyes["pos"], eyes["tri"], 2)
    eyes = submesh(eyes, (eyes["nrm"][eyes["tri"]].mean(1)[:, 0] > 0.2))
    eyes["uv"] = np.array(EYE_AT) + np.clip(eyes["uv"], 0.02, 0.98) * EYE_SIZE
    add(eyes, "head", X.EYE, layer["skin"], 90, 20)
    layers[f"skin-{s}"] = skin_maps(body, t, textures, hair)

    # vêtements
    def dress(name, m, uv, mat, sew, n, f):
        g = seams(m, uv)
        g["nrm"] = soft_normals(g["pos"], g["tri"], 14)
        layers[f"{name}-{s}"] = bake(g, t.solid, t.pose, sew)
        slim = {k: g[k] for k in ("pos", "nrm", "uv", "fab", "region", "w", "tri")}
        if mat == X.BOTTOM:
            # la ceinture disparaît sous le haut : on la serre, et on coupe ce qu'aucun geste ne montre
            y = slim["pos"][:, 1] - t.j["thigh_r"][1]
            slim["pos"] = slim["pos"] - slim["nrm"] * [1, 0, 1] * 0.36 * smoothstep(-0.9, 0.2, y)[:, None]
            slim = submesh(slim, slim["pos"][slim["tri"]][:, :, 1].min(1) < t.j["thigh_r"][1] + 0.7)
        add(slim, name, mat, layer[name], n, f)

    if s == "f":
        m = t.skirt()
        dress("skirt", m, tube_uv(m["pos"][:, 1].min(), m["pos"][:, 1].max()), X.BOTTOM, lambda a, v, r: sew_skirt(a, v, r, body), 420, 110)
    m = t.trousers()
    dress("pants", m, legs_uv(m["pos"][:, 1].min(), m["pos"][:, 1].max()), X.BOTTOM, lambda a, v, r: sew_pants(a, v, r, body), 900, 230)
    cuts = {
        "tee": dict(collar=1.04, sleeve=0.34, hem=12.55, loose=1.0, fall=0.7, long=1.0),
        "pull": dict(collar=1.02, sleeve=0.98, hem=12.5, loose=1.0, rib=0.22, long=1.14),
        "coat": dict(sleeve=0.98, hem=11.0, loose=1.06, collar=1.05, rows=5, thick=0.26, fall=0.55),
    }
    if s == "f":
        cuts["coat"].update(hem=8.4, rows=13)
    for name, cut in cuts.items():
        m = t.top(**cut)
        v = m["fabs"][0][m["region"] == 0][:, 1]
        end = np.abs(m["pos"][:, 2]).max()
        lo = v.min()
        if name == "coat":
            sew = lambda a, y, r: sew_coat(a, y, r, body, end, lo)
        else:
            sew = lambda a, y, r: sew_knit(a, y, r, body, end, lo, name == "pull")
        dress(name, m, top_uv(lo, v.max(), 2.2, end), X.TOP, sew, {"tee": 800, "pull": 1200, "coat": 1300}[name], {"tee": 220, "pull": 300, "coat": 320}[name])
    shoes = dict(t.shoes, uv=np.zeros((len(t.shoes["pos"]), 2)))
    shoes["nrm"] = soft_normals(shoes["pos"], shoes["tri"], 1)
    add(shoes, "shoes", X.SHOES, FLAT, 640, 130)
    return t, join(near), join(far)


def accessories(t, packs, layers):
    """Pièces communes aux deux corps, dans le repère du corps masculin."""
    out = {}
    body, j = t.body, t.j
    head = j["head"]
    H = INDEX["head"]
    hairs = glob.escape(f"{packs}/universal-base-characters") + "/*/Hairstyles/Rigged to Head Bone/glTF*/"
    scale = {"m": body.scale, "f": body.scale * 0.985}
    for name, file, sex, lay, n, f in (
        ("short", "Hair_SimpleParted", "m", "hair-1", 700, 160),
        ("buzz", "Hair_Buzzed", "m", "hair-1", 420, 120),
        ("beard", "Hair_Beard", "m", "hair-1", 420, 60),
        ("long", "Hair_Long", "f", "hair-2", 1100, 200),
        ("buns", "Hair_Buns", "f", "hair-2", 1100, 200),
    ):
        g = Gltf(glob.glob(hairs + file + ".gltf")[0])
        m = g.mesh()
        pos = (m["pos"] - to_game(g.rest()["Head"][1])) * scale[sex] + head
        p = X.part(pos, m["tri"], H, X.HAIR, uv=m["uv"])
        p["nrm"] = soft_normals(pos, m["tri"], 1)
        out[name] = [(simplify(p, k), LAYERS.index(lay)) for k in (n, f)]

    def put(name, near, far=None):
        out[name] = [(near, FLAT), (far or near, FLAT)]

    skull = t.hi["pos"][(t.hi["w"][:, H] > 0.95)]
    top, back = skull[:, 1].max(), skull[skull[:, 1] > head[1] + 1.4]
    c = np.array([(back[:, 0].min() + back[:, 0].max()) / 2, top - 1.35, 0])
    rx, rz = (back[:, 0].max() - back[:, 0].min()) / 2, back[:, 2].max()

    def dome(off, low, sides=20, n=7, front=0.0, squash=1.0):
        """Calotte autour du crâne ; low : hauteur du bord ; front : bord relevé devant."""
        t0 = np.linspace(0, 1, n)
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        g = np.zeros((n, sides, 3))
        for i, k in enumerate(t0):
            for q, b in enumerate(a):
                edge = low + front * max(0, np.cos(b)) ** 2
                ph = np.pi / 2 - k * (np.pi / 2 - np.arcsin(np.clip(edge / (1.35 * squash + off), -0.95, 0.95)))
                g[i, q] = [np.cos(ph) * np.cos(b) * (rx + off), np.sin(ph) * (1.35 * squash + off), np.cos(ph) * np.sin(b) * (rz + off)]
        return g + c

    def cap_of(g, mat):
        pos, tri = X.grid(g)
        return X.part(pos, X.outward(pos, tri, c), H, mat)

    # béret : un disque mou qui tombe d'un côté
    def beret(sides, n):
        rings = [(1.02, -0.3), (1.05, -0.08), (1.2, 0.16), (1.27, 0.42), (1.22, 0.7), (1.02, 0.94), (0.6, 1.08), (0.02, 1.1)][:: 1 if n else 2]
        a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        g = np.zeros((len(rings), sides, 3))
        for i, (r, y) in enumerate(rings):
            wide = r * (1 + 0.16 * np.clip(-np.cos(a - 0.7), 0, 1) * (y > 0))
            wob = 1 + 0.03 * np.sin(a * 5 + i) * (y > 0)
            drop = -0.42 * np.clip(-np.cos(a - 0.7), 0, 1) * (y > 0) * (r > 0.7) + 0.1 * np.clip(np.cos(a - 0.7), 0, 1) * (y > 0.5)
            g[i] = np.stack([np.cos(a) * wide * wob * (rx + 0.16), y + 0.5 + drop + 0.12 * np.cos(a), np.sin(a) * wide * wob * (rz + 0.14)], 1)
        pos, tri = X.grid(g + c)
        stalk = X.tube([c + [0.05, 1.55, 0], c + [0.0, 1.78, 0]], 0.05, H, X.HAT, 5)
        return X.merge([X.part(pos, X.outward(pos, tri, c), H, X.HAT), stalk])

    put("beret", beret(22, 1), beret(10, 0))

    def peak(z, r, drop, mat):
        """Visière de casquette."""
        a = np.linspace(-0.95, 0.95, 9)
        g = np.zeros((4, 9, 3))
        for i, k in enumerate((0, 0.5, 1, 1)):
            out_ = k * r * np.cos(a / 1.25) ** 1.2
            y = z - drop * k - 0.12 * np.sin(np.abs(a)) ** 2 * 2 - (0.07 if i == 3 else 0)
            g[i] = np.stack([np.cos(a) * (rx + 0.2) + out_, y, np.sin(a) * (rz + 0.2)], 1)
        pos, tri = X.grid(g + c, closed=False)
        under = np.concatenate([tri, tri[:, ::-1] + len(pos)])
        return X.part(np.concatenate([pos, pos - [0, 0.05, 0]]), under[:, ::-1], H, mat)

    put("cap", X.merge([cap_of(dome(0.2, 0.12, front=0.15), X.HAT), peak(0.28, 0.95, 0.22, X.HAT)]), X.merge([cap_of(dome(0.2, 0.12, 10, 4, 0.15), X.HAT), peak(0.28, 0.95, 0.22, X.HAT)]))

    def helmet(sides, n):
        rim = dome(0.42, -0.45, sides, n, front=0.75)
        band = X.tube(np.concatenate([rim[-1], rim[-1][:1]]), 0.06, H, X.DARK, 4, cap=False)
        return [cap_of(rim, X.HAT), band]

    put("helmet", X.merge(helmet(22, 8)), X.merge(helmet(12, 4)[:1]))

    def nape(sides):
        a = np.linspace(1.9, 2 * np.pi - 1.9, sides)
        g = np.array([np.stack([np.cos(a) * (rx + r), np.full(sides, y), np.sin(a) * (rz + r)], 1) for y, r in ((-0.4, 0.42), (-1.2, 0.5), (-2.1, 0.62))])
        pos, tri = X.grid(g + c, closed=False)
        return X.part(pos, X.outward(pos, tri, c), H, X.DARK)

    put("nape", nape(12), nape(6))
    # casque intégral de moto
    def crash(sides, n):
        def ring_at(a, b, off):
            """Point du casque : a depuis le sommet, b autour ; la mentonnière avance et le bas se resserre."""
            y = np.cos(a) * (np.where(np.cos(a) > 0, 1.35, 2.0) + 0.45 + off)
            r = np.maximum(np.sin(a), 0.0) ** 0.8
            chin = 0.42 * np.exp(-(((y + 1.15) / 0.7) ** 2)) * np.maximum(np.cos(b), 0) ** 2
            return np.stack([np.cos(b) * r * (rx + 0.5 + off + chin), np.full_like(b, y), np.sin(b) * r * (rz + 0.5 + off)], 1)

        turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        pos, tri = X.grid(np.array([ring_at(a, turn, 0) for a in np.linspace(0.02, 2.55, n)]) + c)
        front = np.linspace(-1.25, 1.25, max(5, sides // 2))
        p2, t2 = X.grid(np.array([ring_at(a, front, e) for a, e in ((1.22, -0.05), (1.28, 0.05), (1.6, 0.06), (1.86, 0.05), (1.92, -0.05))]) + c, closed=False)
        return X.merge([X.part(pos, X.outward(pos, tri, c), H, X.HAT), X.part(p2, X.outward(p2, t2, c), H, X.DARK)])

    put("crash", crash(22, 13), crash(9, 6))
    # cagoule : la tête, à peine gonflée
    m = {k: body.skin[k] for k in ("pos", "uv", "tri", "w")}
    q = m["pos"][m["tri"]].mean(1)
    slit = (np.abs(q[:, 1] - 22.42) < 0.3) & (q[:, 0] > 0.35) & (np.abs(q[:, 2]) < 0.95)
    m = submesh(m, (q[:, 1] > j["neck"][1] - 0.6) & (t.ring(q) < 1.9) & ~slit)
    m["nrm"] = soft_normals(m["pos"], m["tri"], 10)
    m["pos"] = m["pos"] + m["nrm"] * 0.09
    m["uv"] = m["uv"] * 0
    m["mat"] = np.full(len(m["pos"]), X.DARK)
    m["fab"] = np.zeros((len(m["pos"]), 2))
    m["w"] = np.concatenate([m["w"], np.zeros((len(m["w"]), EXTRA))], 1)
    put("mask", simplify(m, 700, 0), simplify(m, 150, 0))

    # gilet de combat : coque, plaques et chargeurs
    S2, S3 = INDEX["spine_02"], INDEX["spine_03"]
    sh = j["upperarm_r"]
    chest = lambda p: (p[:, 1] > 13.9) & (p[:, 1] < sh[1] + 0.9) & (np.abs(p[:, 2]) < 2.25 - 0.55 * np.clip((p[:, 1] - 17.2) / 2, 0, 1)) & (t.ring(p) > 1.45)
    vest = X.shell(t, chest, 0.55, 40, 520, X.GEAR)
    front = np.max(t.hi["pos"][(np.abs(t.hi["pos"][:, 2]) < 0.8) & (np.abs(t.hi["pos"][:, 1] - 16) < 1)][:, 0]) + 0.5
    rear = np.min(t.hi["pos"][(np.abs(t.hi["pos"][:, 2]) < 0.8) & (np.abs(t.hi["pos"][:, 1] - 16.8) < 1)][:, 0]) - 0.45
    gear = [X.block([front + 0.12, 14.95, z], [0.42, 1.25, 0.82], S2, X.GEAR) for z in (-1.0, 0, 1.0)]
    gear += [X.block([front - 0.1, 17.1, 0], [0.4, 1.7, 2.7], S3, X.GEAR), X.block([rear, 16.8, 0], [0.45, 3.0, 3.0], S3, X.GEAR), X.block([front + 0.02, 17.9, 1.3], [0.4, 0.9, 0.5], S3, X.DARK)]
    put("vest", X.merge([vest] + gear), X.shell(t, chest, 0.6, 40, 130, X.GEAR))
    # jambières et épaulières des CRS
    knee = j["calf_r"][1]
    shin = lambda p: (p[:, 1] > 2.2) & (p[:, 1] < knee + 0.9) & (p[:, 0] > np.interp(p[:, 1], [2, knee], [-0.75, -0.3])) & (np.abs(p[:, 2]) < 4)
    pads = lambda p: (np.abs(p[:, 2]) > sh[2] - 0.5) & (np.abs(p[:, 2]) < sh[2] + 2.3) & (p[:, 1] > sh[1] - 0.15)
    put("guards", X.merge([X.shell(t, shin, 0.62, 25, 260, X.DARK), X.shell(t, pads, 0.5, 25, 220, X.DARK)]), X.merge([X.shell(t, shin, 0.62, 25, 70, X.DARK), X.shell(t, pads, 0.5, 25, 60, X.DARK)]))

    # sacs
    strap = lambda s: X.tube([[rear + 0.5, 18.9, s * 1.2], [-0.4, 19.95, s * 1.35], [front - 0.62, 18.7, s * 1.45], [front - 0.5, 16.8, s * 1.75], [rear + 0.9, 15.4, s * 1.95]], 0.17, S3, X.DARK, 5)
    pack = [X.block([rear - 0.75, 16.9, 0], [1.9, 4.4, 3.4], S3, X.BAG, 0.6), X.block([rear - 1.75, 16.0, 0], [0.8, 2.0, 2.6], S3, X.BAG, 0.35)]
    put("backpack", X.merge(pack + [strap(1), strap(-1)]), pack[0])
    hip = [X.block([-0.4, 11.3, 2.75], [2.7, 2.3, 0.95], INDEX["pelvis"], X.BAG, 0.35), X.block([-0.4, 11.75, 3.2], [2.5, 1.2, 0.2], INDEX["pelvis"], X.BAG, 0.1)]
    sling = X.tube([[-0.9, 12.4, 2.75], [-1.75, 15, 2.0], [-1.45, 18.6, -0.6], [-0.4, 19.95, -1.5], [front - 0.55, 18.4, -0.7], [front - 0.05, 16, 0.9], [0.3, 12.5, 2.75]], 0.12, S2, X.BAG, 5)
    put("bag", X.merge(hip + [sling]), hip[0])
    # lunettes
    eye = body.eyes["pos"]
    ex, ey, ez = eye[:, 0].max() + 0.12, eye[:, 1].mean() + 0.02, np.abs(eye[:, 2]).mean()
    rim = lambda s: X.tube(np.array([[ex - 0.1 * abs(np.sin(a)), ey + 0.21 * np.sin(a), s * ez + 0.27 * np.cos(a)] for a in np.linspace(0, 2 * np.pi, 13)]), 0.018, H, X.DARK, 4, cap=False)
    side = lambda s: X.tube([[ex - 0.03, ey + 0.05, s * (ez + 0.27)], [ex - 0.5, ey + 0.08, s * (rz + 0.02)], [-0.25, ey + 0.05, s * (rz + 0.04)]], 0.018, H, X.DARK, 4)
    put("glasses", X.merge([rim(1), rim(-1), side(1), side(-1), X.tube([[ex, ey + 0.04, -0.14], [ex, ey + 0.04, 0.14]], 0.02, H, X.DARK, 4)]))
    # capuche rabattue et écharpe
    neck = j["neck"]
    hoodpath = X.arc([neck[0] + 0.15, neck[1] - 0.35, 0], 1, 0.75, 2 * np.pi - 0.75, 14, (1.45, 1.55), lambda a: 0.35 * np.cos(a) * -1)
    r = 0.28 + 0.5 * np.clip(-np.cos(np.linspace(0.75, 2 * np.pi - 0.75, 14)), 0, 1)
    put("hood", X.tube(hoodpath, r, S3, X.TOP, 9), X.tube(hoodpath[::2], r[::2], S3, X.TOP, 5))
    ring = lambda n, y, s: X.arc([neck[0] + 0.25, neck[1] + y, 0], 1, 0, 2 * np.pi, n, (1.4 * s, 1.4 * s), lambda a: 0.35 * -np.cos(a) + 0.05 * np.sin(3 * a))
    tail = X.tube([[neck[0] + 1.6, neck[1] + 0.2, 0.5], [neck[0] + 1.75, neck[1] - 0.7, 0.62], [front + 0.2, 18.3, 0.75], [front + 0.25, 16.6, 0.9]], [0.4, 0.42, 0.46, 0.5], S3, X.BAG, 7)
    put("scarf", X.merge([X.tube(ring(15, 0.2, 1), 0.42, INDEX["neck"], X.BAG, 8, cap=False), X.tube(ring(15, 0.75, 0.9), 0.36, INDEX["neck"], X.BAG, 8, cap=False), tail]), X.merge([X.tube(ring(8, 0.4, 1), 0.5, INDEX["neck"], X.BAG, 5, cap=False), tail]))

    # objets portés : repère du personnage
    R = ROOT
    tub = np.array([[[x * k + 13.2 + (1 - k) * 0.4, y, z * k] for x, z in ((4.6, 2.4), (5.2, 1.4), (5.2, -1.4), (4.6, -2.4), (-4.2, -2.6), (-4.8, -1.6), (-4.8, 1.6), (-4.2, 2.6))] for y, k in ((6.1, 0.05), (6.2, 0.72), (7.4, 0.9), (9.6, 1.0), (9.5, 0.93), (7.6, 0.85))])
    pos, tri = X.grid(tub)
    nac = X.part(pos, X.outward(pos, tri, np.array([13, 8.5, 0])), R, X.BAG)
    a = np.linspace(0.05, 1.75, 6)
    hood = np.array([[[8.9 + 3.9 * np.cos(np.pi - q) * 1.0 + 0.0, 9.5 + 3.7 * np.sin(q) * np.cos(b) ** 0.7 if abs(b) < 1.5 else 9.5, 2.65 * np.sin(b)] for b in np.linspace(-1.5, 1.5, 9)] for q in a])
    pos, tri = X.grid(hood, closed=False)
    both = X.part(np.concatenate([pos, pos * 0.99 + [0.1, 0.05, 0]]), np.concatenate([tri, tri[:, ::-1] + len(pos)]), R, X.BAG)
    bars = [X.tube([[5.2, 13.6, z], [7.2, 12.0, z], [10, 6.4, z], [17, 1.9, z]], 0.16, R, X.METAL, 5) for z in (-2.7, 2.7)]
    bars += [X.tube([[17.2, 9.0, z], [9.2, 1.9, z]], 0.16, R, X.METAL, 5) for z in (-2.7, 2.7)]
    bars += [X.tube([[5.2, 13.6, -2.8], [5.2, 13.6, 2.8]], 0.24, R, X.DARK, 6)]
    wheel = lambda x, z, n: X.merge([X.tube([[x + 1.75 * np.cos(q), 1.9 + 1.75 * np.sin(q), z] for q in np.linspace(0, 2 * np.pi, n)], 0.2, R, X.DARK, 5, cap=False), X.tube([[x, 1.9, z - 0.25], [x, 1.9, z + 0.25]], 0.45, R, X.METAL, 7), X.tube([[x - 1.6, 1.9, z], [x + 1.6, 1.9, z]], 0.07, R, X.METAL, 4), X.tube([[x, 0.3, z], [x, 3.5, z]], 0.07, R, X.METAL, 4)])
    wheels = [wheel(x, z, 15) for x in (9.2, 17) for z in (-2.9, 2.9)]
    put("stroller", X.merge([nac, both] + bars + wheels), X.merge([nac, both] + bars + [wheel(x, z, 7) for x in (9.2, 17) for z in (-2.9, 2.9)]))
    d = X.dog(ROOT + 1)
    put("dog", d, simplify(d, 170, 0))
    # canne à pêche : elle part de la main droite ; sa ligne descend jusqu'à l'eau
    tip = [30.0, 26.5, 1.5]
    rod = [X.tube([[5.2, 13.2, 2.2], [8, 14.7, 2.1]], 0.24, R, X.WOOD, 6), X.tube([[8, 14.7, 2.1], [19, 20.9, 1.8], tip], [0.16, 0.11, 0.05], R, X.DARK, 5), X.tube([tip, [30.0, -19, 1.5]], 0.045, R, X.WHITE, 3)]
    rod += [X.lathe([(0.02, -0.7), (0.5, -0.2), (0.5, 0.2), (0.02, 0.7)], [30, -19, 1.5], R, X.HAT, 8), X.tube([[6.9, 13.6, 2.1], [6.9, 13.6, 2.7]], 0.45, R, X.METAL, 8)]
    put("rod", X.merge(rod))
    HELD = R + EXTRA - 1
    put("pole", X.tube([[0, -5.5, 0], [0, 9.6, 0]], 0.2, HELD, X.WOOD, 6))
    loaf = X.tube(np.array([[0, y, 0.12 * np.sin(y * 0.4)] for y in np.linspace(-3.2, 5.2, 8)]), [0.2, 0.42, 0.5, 0.52, 0.52, 0.5, 0.4, 0.18], HELD, X.CRUST, 8)
    put("baguette", loaf)
    near, far = [], []
    for name, ((n, lay), (f, _)) in out.items():
        for to, m in ((near, n), (far, f)):
            if name != "glasses" or to is near:
                to.append(tag(m, name, m["mat"], lay))
    return join(near), join(far)


def hair_maps(textures, layers):
    for k in (1, 2):
        n = load(f"{textures}/T_Hair_{k}_Normal.png") * 2 - 1
        c = load(f"{textures}/T_Hair_{k}_BaseColor.png").mean(-1)
        layers[f"hair-{k}"] = np.dstack([0.5 + 0.5 * n[..., 0], 0.5 - 0.5 * n[..., 1], np.clip(c / np.percentile(c, 90), 0, 1), np.full(c.shape, 0.5)])


# ----- fichier binaire : un en-tête JSON, puis les tableaux


class Pack:
    def __init__(self):
        self.head, self.data = {}, b""

    def put(self, a, dtype, scale=None):
        if scale:
            top = np.iinfo(dtype).max
            a = np.round(np.clip(np.asarray(a) / scale, -1, 1) * top)
        a = np.ascontiguousarray(a).astype(dtype)
        ref = {"at": len(self.data), "n": int(a.size), "type": np.dtype(dtype).name}
        raw = a.tobytes()
        self.data += raw + b"\0" * (-len(raw) % 4)
        return ref

    def mesh(self, m):
        w = m["w"]
        o = np.argsort(-w, 1)[:, :4]
        k = np.take_along_axis(w, o, 1)
        k = np.round(k / k.sum(1, keepdims=True) * 255)
        k[:, 0] += 255 - k.sum(1)
        n = len(w)
        return {
            "count": n,
            "pos": self.put(np.column_stack([m["pos"], np.zeros(n)]), np.int16, 64),
            "nrm": self.put(np.column_stack([m["nrm"], np.zeros(n)]), np.int8, 1),
            "uv": self.put(np.clip(m["uv"], 0, 1) * 65535, np.uint16),
            "fab": self.put(m["fab"], np.int16, 32),
            "bone": self.put(o, np.uint8),
            "weight": self.put(k, np.uint8),
            "tag": self.put(m["tag"], np.uint8),
            "index": self.put(m["tri"].ravel(), np.uint16),
        }

    def save(self, path):
        head = json.dumps(self.head, separators=(",", ":")).encode()
        head += b" " * (-(len(head) + 4) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<I", len(head)) + head + self.data)


def main(packs, out):
    os.makedirs(out, exist_ok=True)
    find = lambda p: glob.glob(glob.escape(packs) + "/" + p)[0]
    base = find("universal-base-characters/*/Base Characters")
    textures = base + "/Textures"
    pack, layers = Pack(), {}
    hair_maps(textures, layers)
    bodies = {s: Body(f"{base}/Godot - UE/Superhero_{n}_FullBody.gltf", s) for s, n in (("m", "Male"), ("f", "Female"))}
    meshes = {}
    for s, body in bodies.items():
        file = "Hair_Buzzed" if s == "m" else "Hair_BuzzedFemale"
        g = Gltf(find(f"universal-base-characters/*/Hairstyles/Rigged to Head Bone/glTF*/{file}.gltf"))
        m = g.mesh()
        buzz = {"pos": (m["pos"] - to_game(g.rest()["Head"][1])) * body.scale + body.joint[INDEX["head"]], "tri": m["tri"]}
        t, *levels = person(body, textures, layers, buzz)
        meshes[s], meshes[s + "-far"] = levels
        if s == "m":
            meshes["x"], meshes["x-far"] = accessories(t, packs, layers)
    for k, m in meshes.items():
        # les triangles d'une même pièce se suivent : le jeu les dessine d'un bloc
        m["tri"] = m["tri"][np.argsort(m["tag"][m["tri"][:, 0], 0], kind="stable")]
        print(k, len(m["pos"]), "sommets", len(m["tri"]), "triangles")
    pack.head = {
        "fps": FPS, "bones": BONES, "parent": [-1 if PARENT[b] is None else INDEX[PARENT[b]] for b in BONES], "parts": PARTS,
        "joint": {s: np.round(b.joint, 4).tolist() for s, b in bodies.items()},
        "meshes": {k: pack.mesh(m) for k, m in meshes.items()},
    }  # fmt: skip
    # animations
    ual = [find(f"universal-animation-library{e}/*/Unreal-Godot/UAL{n}_Standard.glb") for e, n in (("", 1), ("-2", 2))]
    lib = Library(ual, bodies["m"])
    clips = {k: lib.read(f, n) + (None,) for k, (f, n, _) in CLIPS.items()}
    for k, (q, h, cycle, slip, _) in gaits(lib).items():
        print(k, "cycle %.1f, glissement %.2f" % (cycle, slip))
        clips[k] = (q, h, cycle)
    quats, hips, at, info = [], [], 0, {}
    for k, (q, h, cycle) in clips.items():
        info[k] = {"at": at, "n": len(q), "loop": cycle is not None or CLIPS[k][2]} | ({"cycle": round(cycle, 3)} if cycle else {})
        at += len(q)
        q = np.where(q[..., 3:] < 0, -q, q)
        quats.append(q)
        hips.append(h)
    pack.head["clips"] = info
    pack.head["quats"] = pack.put(np.concatenate(quats), np.int16, 1)
    pack.head["hips"] = pack.put(np.concatenate(hips), np.int16, 32)
    pack.head["layers"] = LAYERS
    pack.save(f"{out}/people.bin")
    for name in LAYERS:
        v = layers[name]
        if name.startswith("skin"):
            webp(f"{out}/{name}.webp", v[0], 82)
            v = v[1]
        webp(f"{out}/{name}-n.webp", tiles(v), 78)


main(*sys.argv[1:3])
