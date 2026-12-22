"""Outils partagés : volumes, découpes, mise à plat, tombé du tissu, coutures, export.

Repère Blender en mètres : x = droite, -y = devant, z = haut. L'export glTF le convertit
en y = haut et +z = devant, comme la scène de FauveF16.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

EXPOSANT = 2.3  # section « légèrement carrée », plus proche d'un corps qu'une ellipse


# --------------------------------------------------------------------------- scène
def vider():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"


def lier(nom, maille):
    obj = bpy.data.objects.new(nom, maille)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def activer(obj):
    for autre in bpy.context.scene.objects:
        autre.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


# --------------------------------------------------------------------------- volumes
def loft(bm, anneaux):
    """Volume fermé passant par des anneaux [(centre, axe_u, axe_v, rayon_u, rayon_v)]."""
    n = 48
    anneaux = lisser_anneaux(anneaux)
    boucles = []
    for centre, u, v, a, b in anneaux:
        boucle = []
        for i in range(n):
            t = 2 * math.pi * i / n
            c, s = math.cos(t), math.sin(t)
            cu = math.copysign(abs(c) ** (2 / EXPOSANT), c)
            sv = math.copysign(abs(s) ** (2 / EXPOSANT), s)
            boucle.append(bm.verts.new(centre + u * (a * cu) + v * (b * sv)))
        boucles.append(boucle)
    for bas, haut in zip(boucles, boucles[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((bas[i], bas[j], haut[j], haut[i]))
    bm.faces.new(list(reversed(boucles[0])))
    bm.faces.new(boucles[-1])


def lisser_anneaux(anneaux, pas=4):
    """Ajoute des anneaux intermédiaires (Catmull-Rom) pour des silhouettes rondes, sans facettes."""
    if len(anneaux) < 3:
        return anneaux
    res = []
    for i in range(len(anneaux) - 1):
        p0, p1, p2, p3 = (anneaux[min(max(i + d, 0), len(anneaux) - 1)] for d in (-1, 0, 1, 2))
        for j in range(pas):
            t = j / pas
            f = lambda a, b, c, d: ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3) / 2
            res.append(tuple(max(v, 0.001) if k > 2 else v for k, v in enumerate(f(*q) for q in zip(p0, p1, p2, p3))))
    return [*res, anneaux[-1]]


def colonne(bm, lignes):
    """Volume vertical : [(z, demi-largeur, demi-profondeur, décalage_y)]."""
    loft(bm, [(Vector((0, dy, z)), Vector((1, 0, 0)), Vector((0, 1, 0)), a, b) for z, a, b, dy in lignes])


def tube(bm, points):
    """Volume le long d'une suite de points [(position, rayon)] ou [(position, rayon, rayon_profondeur)]."""
    anneaux = []
    for i, p in enumerate(points):
        avant = points[max(i - 1, 0)][0]
        apres = points[min(i + 1, len(points) - 1)][0]
        axe = (Vector(apres) - Vector(avant)).normalized()
        v = Vector((0, 1, 0))
        v = (v - axe * v.dot(axe)).normalized()
        u = v.cross(axe).normalized()
        anneaux.append((Vector(p[0]), u, v, p[1], p[2] if len(p) > 2 else p[1]))
    loft(bm, anneaux)


def ellipsoide(bm, centre, rayons):
    m = Matrix.Translation(centre) @ Matrix.Diagonal((*rayons, 1))
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=1, matrix=m)


def fondre(nom, construire, voxel=0.009, lissage=8):
    """Fond plusieurs volumes en une seule peau continue, au maillage régulier."""
    bm = bmesh.new()
    construire(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Grille en biais : le tissu ne se plie plus le long des colonnes du maillage.
    biais = Matrix.Rotation(0.42, 4, "Z") @ Matrix.Rotation(0.2, 4, "X")
    bm.transform(biais)
    maille = bpy.data.meshes.new(nom)
    bm.to_mesh(maille)
    bm.free()
    obj = lier(nom, maille)
    activer(obj)
    remesh = obj.modifiers.new("peau", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    lisse = obj.modifiers.new("lisse", "SMOOTH")
    lisse.factor = 0.5
    lisse.iterations = lissage
    bpy.ops.object.modifier_apply(modifier="peau")
    bpy.ops.object.modifier_apply(modifier="lisse")
    obj.data.transform(biais.inverted())
    return obj


# --------------------------------------------------------------------------- atelier de coupe
class Coupe:
    """Peau en cours de découpe : ouvertures, zones nommées et lignes de couture."""

    def __init__(self, obj):
        self.obj = obj
        self.bm = bmesh.new()
        self.bm.from_mesh(obj.data)
        self.couture = self.bm.edges.layers.int.new("couture")  # 1 = fil visible
        self.patron = self.bm.edges.layers.int.new("patron")  # 1 = bord de pièce à plat
        self.zones = []

    def plan(self, point, normale, faces=None, retirer=False, fil=False, bord=False):
        """Coupe suivant un plan. `retirer` supprime le côté vers lequel pointe la normale."""
        point, normale = Vector(point), Vector(normale).normalized()
        choisies = [f for f in self.bm.faces if faces is None or faces(f.calc_center_median())]
        geom = list({e for f in choisies for e in (*f.verts, *f.edges)}) + choisies
        res = bmesh.ops.bisect_plane(
            self.bm, geom=geom, dist=1e-5, plane_co=point, plane_no=normale, clear_outer=False, clear_inner=False
        )
        aretes = {g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMEdge)}
        if bord:
            # `geom_cut` oublie les arêtes déjà posées sur le plan : une seule suffirait à relier deux pièces.
            cote = {f: (f.calc_center_median() - point).dot(normale) for f in self.bm.faces}
            for e in self.bm.edges:
                if len(e.link_faces) == 2 and cote[e.link_faces[0]] * cote[e.link_faces[1]] < 0:
                    if faces is None or any(faces(f.calc_center_median()) for f in e.link_faces):
                        aretes.add(e)
        aretes = list(aretes)
        for e in aretes:
            if fil:
                e[self.couture] = 1
            if bord:
                e[self.patron] = 1
        if retirer:
            dehors = [
                f
                for f in self.bm.faces
                if (faces is None or faces(f.calc_center_median()))
                and (f.calc_center_median() - point).dot(normale) > 0
            ]
            bmesh.ops.delete(self.bm, geom=dehors, context="FACES")
        return aretes

    def courbe(self, champ, faces=None, retirer=False, fil=False, bord=False):
        """Coupe le long de la ligne où `champ(point)` vaut 0. `retirer` supprime le côté positif."""
        bm = self.bm
        choisies = [f for f in bm.faces if faces is None or faces(f.calc_center_median())]
        valeurs = {v: champ(v.co) for f in choisies for v in f.verts}
        neufs = set()
        for e in {e for f in choisies for e in f.edges}:
            a, b = e.verts
            va, vb = valeurs[a], valeurs[b]
            if va * vb < 0:
                _, neuf = bmesh.utils.edge_split(e, a, min(max(va / (va - vb), 0.02), 0.98))
                neufs.add(neuf)
            elif va == 0 or vb == 0:
                neufs.add(a if va == 0 else b)
        aretes = []
        for f in choisies:
            coupes = [v for v in f.verts if v in neufs]
            if len(coupes) == 2:
                e = bm.edges.get(coupes)
                if e is None:
                    bmesh.utils.face_split(f, *coupes)
                    e = bm.edges.get(coupes)
                if e:
                    aretes.append(e)
        for e in aretes:
            if fil:
                e[self.couture] = 1
            if bord:
                e[self.patron] = 1
        if retirer:
            dehors = [f for f in bm.faces if (faces is None or faces(f.calc_center_median())) and champ(f.calc_center_median()) > 0]
            bmesh.ops.delete(bm, geom=dehors, context="FACES")
        return aretes

    def zone(self, nom, test):
        """Range dans la zone `nom` toutes les faces dont le centre répond au test."""
        if nom not in self.zones:
            self.zones.append(nom)
        index = self.zones.index(nom)
        for f in self.bm.faces:
            if test(f.calc_center_median()):
                f.material_index = index

    def limites(self):
        """Chaque limite entre deux zones devient une couture et un bord de pièce."""
        for e in self.bm.edges:
            if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index:
                e[self.couture] = 1
                e[self.patron] = 1

    def tour(self, z, test=lambda c: True):
        """Demi-tour à plat (cm) mesuré à une hauteur donnée."""
        copie = self.bm.copy()
        faces = [f for f in copie.faces if test(f.calc_center_median())]
        geom = list({e for f in faces for e in (*f.verts, *f.edges)}) + faces
        res = bmesh.ops.bisect_plane(copie, geom=geom, dist=1e-5, plane_co=(0, 0, z), plane_no=(0, 0, 1))
        total = sum(e.calc_length() for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge))
        copie.free()
        return round(total * 50, 1)

    def terminer(self):
        self.limites()
        bmesh.ops.triangulate(self.bm, faces=[f for f in self.bm.faces if len(f.verts) > 4])
        seules = [v for v in self.bm.verts if not v.link_faces]
        bmesh.ops.delete(self.bm, geom=seules, context="VERTS")
        for e in self.bm.edges:
            e.seam = bool(e[self.patron])
        for f in self.bm.faces:
            f.smooth = True
        self.obj.data.materials.clear()
        for nom in self.zones:
            self.obj.data.materials.append(bpy.data.materials.get(nom) or bpy.data.materials.new(nom))
        self.bm.to_mesh(self.obj.data)
        self.bm.free()
        return self.obj


# --------------------------------------------------------------------------- mise à plat
def mettre_a_plat(obj, haut=None, nommer=None):
    """Déplie la pièce à l'échelle réelle (1 unité UV = 1 m) et renvoie les contours du patron en cm.

    `haut(zone, centre)` donne la direction 3D qui doit pointer vers le haut du patron.
    `nommer(zone, centre)` donne le nom simple de la pièce.
    """
    activer(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.active
    noms = [m.name for m in obj.data.materials]
    vues, pieces, curseur = set(), [], 0.0
    bm.faces.ensure_lookup_table()
    for depart in bm.faces:
        if depart.index in vues:
            continue
        pile, ilot = [depart], []
        vues.add(depart.index)
        while pile:
            f = pile.pop()
            ilot.append(f)
            for e in f.edges:
                if e.seam:
                    continue
                for g in e.link_faces:
                    if g.index not in vues:
                        vues.add(g.index)
                        pile.append(g)
        if len(ilot) < 6:
            continue
        zone = noms[depart.material_index]
        centre = sum((f.calc_center_median() for f in ilot), Vector()) / len(ilot)
        boucles = [l for f in ilot for l in f.loops]
        q = np.array([l[uv].uv[:] for l in boucles])
        p = np.array([l.vert.co[:] for l in boucles])
        # Échelle réelle : aire 3D / aire dépliée.
        aire3 = sum(f.calc_area() for f in ilot)
        aire2 = 0.0
        signe = 0.0
        for f in ilot:
            pts = [l[uv].uv for l in f.loops]
            a = sum(pts[i].cross(pts[(i + 1) % len(pts)]) for i in range(len(pts))) / 2
            aire2 += abs(a)
            signe += a
        q = (q - q.mean(0)) * math.sqrt(aire3 / max(aire2, 1e-12))
        # Rotation : la direction « haut » de la pièce devient la verticale du patron.
        direction = np.array((haut(zone, centre) if haut else Vector((0, 0, 1)))[:])
        valeur = (p - p.mean(0)) @ direction
        pente, *_ = np.linalg.lstsq(q, valeur, rcond=None)
        angle = math.pi / 2 - math.atan2(pente[1], pente[0])
        c, s = math.cos(angle), math.sin(angle)
        q = q @ np.array([[c, s], [-s, c]])
        q -= q.min(0)
        for l, (x, y) in zip(boucles, q):
            l[uv].uv = (x + curseur, y)
        dedans = {f.index for f in ilot}
        segments = {}
        for f in ilot:
            for l in f.loops:
                voisines = [g for g in l.edge.link_faces if g.index in dedans]
                if l.edge.seam or len(voisines) == 1:
                    a, b = l[uv].uv, l.link_loop_next[uv].uv
                    segments[(round(a.x, 5), round(a.y, 5))] = (round(b.x, 5), round(b.y, 5))
        contours = []
        while segments:
            debut, suite = next(iter(segments.items()))
            contour = [debut]
            del segments[debut]
            while suite in segments:
                contour.append(suite)
                suite = segments.pop(suite)
            if len(contour) > 8:
                contours.append(simplifier([((x - curseur) * 100, y * 100) for x, y in contour]))
        contours.sort(key=len, reverse=True)
        largeur, hauteur = (q.max(0) - q.min(0)) * 100
        if contours:
            pieces.append(
                {
                    "zone": zone,
                    "label": nommer(zone, centre) if nommer else zone,
                    "largeur": round(float(largeur), 1),
                    "hauteur": round(float(hauteur), 1),
                    "contours": contours,
                }
            )
        curseur += float(q.max(0)[0]) + 0.02
    bm.to_mesh(obj.data)
    bm.free()
    return pieces


def simplifier(points, tolerance=0.12):
    """Douglas-Peucker : garde la forme avec peu de points."""

    def rec(pts):
        if len(pts) < 3:
            return pts
        a, b = np.array(pts[0]), np.array(pts[-1])
        ab = b - a
        n = np.linalg.norm(ab)
        t = np.array(pts) - a
        d = np.abs(ab[0] * t[:, 1] - ab[1] * t[:, 0]) / n if n > 1e-9 else np.linalg.norm(t, axis=1)
        i = int(d.argmax())
        if d[i] < tolerance:
            return [pts[0], pts[-1]]
        return rec(pts[: i + 1])[:-1] + rec(pts[i:])

    milieu = len(points) // 2
    res = rec(points[: milieu + 1])[:-1] + rec(points[milieu:])
    return [[round(x, 1), round(y, 1)] for x, y in res]


# --------------------------------------------------------------------------- tombé du tissu
def faire_tomber(obj, corps, fixe, images=45, souplesse=0.4, surplus=0.03, serrer=()):
    """Simule le tissu posé sur le mannequin. `fixe(zone, co)` renvoie le poids de maintien (0 à 1)."""
    noms = [m.name for m in obj.data.materials]
    groupe = obj.vertex_groups.new(name="fixe")
    zones = {}
    for f in obj.data.polygons:
        for i in f.vertices:
            zones.setdefault(i, noms[f.material_index])
    for v in obj.data.vertices:
        poids = fixe(zones.get(v.index, ""), v.co)
        if poids > 0:
            groupe.add([v.index], poids, "REPLACE")

    # Légère irrégularité : sans elle, le tissu plie pile au milieu, comme du carton.
    from mathutils import noise

    for v in obj.data.vertices:
        v.co += v.normal * 0.0022 * noise.noise(v.co * 14)

    choc = corps.modifiers.new("choc", "COLLISION")
    corps.collision.thickness_outer = 0.004
    corps.collision.cloth_friction = 12
    tissu = obj.modifiers.new("tissu", "CLOTH")
    r = tissu.settings
    r.quality = 8
    r.mass = 0.25
    r.air_damping = 2
    r.tension_stiffness = r.compression_stiffness = 18
    r.shear_stiffness = 6
    r.bending_stiffness = souplesse
    r.vertex_group_mass = "fixe"
    r.pin_stiffness = 1
    r.shrink_min = -surplus  # un peu trop de tissu : c'est ce qui crée les plis
    tissu.collision_settings.distance_min = 0.004
    tissu.collision_settings.collision_quality = 3
    scene = bpy.context.scene
    tissu.point_cache.frame_end = images
    for image in range(1, images + 1):
        scene.frame_set(image)
    activer(obj)
    bpy.ops.object.modifier_apply(modifier="tissu")
    corps.modifiers.remove(choc)
    obj.vertex_groups.clear()


def adoucir(obj, fois=2):
    m = obj.modifiers.new("doux", "SMOOTH")
    m.factor = 0.4
    m.iterations = fois
    activer(obj)
    bpy.ops.object.modifier_apply(modifier="doux")


# --------------------------------------------------------------------------- pièces rapportées
def piece_posee(nom, source, zone, plans, dehors=0.003, face=lambda f: f.calc_center_median().y < 0):
    """Pièce posée sur le vêtement (poche, bande, patte) : copie la surface, la découpe, la décolle."""
    bm = bmesh.new()
    bm.from_mesh(source.data)
    noms = [m.name for m in source.data.materials]
    for couche in ("couture", "patron"):
        c = bm.edges.layers.int.get(couche)
        for e in bm.edges:
            e[c] = 0
    bmesh.ops.delete(
        bm,
        geom=[f for f in bm.faces if noms[f.material_index] not in ("corps", "manches", "bords", "coque") or not face(f)],
        context="FACES",
    )
    for point, normale in plans:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=point, plane_no=normale, clear_outer=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * dehors
    for f in bm.faces:
        f.material_index = 0
        f.smooth = True
    c = bm.edges.layers.int.get("couture")
    for e in bm.edges:
        e.seam = False
        if e.is_boundary:
            e[c] = 1
    maille = bpy.data.meshes.new(nom)
    bm.to_mesh(maille)
    bm.free()
    maille.materials.append(bpy.data.materials.get(zone) or bpy.data.materials.new(zone))
    return lier(nom, maille)


def fil(nom, zone, points, rayon, ferme=False):
    """Cordon, zip ou piqûre : fil rond passant par des points."""
    courbe = bpy.data.curves.new(nom, "CURVE")
    courbe.dimensions = "3D"
    courbe.bevel_depth = rayon
    courbe.bevel_resolution = 2
    courbe.use_fill_caps = True
    s = courbe.splines.new("POLY")
    s.points.add(len(points) - 1)
    for p, co in zip(s.points, points):
        p.co = (*co, 1)
    s.use_cyclic_u = ferme
    obj = lier(nom, courbe)
    activer(obj)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.view_layer.objects.active
    obj.data.materials.clear()
    obj.data.materials.append(bpy.data.materials.get(zone) or bpy.data.materials.new(zone))
    for f in obj.data.polygons:
        f.use_smooth = True
    return obj


def coutures(objs, rayon=0.0007, zone="couture"):
    """Pose un fil sur toutes les lignes marquées « couture »."""
    faits = []
    for obj in objs:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        couche = bm.edges.layers.int.get("couture")
        if couche is None:
            bm.free()
            continue
        bm.normal_update()
        restantes = {e for e in bm.edges if e[couche]}
        while restantes:
            e = restantes.pop()
            chaine = [e.verts[0], e.verts[1]]
            for sens in (True, False):
                while True:
                    bout = chaine[-1] if sens else chaine[0]
                    suite = next((x for x in bout.link_edges if x in restantes), None)
                    if not suite:
                        break
                    restantes.discard(suite)
                    autre = suite.other_vert(bout)
                    chaine.append(autre) if sens else chaine.insert(0, autre)
            if len(chaine) < 5:
                continue
            ferme = chaine[0] == chaine[-1]
            pts = [v.co + v.normal * rayon * 0.9 for v in (chaine[:-1] if ferme else chaine)]
            faits.append(fil("fil", zone, pts, rayon, ferme))
        bm.free()
    return faits


def epaissir(obj, epaisseur):
    """Donne une vraie épaisseur aux bords libres (ourlet, encolure, poignets)."""
    m = obj.modifiers.new("epaisseur", "SOLIDIFY")
    m.thickness = epaisseur
    m.offset = -1
    m.use_rim_only = True
    activer(obj)
    bpy.ops.object.modifier_apply(modifier="epaisseur")


def assembler(nom, objs):
    activer(objs[0])
    for o in objs:
        o.select_set(True)
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = nom
    # Un matériau par zone, dans la limite de 1.
    return obj


# --------------------------------------------------------------------------- export et aperçus
def exporter(obj, chemin):
    activer(obj)
    bpy.ops.export_scene.gltf(
        filepath=chemin,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
    )


COULEURS = {
    "col": "#2c2f36", "bords": "#2c2f36", "zip": "#9aa3ad", "couture": "#1b1c20", "cordon": "#d8d4ca",
    "ceinture": "#1b1c20", "bandes": "#c8b89a", "pouce": "#8e2620", "paume": "#33363d", "manchette": "#e2ded5",
    "scratch": "#24262b", "coque": "#1c1e22",
}


def apercus(obj, dossier, nom, taille=420):
    """Images face et dos sur fond transparent, pour la bibliothèque."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = taille
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 82
    scene.view_settings.view_transform = "Standard"
    monde = bpy.data.worlds.new("studio")
    scene.world = monde
    monde.use_nodes = True
    monde.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.52, 0.56, 1)
    monde.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    for m in obj.data.materials:
        m.use_nodes = True
        h = COULEURS.get(m.name, "#5b6270")
        rgb = [(int(h[i : i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]
        p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*rgb, 1)
        p.inputs["Roughness"].default_value = 0.4 if m.name in ("coque", "pouce", "manchette", "zip") else 0.85
        m.use_backface_culling = False
    bouts = [obj.matrix_world @ Vector(b) for b in obj.bound_box]
    bas = Vector([min(b[i] for b in bouts) for i in range(3)])
    haut = Vector([max(b[i] for b in bouts) for i in range(3)])
    centre, etendue = (bas + haut) / 2, max(haut - bas)
    for autre in bpy.context.scene.objects:
        if autre is not obj:
            autre.hide_render = True
    for pos, force, largeur in (((-1.2, -1.8, 1.6), 85, 0.8), ((1.6, -1.2, 0.4), 30, 1.0), ((0.6, 1.8, 1.4), 85, 0.8)):
        l = bpy.data.lights.new("lum", "AREA")
        l.energy = force * etendue**2
        l.size = largeur * etendue
        o = lier("lum", l)
        o.location = centre + Vector(pos) * etendue
        o.rotation_euler = (centre - o.location).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = etendue * 1.08
    camera = lier("cam", cam)
    scene.camera = camera
    for vue, sens in (("face", -1), ("dos", 1)):
        camera.location = centre + Vector((0, sens * etendue * 4, 0))
        camera.rotation_euler = (centre - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{dossier}/{nom}-{vue}.webp"
        bpy.ops.render.render(write_still=True)
