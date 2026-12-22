"""Point d'entrée Blender.

  blender --background --python blender/generer.py -- --piece tshirt-court --sortie public/models/library
  blender --background --python blender/generer.py -- --reglages reglages.json --sortie dossier --nom mon-modele

Écrit <nom>.glb (maillage), <nom>.json (patron et mesures) et deux aperçus .webp.
"""
import argparse
import json
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)

from fauve import bas, commun, gant, haut, mannequin  # noqa: E402

MODULES = {"haut": haut, "bas": bas, "gant": gant}


def produire(module, reglages, dossier, nom):
    commun.vider()
    obj, patron, mesures = MODULES[module].generer(reglages)
    os.makedirs(dossier, exist_ok=True)
    commun.exporter(obj, os.path.join(dossier, f"{nom}.glb"))
    fiche = {
        "module": module,
        "reglages": {**MODULES[module].DEFAUT, **reglages},
        "zones": sorted({m.name for m in obj.data.materials}),
        "mesures": [{"nom": n, "cm": v, "tolerance": t} for n, v, t in mesures],
        "patron": patron,
    }
    with open(os.path.join(dossier, f"{nom}.json"), "w", encoding="utf-8") as f:
        json.dump(fiche, f, ensure_ascii=False, separators=(",", ":"))
    triangles = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    commun.apercus(obj, dossier, nom)
    print(f"FAUVE_OK {nom} triangles={triangles} pieces={len(patron)} mesures={mesures}")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--piece", action="append")
    args.add_argument("--mannequins", action="store_true")
    args.add_argument("--reglages")
    args.add_argument("--nom")
    args.add_argument("--sortie", required=True)
    a = args.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    sortie = os.path.abspath(a.sortie)
    if a.mannequins:
        os.makedirs(os.path.join(sortie, "mannequins"), exist_ok=True)
        mannequin.exporter(os.path.join(sortie, "mannequins"))
    if a.reglages:
        with open(a.reglages, encoding="utf-8") as f:
            r = json.load(f)
        produire(r["module"], r["reglages"], sortie, a.nom)
    if a.piece:
        with open(os.path.join(ICI, "pieces.json"), encoding="utf-8") as f:
            pieces = json.load(f)
        for nom in pieces if a.piece == ["toutes"] else a.piece:
            produire(pieces[nom]["module"], pieces[nom]["reglages"], os.path.join(sortie, pieces[nom]["categorie"]), nom)


try:
    main()
except Exception:
    import traceback

    traceback.print_exc()
    sys.exit(1)
