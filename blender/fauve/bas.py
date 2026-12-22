"""Bas : short de sport ou de combat, jogging."""
from mathutils import Vector

from . import commun as c
from . import mannequin as m

DEFAUT = {
    "longueur": 100,     # taille → bas, en cm
    "aisance": 2.5,
    "ampleur": 0.4,      # largeur de jambe
    "ceinture": 4.5,     # hauteur de ceinture, en cm
    "cheville": 6,       # hauteur du bord-côte de cheville (0 = ourlet)
    "bandes": False,     # bandes contrastées sur les côtés
    "poche": "laterales",
    "epaisseur": 1.4,
    "souplesse": 0.4,
    "surplus": 0.012,
}
TAILLE = 1.045


def generer(p):
    p = {**DEFAUT, **p}
    a = p["aisance"] / 100
    bas = max(TAILLE - p["longueur"] / 100, 0.055)
    ceinture, cheville = p["ceinture"] / 100, p["cheville"] / 100

    def volumes(bm):
        lignes = []
        for i in range(12):
            z = 0.80 + i * (TAILLE + 0.03 - 0.80) / 11
            la, lb, dy = m.torse(z)
            serre = min(max((z - (TAILLE - ceinture - 0.02)) / 0.03, 0), 1)
            e = a * (1 - serre) + 0.006 * serre
            lignes.append((z, la + e, lb + e, dy))
        c.colonne(bm, lignes)
        for s in (-1, 1):
            pts = []
            for i in range(26):
                z = bas - 0.03 + (0.90 - bas + 0.03) * i / 25
                r, x, dy = m.jambe(z)
                cible = r + a + (0.095 + a - (r + a)) * p["ampleur"] * 0.9
                if cheville and z < bas + cheville + 0.05:
                    t = min(max((z - bas - cheville * 0.7) / 0.06, 0), 1)
                    cible = (r + 0.008) * (1 - t) + cible * t
                # Les deux jambes ne se touchent pas sous l'entrejambe.
                ecart = max(cible + 0.017 - x, 0) if z < 0.77 else 0
                pts.append((Vector((s * (x + ecart), dy, z)), cible, cible * 1.05))
            c.tube(bm, pts)

    peau = c.fondre("bas", volumes, voxel=0.0085, lissage=8)
    corps = m.corps()
    k = c.Coupe(peau)
    k.plan((0, 0, bas), (0, 0, -1), retirer=True)
    k.plan((0, 0, TAILLE), (0, 0, 1), retirer=True)
    k.zone("corps", lambda q: True)
    k.plan((0, 0, TAILLE - ceinture), (0, 0, 1))
    k.zone("ceinture", lambda q: q.z > TAILLE - ceinture)
    if cheville:
        k.plan((0, 0, bas + cheville), (0, 0, 1))
        k.zone("bords", lambda q: q.z < bas + cheville)
    else:
        k.plan((0, 0, bas + 0.024), (0, 0, 1), fil=True)
    milieu = lambda q: q.z < TAILLE - ceinture
    dehors = lambda q: abs(q.x) > m.jambe(max(q.z, 0.07))[1] + 0.02
    if p["bandes"]:
        for y in (-0.042, 0.042):
            k.plan((0, y, 0), (0, 1, 0), faces=lambda q: milieu(q) and dehors(q) and q.z > bas + cheville)
        k.zone("bandes", lambda q: milieu(q) and dehors(q) and abs(q.y) < 0.042 and q.z > bas + cheville)
        k.plan((0, 0, 0), (0, 1, 0), faces=lambda q: milieu(q) and not dehors(q), bord=True, fil=True)
    else:
        k.plan((0, 0, 0), (0, 1, 0), faces=milieu, bord=True, fil=True)
    k.plan((0, 0, 0), (0, 1, 0), faces=lambda q: not milieu(q), bord=True)
    k.plan((0, 0, 0), (1, 0, 0), faces=milieu, bord=True, fil=True)
    mesures = [
        ["Tour de taille à plat", k.tour(TAILLE - 0.01), 1.0],
        ["Largeur de hanches", k.tour(0.90), 1.0],
        ["Longueur côté", round((TAILLE - bas) * 100, 1), 1.0],
        ["Largeur de cuisse", k.tour(0.70, lambda q: q.x > 0), 1.0],
        ["Largeur du bas de jambe", k.tour(bas + 0.012, lambda q: q.x > 0), 0.5],
        ["Hauteur de ceinture", p["ceinture"], 0.5],
    ]
    k.terminer()

    def nommer(zone, q):
        cote = "gauche" if q.x < 0 else "droit"
        if zone == "corps":
            return f"{'Devant' if q.y < 0 else 'Dos'} {cote}"
        if zone == "ceinture":
            return "Ceinture devant" if q.y < 0 else "Ceinture dos"
        return f"Bande {'gauche' if q.x < 0 else 'droite'}" if zone == "bandes" else f"Bas de jambe {cote}"

    patron = c.mettre_a_plat(peau, None, nommer)
    c.faire_tomber(peau, corps, lambda z, q: 1.0 if z == "ceinture" else 0.0, souplesse=p["souplesse"], surplus=p["surplus"])
    c.adoucir(peau, 2)

    objs = [peau]
    from .haut import _surface

    if p["poche"] == "laterales":
        for s in (-1, 1):
            d = Vector((-s * 0.42, 0, 1)).normalized()
            n = Vector((d.z, 0, -d.x))
            o = Vector((s * 0.138, 0, TAILLE - ceinture - 0.075))
            plans = [(o + n * 0.008, n), (o - n * 0.008, -n), (o + d * 0.068, d), (o - d * 0.075, -d)]
            patte = c.piece_posee(f"poche{s}", peau, "poches", plans, 0.0025, face=lambda f: f.calc_center_median().y < 0)
            if len(patte.data.polygons) > 8:
                patron += c.mettre_a_plat(patte, None, lambda z, q, s=s: f"Entrée de poche {'gauche' if s < 0 else 'droite'}")
                objs.append(patte)
    fils = c.coutures(objs)
    for s in (-1, 1):
        pts = []
        for i in range(20):
            z = TAILLE - ceinture / 2 - 0.0070 * i
            x = s * (0.010 + 0.0005 * i)
            pts.append(Vector((x, _surface(peau, x, z) - 0.0035, z)))
        fils.append(c.fil("cordon", "cordon", pts, 0.0026))
    c.epaissir(peau, p["epaisseur"] / 1000 * 2)
    for o in objs[1:]:
        c.epaissir(o, 0.003)
    return c.assembler("bas", objs + fils), patron, mesures
