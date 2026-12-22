"""Mannequin de référence (environ 1,80 m, taille M) : toutes les pièces sont construites dessus."""
import math

from mathutils import Vector

from . import commun as c

ANGLE_BRAS = math.radians(35)
EPAULE = Vector((0.172, 0, 1.415))
POIGNET = 0.56  # distance épaule → poignet
HANCHE_X = 0.088

# [z, demi-largeur, demi-profondeur, décalage avant/arrière]
TORSE = [
    (0.80, 0.150, 0.105, 0.0), (0.90, 0.172, 0.118, 0.004), (0.98, 0.166, 0.112, 0.0), (1.08, 0.145, 0.098, -0.004),
    (1.18, 0.154, 0.106, -0.006), (1.30, 0.176, 0.118, -0.006), (1.38, 0.178, 0.110, -0.002), (1.44, 0.150, 0.086, 0.006),
    (1.48, 0.090, 0.066, 0.010), (1.52, 0.060, 0.058, 0.010), (1.60, 0.054, 0.056, 0.004),
]


def direction(cote):
    return Vector((cote * math.sin(ANGLE_BRAS), 0, -math.cos(ANGLE_BRAS)))


def bras(cote, t):
    return Vector((cote * EPAULE.x, 0, EPAULE.z)) + direction(cote) * t


def _interpoler(lignes, z):
    if z <= lignes[0][0]:
        return lignes[0][1:]
    for (z0, *r0), (z1, *r1) in zip(lignes, lignes[1:]):
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            t = t * t * (3 - 2 * t)
            return [a + (b - a) * t for a, b in zip(r0, r1)]
    return lignes[-1][1:]


def torse(z):
    return _interpoler(TORSE, z)


# [z, rayon, x, décalage avant/arrière]
JAMBE = [
    (0.07, 0.036, 0.112, 0.012), (0.18, 0.043, 0.110, 0.010), (0.32, 0.057, 0.106, 0.012), (0.47, 0.054, 0.101, -0.002),
    (0.62, 0.070, 0.096, 0.0), (0.78, 0.083, 0.090, 0.0), (0.88, 0.082, 0.086, 0.0),
]


def jambe(z):
    return _interpoler(JAMBE, z)


def _corps(bm):
    c.colonne(bm, TORSE)
    c.ellipsoide(bm, (0, -0.004, 1.685), (0.076, 0.096, 0.118))
    for s in (-1, 1):
        c.ellipsoide(bm, bras(s, 0.0), (0.050, 0.052, 0.050))
        c.tube(bm, [(bras(s, t), r) for t, r in ((0.0, 0.050), (0.12, 0.047), (0.27, 0.039), (0.34, 0.040), (0.56, 0.027), (0.60, 0.028))])
        c.tube(bm, [(bras(s, t), a, b) for t, a, b in ((0.57, 0.020, 0.028), (0.63, 0.018, 0.040), (0.70, 0.016, 0.036), (0.75, 0.010, 0.020))])
        c.tube(bm, [(Vector((s * x, dy, z)), r) for z, r, x, dy in JAMBE])
        c.tube(bm, [(Vector((s * 0.113, y, h)), a, b) for y, h, a, b in ((0.055, 0.035, 0.030, 0.034), (0.0, 0.040, 0.034, 0.040), (-0.10, 0.026, 0.042, 0.024), (-0.17, 0.018, 0.030, 0.014))])


def corps():
    obj = c.fondre("mannequin", _corps, voxel=0.009, lissage=6)
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def exporter(dossier):
    """Deux mannequins : buste (hauts) et jambes (bas)."""
    import bmesh, bpy

    for nom, z, sens in (("buste", 0.80, -1), ("jambes", 1.20, 1)):
        c.vider()
        obj = corps()
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        r = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-5, plane_co=(0, 0, z), plane_no=(0, 0, sens), clear_outer=True)
        # Pour les jambes : sans les mains ni les avant-bras.
        if nom == "jambes":
            for s in (-1, 1):
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().x * s > 0.185 and f.calc_center_median().z > 0.6], context="FACES")
        if nom == "buste":
            for s in (-1, 1):
                pass
        bords = [e for e in bm.edges if e.is_boundary]
        if bords:
            bmesh.ops.holes_fill(bm, edges=bords, sides=0)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bm.to_mesh(obj.data)
        bm.free()
        m = bpy.data.materials.new("mannequin")
        obj.data.materials.append(m)
        c.exporter(obj, f"{dossier}/{nom}.glb")
