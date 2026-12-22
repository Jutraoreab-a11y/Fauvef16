"""Hauts : t-shirts, sweat à capuche, bomber. Une seule fonction, réglée par des paramètres."""
import math

from mathutils import Vector

from . import commun as c
from . import mannequin as m

DEFAUT = {
    "longueur": 70,        # épaule → bas, en cm
    "aisance": 2.8,        # espace entre le corps et le tissu, en cm
    "ampleur": 0.4,        # 0 = près du corps, 1 = droit et large
    "manche": 22,          # longueur de manche, en cm
    "manche_large": 1.0,   # largeur de manche
    "epaule_tombante": 0,  # en cm
    "col": "rond",         # rond, capuche, bord_cote
    "bas_cote": 0,         # hauteur du bord-côte du bas, en cm (0 = simple ourlet)
    "poignet": 0,          # hauteur du bord-côte de manche, en cm
    "fermeture": "aucune", # aucune, zip
    "poche": "aucune",     # aucune, kangourou, laterales
    "epaisseur": 1.4,      # mm
    "souplesse": 0.4,      # plus grand = tissu plus rigide
    "surplus": 0.008,
}
HAUT_EPAULE = 1.50


def generer(p):
    p = {**DEFAUT, **p}
    a = p["aisance"] / 100
    bas = max(HAUT_EPAULE - p["longueur"] / 100, 0.50)
    manche = min(p["manche"] / 100, m.POIGNET + 0.02)
    capuche, montant = p["col"] == "capuche", p["col"] == "bord_cote"
    cote_bas, poignet = p["bas_cote"] / 100, p["poignet"] / 100
    poitrine = m.torse(1.30)

    def section(z):
        la, lb, dy = m.torse(max(z, 0.80))
        if z < 1.30:
            la += (max(poitrine[0], la) - la) * (0.35 + 0.65 * p["ampleur"])
            lb += (max(poitrine[1], lb) - lb) * (0.35 + 0.65 * p["ampleur"])
        la, lb = la + a + 0.012 * p["ampleur"], lb + a
        if cote_bas and z < bas + cote_bas + 0.05:
            # Le bord-côte resserre, le tissu gonfle juste au-dessus.
            t = min(max((z - bas - cote_bas * 0.7) / 0.06, 0), 1)
            k = 0.90 + 0.12 * t
            la, lb = la * k, lb * k
        return la, lb, dy

    def volumes(bm):
        zs = [bas - 0.03 + i * (1.40 - bas + 0.03) / 26 for i in range(27)]
        lignes = [(z, *section(z)) for z in zs]
        e = min(a, 0.03)
        lignes += [(1.45, 0.150 + a * 0.8, 0.088 + e, 0.006), (1.482, 0.100 + e * 0.6, 0.070 + e * 0.5, 0.010), (1.515, 0.070, 0.066, 0.010), (1.545, 0.066, 0.064, 0.008), (1.62, 0.064, 0.064, 0.004)]
        c.colonne(bm, lignes)
        if capuche:
            c.ellipsoide(bm, (0, 0.012, 1.675), (0.112, 0.142, 0.160))
            c.ellipsoide(bm, (0, 0.030, 1.580), (0.106, 0.112, 0.110))
        for s in (-1, 1):
            large = p["manche_large"]
            pts = []
            total = manche + 0.03
            for i in range(17):
                t = -0.04 + (total + 0.04) * i / 16
                k = max(t, 0) / m.POIGNET
                r = (0.066 + a * 0.75) * (1 - k) + (0.034 + a * 0.75) * k
                r *= large
                if poignet and t > manche - poignet - 0.03:
                    u = min(max((t - (manche - poignet - 0.03)) / 0.04, 0), 1)
                    r = r * (1 - u) + 0.036 * u
                # Le tube descend un peu sous l'épaule : emmanchure profonde sans bosse sur le dessus.
                creux = max(1 - k * 2.2, 0) * (0.012 + a * 0.35)
                d = m.direction(s)
                pts.append((m.bras(s, t) + Vector((d.z * s, 0, -abs(d.x))) * creux, r, r * 1.04))
            c.tube(bm, pts)

    peau = c.fondre("haut", volumes, voxel=0.0085, lissage=10)
    corps = m.corps()
    k = c.Coupe(peau)

    # Emmanchure : plan légèrement incliné, plus bas = plus large, pour ne jamais couper le corps.
    x_ep = 0.178 + a * 0.55 + p["epaule_tombante"] / 100
    pente = 0.20 + a
    n_em = Vector((1, 0, pente)).normalized()
    co_em = Vector((x_ep, 0, 1.47))
    dehors = lambda q, s: (Vector((q.x * s, q.y, q.z)) - co_em).dot(n_em) > 0
    est_manche = lambda q: dehors(q, 1) or dehors(q, -1)
    le_long = lambda q: (Vector((abs(q.x), q.y, q.z)) - m.bras(1, 0)).dot(m.direction(1))

    # Ouvertures : bas, manches, encolure.
    k.plan((0, 0, bas), (0, 0, -1), faces=lambda q: not est_manche(q), retirer=True)
    for s in (-1, 1):
        k.plan((s * co_em.x, 0, co_em.z), (s * n_em.x, 0, n_em.z), faces=lambda q, s=s: q.x * s > 0.10)
        k.plan(m.bras(s, manche), m.direction(s), faces=lambda q, s=s: q.x * s > 0 and dehors(q, s), retirer=True)
    # Encolure : courbe ronde vue de dessus, plus creusée devant que derrière.
    def encolure(jeu):
        def champ(q):
            y = q.y - 0.004
            ry = (0.101 if y < 0 else 0.093) + jeu
            # Tout ce qui monte le long du cou est du côté « col ».
            return max(1 - math.hypot(q.x / (0.090 + jeu), y / ry), (q.z - 1.515) * 12)
        return champ

    couture_col = encolure(0.0)
    au_col = lambda q: abs(q.x) < 0.15 and q.z > 1.37 and not est_manche(q)
    if capuche:
        tete = lambda q: q.z > 1.525 or (au_col(q) and couture_col(q) > 0)
        k.courbe(couture_col, faces=lambda q: au_col(q) and q.z < 1.525)
        # Ouverture du visage et sa coulisse.
        k.plan((0, -0.088, 1.62), (0, -1, 0.06), faces=lambda q: q.z > 1.525, retirer=True)
        k.plan((0, -0.066, 1.62), (0, -1, 0.06), faces=lambda q: q.z > 1.56, fil=True)
    elif montant:
        tete = lambda q: au_col(q) and couture_col(q) > 0
        k.plan((0, 0, 1.548), (0, -0.12, 1), faces=au_col, retirer=True)
        k.courbe(couture_col, faces=au_col)
    else:
        tete = lambda q: au_col(q) and couture_col(q) > 0
        k.courbe(encolure(-0.016), faces=au_col, retirer=True)
        k.courbe(couture_col, faces=au_col)

    k.zone("corps", lambda q: True)
    k.zone("manches", est_manche)
    k.zone("col", tete)
    if cote_bas:
        k.plan((0, 0, bas + cote_bas), (0, 0, 1), faces=lambda q: not est_manche(q))
        k.zone("bords", lambda q: not est_manche(q) and q.z < bas + cote_bas)
    else:
        k.plan((0, 0, bas + 0.022), (0, 0, 1), faces=lambda q: not est_manche(q), fil=True)
    for s in (-1, 1):
        if poignet:
            k.plan(m.bras(s, manche - poignet), m.direction(s), faces=lambda q, s=s: q.x * s > 0 and dehors(q, s))
        else:
            k.plan(m.bras(s, manche - 0.022), m.direction(s), faces=lambda q, s=s: q.x * s > 0 and dehors(q, s), fil=True)
    if poignet:
        k.zone("bords", lambda q: est_manche(q) and le_long(q) > manche - poignet)

    # Coutures de côté et d'épaule, dessous de manche, milieu de capuche, milieu devant.
    k.plan((0, 0, 0), (0, 1, 0), faces=lambda q: not est_manche(q) and not tete(q), bord=True, fil=True)
    axe = lambda q: (Vector((abs(q.x), 0, q.z)) - m.bras(1, 0)).cross(m.direction(1)).y
    dessous = 1 if axe(Vector((m.EPAULE.x, 0, 1.0))) > 0 else -1
    k.plan((0, 0, 0), (0, 1, 0), faces=lambda q: est_manche(q) and axe(q) * dessous > 0, bord=True, fil=True)
    if capuche:
        k.plan((0, 0, 0), (1, 0, 0), faces=tete, bord=True, fil=True)
    else:
        k.plan((0, 0, 0), (0, 1, 0), faces=lambda q: tete(q) and q.x > 0, bord=True)
    if p["fermeture"] == "zip":
        k.plan((0, 0, 0), (1, 0, 0), faces=lambda q: q.y < 0 and abs(q.x) < 0.05 and not est_manche(q), bord=True)

    mesures = [
        ["Largeur de poitrine", k.tour(1.27, lambda q: not est_manche(q)), 1.0],
        ["Longueur du corps", round((HAUT_EPAULE - bas) * 100, 1), 1.0],
        ["Longueur de manche", round((manche - 0.02) * 100, 1), 1.0],
        ["Largeur d’épaules", round(x_ep * 200, 1), 1.0],
        ["Largeur du bas", k.tour(bas + 0.012, lambda q: not est_manche(q)), 1.0],
    ]
    if poignet:
        mesures.append(["Hauteur des poignets", p["poignet"], 0.5])
    if cote_bas:
        mesures.append(["Hauteur du bord-côte du bas", p["bas_cote"], 0.5])
    k.terminer()

    def nommer(zone, q):
        cote = "gauche" if q.x < 0 else "droite"
        if zone == "corps":
            if q.y > 0:
                return "Dos"
            return "Devant" if p["fermeture"] != "zip" else f"Devant {'gauche' if q.x < 0 else 'droit'}"
        if zone == "manches":
            return f"Manche {cote}"
        if zone == "col":
            return f"Capuche {cote}" if capuche else "Col"
        return f"Poignet {'gauche' if q.x < 0 else 'droit'}" if est_manche(q) else ("Bas devant" if q.y < 0 else "Bas dos")

    def haut(zone, q):
        return -m.direction(1 if q.x > 0 else -1) if est_manche(q) else Vector((0, 0, 1))

    patron = c.mettre_a_plat(peau, haut, nommer)

    def fixe(zone, q):
        if zone != "col":
            return 0.0
        return 1.0 if q.z < 1.53 else 0.75

    c.faire_tomber(peau, corps, fixe, souplesse=p["souplesse"], surplus=p["surplus"])
    c.adoucir(peau, 2)

    objs = [peau]
    devant_y = lambda x, z: _surface(peau, x, z)
    if p["poche"] == "kangourou":
        h0, h1 = bas + cote_bas + 0.006, bas + cote_bas + 0.205
        plans = [((0, 0, h0), (0, 0, -1)), ((0, 0, h1), (0, 0, 1))]
        for s in (-1, 1):
            plans += [((s * 0.150, 0, 0), (s, 0, 0)), ((s * 0.150, 0, h0 + 0.075), (s * 0.13, 0, 0.055))]
        poche = c.piece_posee("poche", peau, "poches", plans, 0.0035)
        patron += c.mettre_a_plat(poche, None, lambda z, q: "Poche kangourou")
        objs.append(poche)
    elif p["poche"] == "laterales":
        for s in (-1, 1):
            d = Vector((s * 0.35, 0, 1)).normalized()
            n = Vector((d.z, 0, -d.x))
            o = Vector((s * 0.115, 0, bas + cote_bas + 0.12))
            plans = [(o + n * 0.010, n), (o - n * 0.010, -n), (o + d * 0.075, d), (o - d * 0.075, -d)]
            patte = c.piece_posee(f"poche{s}", peau, "poches", plans, 0.003)
            patron += c.mettre_a_plat(patte, None, lambda z, q, s=s: f"Patte de poche {'gauche' if s < 0 else 'droite'}")
            objs.append(patte)
    if p["fermeture"] == "zip":
        z1 = 1.535 if montant else 1.45
        pts = [Vector((0, devant_y(0, bas + 0.004 + (z1 - bas) * i / 60) - 0.0025, bas + 0.004 + (z1 - bas) * i / 60)) for i in range(61)]
        objs.append(c.fil("zip", "zip", pts, 0.0035))
        tirette = pts[-4] + Vector((0, -0.005, 0))
        objs.append(c.fil("tirette", "zip", [tirette, tirette + Vector((0, -0.003, -0.032))], 0.0032))
    fils = c.coutures(objs[:1] + [o for o in objs[1:] if o.name.startswith("poche")])
    if capuche:
        for s in (-1, 1):
            pts = []
            for i in range(26):
                z = 1.455 - 0.0088 * i
                x = s * (0.036 + 0.004 * math.sin(i * 0.35))
                pts.append(Vector((x, devant_y(x, z) - 0.004, z)))
            fils.append(c.fil("cordon", "cordon", pts, 0.0026))
    c.epaissir(peau, p["epaisseur"] / 1000 * 2)
    for o in objs[1:]:
        if o.name.startswith("poche"):
            c.epaissir(o, 0.003)
    return c.assembler("haut", objs + fils), patron, mesures


def _surface(obj, x, z):
    """Profondeur du devant du vêtement en (x, z)."""
    ok, co, *_ = obj.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    return co.y if ok else -0.12
