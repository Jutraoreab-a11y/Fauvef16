"""Gant de boxe : coque rembourrée, pouce, paume, manchette et bande de fermeture."""
import math

import bmesh
import bpy
from mathutils import Vector

from . import commun as c

DEFAUT = {
    "poids_oz": 14,          # 8 à 18 : règle le volume général
    "rembourrage": 1.0,      # épaisseur de mousse
    "manchette": 12,         # longueur de manchette, en cm
}


def _creuser(obj, profondeur=0.0028, rayon=0.007):
    """La mousse gonfle entre les coutures : on enfonce la surface près de chaque couture."""
    from mathutils.kdtree import KDTree

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    couche = bm.edges.layers.int.get("couture")
    pts = [v.co.copy() for e in bm.edges if e[couche] for v in e.verts]
    if pts:
        arbre = KDTree(len(pts))
        for i, p in enumerate(pts):
            arbre.insert(p, i)
        arbre.balance()
        bm.normal_update()
        normales = [v.normal.copy() for v in bm.verts]
        for v, n in zip(bm.verts, normales):
            d = arbre.find(v.co)[2]
            v.co -= n * profondeur * math.exp(-((d / rayon) ** 2))
    bm.to_mesh(obj.data)
    bm.free()


def generer(p):
    p = {**DEFAUT, **p}
    taille = (p["poids_oz"] / 14) ** (1 / 3)
    r = p["rembourrage"]
    lm = p["manchette"] / 100
    V = Vector

    def coque(bm):
        # Dos de la main (-y) très rembourré, doigts repliés vers la paume (+y).
        c.colonne(bm, [
            (-lm - 0.02, 0.060, 0.052, 0.0), (-lm * 0.75, 0.058, 0.050, 0.0), (-lm * 0.35, 0.054, 0.047, 0.0), (0.0, 0.053, 0.046, 0.0),
            (0.035, 0.060, 0.052 * r, -0.004), (0.075, 0.071 * r, 0.062 * r, -0.008), (0.115, 0.078 * r, 0.069 * r, -0.007),
            (0.150, 0.077 * r, 0.069 * r, -0.002), (0.178, 0.066 * r, 0.061 * r, 0.004), (0.197, 0.046 * r, 0.043 * r, 0.009),
            (0.207, 0.022 * r, 0.020 * r, 0.012),
        ])
        c.ellipsoide(bm, (0.002, 0.044, 0.128), (0.062 * r, 0.044 * r, 0.054 * r))

    def pouce(bm):
        c.tube(bm, [
            (V((-0.034, 0.010, 0.004)), 0.012), (V((-0.044, 0.012, 0.018)), 0.021 * r), (V((-0.062, 0.018, 0.046)), 0.027 * r),
            (V((-0.076, 0.026, 0.078)), 0.029 * r), (V((-0.078, 0.036, 0.106)), 0.027 * r), (V((-0.072, 0.042, 0.124)), 0.020 * r),
            (V((-0.068, 0.044, 0.133)), 0.009),
        ])

    objs, patron = [], []
    corps = c.fondre("coque", coque, voxel=0.0034, lissage=10)
    k = c.Coupe(corps)
    k.plan((0, 0, -lm), (0, 0, -1), retirer=True)
    k.zone("coque", lambda q: True)
    k.plan((0, 0, 0.006), (0, 0, 1))
    k.plan((0, 0, -lm + 0.008), (0, 0, 1), fil=True)
    k.plan((0, 0, 0), (1, 0, 0), faces=lambda q: q.y > 0 and q.z < 0.006, bord=True, fil=True)
    # Paume : côté intérieur, sous les doigts repliés.
    dedans = lambda q: q.y > 0.0
    k.plan((0, 0.012, 0), (0, 1, 0), faces=lambda q: 0.006 < q.z < 0.098)
    k.plan((0, 0, 0.098), (0, 0, 1), faces=dedans)
    k.zone("paume", lambda q: q.y > 0.012 and 0.006 < q.z < 0.098)
    k.zone("manchette", lambda q: q.z < 0.006)
    # Panneaux de la coque : ligne des phalanges et liaison dos / doigts.
    k.plan((0, 0.012, 0), (0, 1, 0), faces=lambda q: q.z > 0.098, fil=True, bord=True)
    k.plan((0, 0, 0.118), (0, 0.25, 1), faces=lambda q: q.y < 0.012 and q.z > 0.09, fil=True, bord=True)
    mesures = [
        ["Hauteur totale", round((0.209 + lm) * 100 * taille, 1), 0.5],
        ["Largeur de la coque", round(0.156 * r * 100 * taille, 1), 0.5],
        ["Épaisseur de la coque", round(0.138 * r * 100 * taille, 1), 0.5],
        ["Longueur de manchette", round(lm * 100 * taille, 1), 0.5],
        ["Hauteur de la bande de fermeture", round(5 * taille, 1), 0.3],
        ["Tour de poignet à plat", round(15 * taille, 1), 0.5],
    ]
    k.terminer()
    patron += c.mettre_a_plat(corps, None, lambda z, q: "Manchette" if z == "manchette" else "Paume" if z == "paume" else ("Doigts" if q.y > 0.012 else ("Dessus de frappe" if q.z > 0.115 else "Dos de la main")))
    _creuser(corps)
    objs.append(corps)

    po = c.fondre("pouce", pouce, voxel=0.0032, lissage=6)
    k = c.Coupe(po)
    k.zone("pouce", lambda q: True)
    k.plan((0, 0.020, 0), (-0.15, 1, 0), fil=True, bord=True)
    k.terminer()
    patron += c.mettre_a_plat(po, None, lambda z, q: "Pouce dessous" if q.y > 0.020 else "Pouce dessus")
    _creuser(po, 0.0018, 0.005)
    objs.append(po)

    # Bande de fermeture : fait le tour et se referme sur elle-même côté dos de la main.
    haut, bas = -lm * 0.5 + 0.026, -lm * 0.5 - 0.026
    bm = bmesh.new()
    n, rangs = 96, 6
    lignes = []
    for j in range(rangs + 1):
        z = bas + (haut - bas) * j / rangs
        ligne = []
        for i in range(n + 1):
            t = i / n
            ang = math.radians(-150) + math.radians(415) * t
            jeu = 0.0012 + 0.0035 * t
            s, cc = math.sin(ang), math.cos(ang)
            # La bande épouse la manchette : on lit sa surface dans chaque direction.
            _, co, *_ = corps.ray_cast(Vector((cc * 0.2, s * 0.2, z)), Vector((-cc, -s, 0)))
            ligne.append(bm.verts.new((co.x + cc * jeu, co.y + s * jeu, z)))
        lignes.append(ligne)
    for x, y in zip(lignes, lignes[1:]):
        for i in range(n):
            bm.faces.new((x[i], x[i + 1], y[i + 1], y[i]))
    couche = bm.edges.layers.int.new("couture")
    bm.edges.layers.int.new("patron")
    for ligne in (lignes[1], lignes[-2]):
        for x, y in zip(ligne, ligne[1:]):
            bm.edges.get((x, y))[couche] = 1
    for f in bm.faces:
        f.smooth = True
    maille = bpy.data.meshes.new("scratch")
    bm.to_mesh(maille)
    bm.free()
    maille.materials.append(bpy.data.materials.new("scratch"))
    bande = c.lier("scratch", maille)
    patron += c.mettre_a_plat(bande, None, lambda z, q: "Bande de fermeture")
    fils = c.coutures(objs + [bande], 0.0006)
    c.epaissir(corps, 0.007)
    m = bande.modifiers.new("e", "SOLIDIFY")
    m.thickness, m.offset = 0.0026, 1
    c.activer(bande)
    bpy.ops.object.modifier_apply(modifier="e")
    objs.append(bande)

    obj = c.assembler("gant", objs + fils)
    obj.scale = (taille,) * 3
    c.activer(obj)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj, patron, mesures
