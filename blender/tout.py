#!/usr/bin/env python3
"""Régénère la bibliothèque, plusieurs Blender à la fois : python3 blender/tout.py [pièces…]"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
BLENDER = os.environ.get("BLENDER_PATH", "/Applications/Blender.app/Contents/MacOS/Blender")
pieces = sys.argv[1:] or [*json.loads((RACINE / "blender/pieces.json").read_text()), "mannequins"]


def lancer(piece):
    choix = ["--mannequins"] if piece == "mannequins" else ["--piece", piece]
    r = subprocess.run(
        [BLENDER, "--background", "--python-exit-code", "1", "--python", "blender/generer.py", "--", *choix, "--sortie", "public/models/library"],
        cwd=RACINE, capture_output=True, text=True,
    )
    utile = [l for l in (r.stdout + r.stderr).splitlines() if re.search(r"FAUVE_OK|Error|Traceback|File .*fauve", l)]
    print(f"[{'ok' if r.returncode == 0 else 'ECHEC'}] {piece}", *utile[-8:], sep="\n  ", flush=True)
    return r.returncode


with ThreadPoolExecutor(int(os.environ.get("PARALLELE", "3"))) as equipe:
    sys.exit(max(equipe.map(lancer, pieces)))
