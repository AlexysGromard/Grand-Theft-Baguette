# Lecture des glTF de Quaternius, ramenés aux axes du jeu : x vers l'avant, y vers le haut, z à droite.
import json
import os
import struct

import numpy as np

DTYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def to_game(v):
    """Le personnage des fichiers regarde vers z ; celui du jeu, vers x. Vaut aussi pour l'axe d'un quaternion."""
    out = np.array(v, float)
    out[..., 0], out[..., 2] = np.array(v)[..., 2], -np.array(v)[..., 0]
    return out


def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a, float), -1, 0)
    bx, by, bz, bw = np.moveaxis(np.asarray(b, float), -1, 0)
    return np.stack(
        [
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        ],
        -1,
    )


def qinv(q):
    return np.asarray(q, float) * [-1, -1, -1, 1]


def qrot(q, v):
    q, v = np.asarray(q, float), np.asarray(v, float)
    u, w = q[..., :3], q[..., 3:]
    return v + 2 * np.cross(u, np.cross(u, v) + w * v)


def axis_angle(axis, a):
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    return np.append(axis * np.sin(a / 2), np.cos(a / 2))


class Gltf:
    def __init__(self, path):
        raw = open(path, "rb").read()
        if raw[:4] == b"glTF":
            n = struct.unpack("<I", raw[12:16])[0]
            self.j, self.bin = json.loads(raw[20 : 20 + n]), raw[20 + n + 8 :]
        else:
            self.j = json.loads(raw)
            uri = os.path.basename(self.j["buffers"][0]["uri"])
            self.bin = open(os.path.join(os.path.dirname(path), uri), "rb").read()
        self.nodes = self.j["nodes"]
        self.names = [n["name"] for n in self.nodes]
        self.parent = {c: i for i, n in enumerate(self.nodes) for c in n.get("children", [])}

    def accessor(self, i):
        a = self.j["accessors"][i]
        view, dtype, n = self.j["bufferViews"][a["bufferView"]], DTYPES[a["componentType"]], WIDTH[a["type"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        row = np.dtype(dtype).itemsize * n
        stride = view.get("byteStride", row)
        raw = np.frombuffer(self.bin, np.uint8, offset=start, count=stride * (a["count"] - 1) + row)
        rows = np.lib.stride_tricks.as_strided(raw, (a["count"], row), (stride, 1)).copy()
        out = rows.view(dtype).reshape(a["count"], n)
        if a.get("normalized"):
            return out / np.iinfo(dtype).max
        return out.astype(float if dtype == np.float32 else int)

    def mesh(self, name=None):
        """Sommets, triangles et poids d'un maillage : name est un bout du nom de son noeud."""
        node = next(n for n in self.nodes if "mesh" in n and (name is None or name in n["name"]))
        p = self.j["meshes"][node["mesh"]]["primitives"][0]
        at = {k: self.accessor(v) for k, v in p["attributes"].items()}
        joints = [self.names[k] for k in self.j["skins"][node["skin"]]["joints"]]
        return {
            "pos": to_game(at["POSITION"]),
            "nrm": to_game(at["NORMAL"]),
            "uv": at["TEXCOORD_0"],
            "tri": self.accessor(p["indices"]).reshape(-1, 3),
            "joint": at["JOINTS_0"],
            "weight": at["WEIGHTS_0"] / at["WEIGHTS_0"].sum(1, keepdims=True),
            "names": joints,
        }

    def world(self, local):
        """Rotation et position de chaque noeud ; local(i) donne sa rotation et sa translation."""
        done = {}

        def visit(i):
            if i not in done:
                q, t = local(i)
                if i in self.parent:
                    pq, pt = visit(self.parent[i])
                    q, t = qmul(pq, q), pt + qrot(pq, t)
                done[i] = (q, t)
            return done[i]

        return {self.names[i]: visit(i) for i in range(len(self.nodes))}

    def rest(self):
        def local(i):
            n = self.nodes[i]
            return np.array(n.get("rotation", [0, 0, 0, 1.0])), np.array(n.get("translation", [0, 0, 0.0]))

        return self.world(local)

    def clip(self, name, fps):
        """Rotations et positions du monde à chaque image : (durée, liste de world())."""
        a = next(a for a in self.j["animations"] if a["name"] == name)
        tracks, end = {}, 0
        for c in a["channels"]:
            s = a["samplers"][c["sampler"]]
            t, v = self.accessor(s["input"])[:, 0], self.accessor(s["output"])
            tracks[c["target"]["node"], c["target"]["path"]] = t, v
            end = max(end, t[-1])

        def value(i, path, default, at):
            if (i, path) not in tracks:
                return np.array(self.nodes[i].get(path, default), float)
            t, v = tracks[i, path]
            k = np.clip(np.searchsorted(t, at) - 1, 0, max(0, len(t) - 2))
            if len(t) == 1:
                return v[0]
            f = np.clip((at - t[k]) / (t[k + 1] - t[k]), 0, 1)
            b = v[k + 1]
            if path == "rotation" and np.dot(v[k], b) < 0:
                b = -b
            out = v[k] + (b - v[k]) * f
            return out / np.linalg.norm(out) if path == "rotation" else out

        n = max(1, round(end * fps))
        return end, [
            self.world(
                lambda i: (value(i, "rotation", [0, 0, 0, 1], end * k / n), value(i, "translation", [0, 0, 0], end * k / n))
            )
            for k in range(n + 1)
        ]
