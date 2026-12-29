"""Upgraded Route 04: City After Rain architectural skyscraper & street kit (city_kit.glb).

Exports (ground/waterline pivot at Z=0 Blender -> Y=0 Three.js, ZERO pure red!):
  - City_Tower_Supertall   (42 W x 42 D x 220 H m, chamfered corners, steel fins, sky-lobbies, spire)
  - City_Tower_Diagrid     (40 W x 40 D x 200 H m, real 3D diagonal X-bracing exoskeleton & terrace notch)
  - City_Tower_ArtDeco     (42 W x 46 D x 210 H m, tiered setbacks, fluted pilasters, amber cornice crown)
  - City_Tower_Cantilever  (40 W x 44 D x 200 H m, shifted glass volumes & sky-garden balustrades)
  - City_ArchBridge        (108 W x 22 D m, deck at Z=62 m, illuminated parabolic arch & smooth concrete piers)
  - City_GlassSkylight     (34 W x 2.4 H x 76 L m sloped glass atrium roof)
  - City_AtriumPodium      (34 W x 195 H x 76 L m supporting podium)
  - City_DinnerTerrace     (28 x 28 m rooftop deck, pergola, glowing round table & 6 guest torsos)
  - City_GuestHead         (separate head mesh for dynamic lookAt)
  - City_Streetlamp        (10 m curved cantilevered dark-steel twin LED boulevard lamp)
  - City_Car_Sedan         (sleek dark night traffic sedan, warm headlights + amber tailbar)
  - City_Car_SUV           (sleek dark night traffic SUV, warm headlights + amber tailbar)
  - City_WaterfrontBarge   (34 W x 48 L x 3.0 H m steel canal barge w/ timber deck, bollards & fenders)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = r"e:/project/interesting-html/project/no-chute/tools/blender"
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common as C


def _add_box(bm, center, size, mi=0, bevel=0.0):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center), verts=verts)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mi
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        b_ret = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
        for f in b_ret["faces"]:
            f.material_index = mi
        for v in b_ret["verts"]:
            if v.is_valid:
                for f in v.link_faces:
                    f.material_index = mi
    return verts


def _add_cyl(bm, p0, p1, r0, r1=None, segs=10, mi=0):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    if d.length < 1e-4:
        return
    d.normalize()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()
    ring0, ring1 = [], []
    for i in range(segs):
        a = (i / segs) * 2.0 * math.pi
        dv = u * math.cos(a) + v * math.sin(a)
        ring0.append(bm.verts.new(v0 + dv * r0))
        ring1.append(bm.verts.new(v1 + dv * r1))
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.material_index = mi
    bm.faces.new(list(reversed(ring0))).material_index = mi
    bm.faces.new(ring1).material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=False, uv_scale=0.025):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, smooth)
    C.smart_uv_box(obj, scale=uv_scale)
    for m in mats:
        obj.data.materials.append(m)
    return obj


def _add_rooftop_hvac(bm, z_base, mi_steel, mi_amber, spread=9.0):
    _add_box(bm, (-spread * 0.4, -spread * 0.35, z_base + 2.2), (10.5, 9.5, 4.4), mi=mi_steel, bevel=0.25)
    for cx in (spread * 0.35, spread * 0.35 - 5.5):
        _add_cyl(bm, (cx, spread * 0.35, z_base), (cx, spread * 0.35, z_base + 3.6), 2.3, 2.1, segs=12, mi=mi_steel)
    _add_cyl(bm, (-spread * 0.4, -spread * 0.35, z_base + 4.4), (-spread * 0.4, -spread * 0.35, z_base + 14.5), 0.38, 0.14, segs=8, mi=mi_steel)
    _add_box(bm, (-spread * 0.4, -spread * 0.35, z_base + 14.9), (0.9, 0.9, 0.9), mi=mi_amber)


def _build_tower_supertall(mat_glass, mat_steel, mat_amber, mat_warm_cove, col):
    """42 x 42 x 220 m chamfered glass supertall with protruding fin mullions, sky-lobbies & spire."""
    bm = bmesh.new()
    # Chamfered octagonal prism shaft via extruded 8-point contour
    def _oct_ring(hw, hd, ch, z):
        pts = [
            (-hw + ch, -hd, z), (hw - ch, -hd, z),
            (hw, -hd + ch, z), (hw, hd - ch, z),
            (hw - ch, hd, z), (-hw + ch, hd, z),
            (-hw, hd - ch, z), (-hw, -hd + ch, z),
        ]
        return [bm.verts.new(p) for p in pts]

    # Ground podium lobby -> mid shaft -> upper crown taper
    r0 = _oct_ring(21.0, 21.0, 3.6, 0.0)
    r1 = _oct_ring(21.0, 21.0, 3.6, 130.0)
    r2 = _oct_ring(19.2, 19.2, 4.4, 196.0)
    r3 = _oct_ring(17.5, 17.5, 4.8, 206.0)
    for ra, rb in ((r0, r1), (r1, r2), (r2, r3)):
        for i in range(8):
            j = (i + 1) % 8
            f = bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
            f.material_index = 0
    bm.faces.new(list(reversed(r0))).material_index = 1
    bm.faces.new(r3).material_index = 1

    # Protruding 3D brushed-steel vertical fin mullions on all 4 primary faces
    for fx in (-12.5, -4.2, 4.2, 12.5):
        for sy in (-21.1, 21.1):
            _add_box(bm, (fx, sy, 66.0), (0.95, 1.05, 132.0), mi=1)
        for sx in (-21.1, 21.1):
            _add_box(bm, (sx, fx, 66.0), (1.05, 0.95, 132.0), mi=1)

    # Twin recessed louvered mechanical sky-lobby belt bands with subtle warm cove uplights
    for bz, bw in ((82.0, 42.8), (130.0, 42.6)):
        _add_box(bm, (0, 0, bz), (bw, bw, 5.2), mi=1, bevel=0.35)
        _add_box(bm, (0, 0, bz + 2.8), (bw - 0.6, bw - 0.6, 0.55), mi=3)
    # Beveled glass parapet crown & warm roofline halo strip
    _add_box(bm, (0, 0, 207.4), (35.4, 35.4, 2.8), mi=1, bevel=0.4)
    _add_box(bm, (0, 0, 206.2), (35.8, 35.8, 0.65), mi=2)
    _add_rooftop_hvac(bm, 208.5, 1, 2, spread=8.5)
    # Illuminated slender pinnacle spire to 238 m
    _add_cyl(bm, (0, 0, 208.5), (0, 0, 238.0), 1.4, 0.16, segs=10, mi=1)
    _add_box(bm, (0, 0, 238.4), (0.95, 0.95, 0.95), mi=2)

    return _finalize_mesh("City_Tower_Supertall", bm, [mat_glass, mat_steel, mat_amber, mat_warm_cove], col, smooth=False, uv_scale=0.018)


def _build_tower_diagrid(mat_glass, mat_steel, mat_amber, mat_warm_cove, col):
    """40 x 40 x 200 m steel-blue curtain wall wrapped in real 3D diagonal X-bracing diagrid exoskeleton."""
    bm = bmesh.new()
    _add_box(bm, (0, 0, 56.0), (39.6, 39.6, 112.0), mi=0, bevel=0.35)
    # Carved cantilevered sky-terrace notch at Z=112..126 with warm illuminated soffit ceiling!
    _add_box(bm, (0, 0, 119.0), (26.0, 28.0, 14.0), mi=0)
    _add_box(bm, (0, 0, 125.6), (39.6, 39.6, 0.9), mi=3)
    _add_box(bm, (0, 0, 160.0), (39.6, 39.6, 68.0), mi=0, bevel=0.35)

    # Diagonal structural steel X-bracing diagrid wrapping all 4 facades
    tier_h = 28.0
    for iz in range(7):
        z0 = iz * tier_h
        z1 = z0 + tier_h
        if iz == 4:
            continue  # Leave sky-terrace open!
        for k in range(2):
            a0 = -19.0 + k * 19.0
            a1 = a0 + 19.0
            for sy in (-20.1, 20.1):
                _add_cyl(bm, (a0, sy, z0), (a1, sy, z1), 0.58, segs=6, mi=1)
                _add_cyl(bm, (a1, sy, z0), (a0, sy, z1), 0.58, segs=6, mi=1)
            for sx in (-20.1, 20.1):
                _add_cyl(bm, (sx, a0, z0), (sx, a1, z1), 0.58, segs=6, mi=1)
                _add_cyl(bm, (sx, a1, z0), (sx, a0, z1), 0.58, segs=6, mi=1)

    # Corner vertical structural columns & dramatic angled glass roof crown
    for sx in (-19.9, 19.9):
        for sy in (-19.9, 19.9):
            _add_box(bm, (sx, sy, 97.0), (1.7, 1.7, 194.0), mi=1, bevel=0.15)
    # Sloped triangular wedge glass crown (Z=194..216)
    v0 = bm.verts.new((-19.8, -19.8, 194.0))
    v1 = bm.verts.new((19.8, -19.8, 194.0))
    v2 = bm.verts.new((19.8, 19.8, 194.0))
    v3 = bm.verts.new((-19.8, 19.8, 194.0))
    v4 = bm.verts.new((-19.8, 19.8, 214.0))
    v5 = bm.verts.new((19.8, 19.8, 214.0))
    for f_vs in ((v0, v1, v5, v4), (v1, v2, v5), (v3, v0, v4), (v2, v3, v4, v5)):
        bm.faces.new(f_vs).material_index = 0
    _add_cyl(bm, (-19.8, 19.8, 214.0), (19.8, 19.8, 214.0), 0.6, segs=6, mi=2)

    return _finalize_mesh("City_Tower_Diagrid", bm, [mat_glass, mat_steel, mat_amber, mat_warm_cove], col, smooth=False, uv_scale=0.018)


def _build_tower_artdeco(mat_glass, mat_bronze, mat_amber, mat_warm_cove, col):
    """42 x 46 x 210 m stepped Neo-Art-Deco skyscraper with fluted pilasters & warm amber cornice crown."""
    bm = bmesh.new()
    tiers = [
        (0.0, 108.0, 42.0, 46.0),
        (108.0, 148.0, 34.0, 37.0),
        (148.0, 178.0, 25.0, 27.0),
        (178.0, 198.0, 16.0, 18.0),
    ]
    for z0, z1, tw, td in tiers:
        h = z1 - z0
        _add_box(bm, (0, 0, z0 + h * 0.5), (tw, td, h), mi=0, bevel=0.35)
        # Stepped bronze cornice & warm architectural uplighting strip at each setback
        _add_box(bm, (0, 0, z1 + 0.9), (tw + 1.4, td + 1.4, 1.8), mi=1, bevel=0.18)
        _add_box(bm, (0, 0, z1 + 2.0), (tw + 0.5, td + 0.5, 0.55), mi=3)
        # Fluted vertical stone/bronze pilasters framing window bays
        n_p = max(2, int(tw / 10))
        for k in range(-n_p, n_p + 1):
            px = (k / n_p) * (tw * 0.44)
            _add_box(bm, (px, -td * 0.5 - 0.35, z0 + h * 0.5), (1.45, 0.95, h), mi=1)
            _add_box(bm, (px, td * 0.5 + 0.35, z0 + h * 0.5), (1.45, 0.95, h), mi=1)
    # Sculpted illuminated lantern crown & twin masts
    _add_cyl(bm, (0, 0, 199.5), (0, 0, 211.0), 6.2, 2.2, segs=8, mi=2)
    for sx in (-4.8, 4.8):
        _add_cyl(bm, (sx, 0, 199.5), (sx, 0, 224.0), 0.42, 0.14, segs=8, mi=1)
    _add_box(bm, (-4.8, 0, 224.4), (0.85, 0.85, 0.85), mi=2)

    return _finalize_mesh("City_Tower_ArtDeco", bm, [mat_glass, mat_bronze, mat_amber, mat_warm_cove], col, smooth=False, uv_scale=0.018)


def _build_tower_cantilever(mat_glass, mat_steel, mat_amber, mat_warm_cove, col):
    """40 x 44 x 200 m contemporary shifted-volume skyscraper with cantilevered sky-gardens."""
    bm = bmesh.new()
    blocks = [
        (0.0, 0.0, 0.0, 74.0, 38.0, 42.0),
        (3.8, -2.5, 74.0, 138.0, 36.0, 38.0),
        (-3.2, 2.2, 138.0, 194.0, 34.0, 36.0),
    ]
    for cx, cy, z0, z1, tw, td in blocks:
        h = z1 - z0
        _add_box(bm, (cx, cy, z0 + h * 0.5), (tw, td, h), mi=0, bevel=0.35)
        # Sleek horizontal slab edge cornice & illuminated soffit strip
        _add_box(bm, (cx, cy, z0 + 0.8), (tw + 0.9, td + 0.9, 1.6), mi=1)
        _add_box(bm, (cx, cy, z1 - 0.6), (tw + 0.9, td + 0.9, 1.3), mi=1)
        _add_box(bm, (cx, cy, z1 + 0.25), (tw + 0.4, td + 0.4, 0.45), mi=3)
    # Corner recessed glass balustrades on terrace ledges
    _add_box(bm, (-3.2, 2.2, 196.2), (34.4, 36.4, 2.2), mi=1, bevel=0.25)
    _add_rooftop_hvac(bm, 197.2, 1, 2, spread=7.5)
    return _finalize_mesh("City_Tower_Cantilever", bm, [mat_glass, mat_steel, mat_amber, mat_warm_cove], col, smooth=False, uv_scale=0.018)


def _build_arch_bridge(mat_steel, mat_concrete, mat_arch_glow, col):
    """Illuminated parabolic steel arch bridge: deck 108W x 22D at Z=62, piers X=+-42."""
    bm = bmesh.new()
    _add_box(bm, (0, 0, 62.0), (108.0, 22.0, 4.5), mi=0, bevel=0.25)
    for sx in (-42.0, 42.0):
        _add_box(bm, (sx, 0, 30.0), (10.2, 20.4, 60.0), mi=1, bevel=0.55)
        _add_box(bm, (sx, 0, 4.0), (12.8, 23.0, 8.0), mi=1, bevel=0.45)

    n_seg = 28
    for sy in (-9.6, 9.6):
        prev = None
        for i in range(n_seg + 1):
            t = (i / n_seg) * 2.0 - 1.0
            x = t * 44.0
            z = 62.0 + (1.0 - t * t) * 44.0
            cur = Vector((x, sy, z))
            if prev is not None:
                _add_cyl(bm, prev, cur, 1.32, segs=10, mi=2)
            if i % 2 == 0 and 0 < i < n_seg:
                _add_cyl(bm, (x, sy, 63.8), (x, sy, z), 0.24, segs=6, mi=0)
            prev = cur

    prev_z_l = None
    prev_t = None
    for t in (-0.62, -0.36, -0.12, 0.12, 0.36, 0.62):
        x = t * 44.0
        z = 62.0 + (1.0 - t * t) * 44.0
        _add_cyl(bm, (x, -9.6, z), (x, 9.6, z), 0.56, segs=8, mi=0)
        if prev_t is not None:
            px = prev_t * 44.0
            _add_cyl(bm, (px, -9.6, prev_z_l), (x, 9.6, z), 0.28, segs=6, mi=0)
            _add_cyl(bm, (px, 9.6, prev_z_l), (x, -9.6, z), 0.28, segs=6, mi=0)
        prev_t = t
        prev_z_l = z

    for sy in (-10.8, 10.8):
        _add_box(bm, (0, sy, 64.9), (108.0, 0.55, 1.3), mi=0)
    for x in range(-48, 52, 16):
        for sy in (-10.8, 10.8):
            _add_cyl(bm, (x, sy, 64.2), (x, sy, 68.5), 0.16, segs=6, mi=0)
            _add_box(bm, (x, sy, 68.7), (0.8, 0.8, 0.55), mi=2)

    return _finalize_mesh("City_ArchBridge", bm, [mat_steel, mat_concrete, mat_arch_glow], col, smooth=False, uv_scale=0.05)


def _build_glass_skylight(mat_frame, mat_glass, col):
    bm = bmesh.new()
    _add_box(bm, (0, 0, 0), (33.4, 75.4, 0.65), mi=1)
    for sx in (-16.8, -8.4, 0.0, 8.4, 16.8):
        _add_box(bm, (sx, 0, 0.2), (0.9, 76.2, 1.5), mi=0)
    for y in range(-36, 38, 9):
        _add_box(bm, (0, y, 0.2), (34.4, 0.75, 1.45), mi=0)
    return _finalize_mesh("City_GlassSkylight", bm, [mat_frame, mat_glass], col, smooth=False, uv_scale=0.06)


def _build_atrium_podium(mat_wall, mat_frame, col):
    bm = bmesh.new()
    _add_box(bm, (0, 0, 92.0), (33.2, 74.0, 184.0), mi=0, bevel=0.3)
    for sx in (-16.8, 16.8):
        for y in (-35.0, -17.5, 0.0, 17.5, 35.0):
            _add_box(bm, (sx, y, 97.0), (1.1, 1.1, 194.0), mi=1)
    return _finalize_mesh("City_AtriumPodium", bm, [mat_wall, mat_frame], col, smooth=False, uv_scale=0.018)


def _build_dinner_terrace(mat_deck, mat_wood, mat_glass, mat_glow, mat_guest, col):
    bm = bmesh.new()
    _add_box(bm, (0, 0, 0.5), (28.0, 28.0, 3.0), mi=0, bevel=0.25)
    for sx in (-13.6, 13.6):
        _add_box(bm, (sx, 0, 2.75), (0.35, 27.6, 1.5), mi=2)
    for sy in (-13.6, 13.6):
        _add_box(bm, (0, sy, 2.75), (27.6, 0.35, 1.5), mi=2)
    for sx in (-6.2, 6.2):
        for sy in (-6.2, 6.2):
            _add_box(bm, (sx, sy, 4.4), (0.45, 0.45, 5.2), mi=1)
    for y in (-6.0, -3.0, 0.0, 3.0, 6.0):
        _add_box(bm, (0, y, 7.0), (13.4, 0.3, 0.42), mi=1)
    for x in (-4.5, -1.5, 1.5, 4.5):
        for y in (-4.0, 0.0, 4.0):
            _add_box(bm, (x, y, 6.65), (0.32, 0.32, 0.32), mi=3)
    _add_cyl(bm, (0, 0, 2.0), (0, 0, 2.9), 1.85, 1.85, segs=14, mi=3)
    for i in range(6):
        a = (i / 6) * 2.0 * math.pi
        gx, gy = math.cos(a) * 3.1, math.sin(a) * 3.1
        _add_cyl(bm, (gx, gy, 2.0), (gx, gy, 3.05), 0.32, 0.36, segs=8, mi=4)
        _add_box(bm, (gx * 1.15, gy * 1.15, 2.55), (0.55, 0.55, 0.9), mi=1)
    return _finalize_mesh("City_DinnerTerrace", bm, [mat_deck, mat_wood, mat_glass, mat_glow, mat_guest], col, smooth=False, uv_scale=0.14)


def _build_guest_head(mat_guest, col):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.27)
    for f in bm.faces:
        f.material_index = 0
    return _finalize_mesh("City_GuestHead", bm, [mat_guest], col, smooth=True, uv_scale=1.0)


def _build_streetlamp(mat_steel, mat_amber, col):
    """10 m curved cantilevered dark-steel twin LED boulevard lamp."""
    bm = bmesh.new()
    _add_cyl(bm, (0, 0, 0.0), (0, 0, 0.55), 0.28, 0.22, segs=10, mi=0)
    _add_cyl(bm, (0, 0, 0.55), (0, 0, 8.8), 0.14, 0.09, segs=8, mi=0)
    _add_cyl(bm, (0, 0, 8.8), (1.3, 0, 9.65), 0.09, 0.07, segs=8, mi=0)
    _add_cyl(bm, (1.3, 0, 9.65), (2.4, 0, 9.85), 0.07, 0.06, segs=8, mi=0)
    _add_box(bm, (2.45, 0, 9.9), (1.15, 0.52, 0.24), mi=0, bevel=0.05)
    _add_box(bm, (2.45, 0, 9.75), (0.95, 0.38, 0.08), mi=1)
    return _finalize_mesh("City_Streetlamp", bm, [mat_steel, mat_amber], col, smooth=True, uv_scale=0.5)


def _build_car(name, is_suv, mat_body, mat_glass, mat_dark, mat_head, mat_amber, col):
    """Sleek multi-part traffic vehicle facing +Y Blender (-Z Three.js), zero pure red!"""
    bm = bmesh.new()
    # Sculpted lower body chassis
    length = 4.9 if is_suv else 4.7
    cabin_h = 0.72 if is_suv else 0.58
    cabin_l = 3.1 if is_suv else 2.25
    cabin_y = -0.35 if is_suv else -0.18
    _add_box(bm, (0, 0, 0.68), (1.92, length, 0.72), mi=0, bevel=0.14)
    _add_box(bm, (0, cabin_y, 1.32 if is_suv else 1.24), (1.68, cabin_l, cabin_h), mi=1, bevel=0.16)
    # 4 wheels tucked in wheel arches
    for sx in (-0.94, 0.94):
        for wy in (-1.45, 1.45):
            _add_cyl(bm, (sx - 0.14, wy, 0.36), (sx + 0.14, wy, 0.36), 0.36, segs=12, mi=2)
    # Warm-white headlights (+Y front) & amber tail/marker lightbar (-Y rear, NO pure red!)
    for sx in (-0.64, 0.64):
        _add_box(bm, (sx, length * 0.5 + 0.01, 0.72), (0.44, 0.08, 0.16), mi=3)
    _add_box(bm, (0, -length * 0.5 - 0.01, 0.74), (1.56, 0.08, 0.14), mi=4)
    return _finalize_mesh(name, bm, [mat_body, mat_glass, mat_dark, mat_head, mat_amber], col, smooth=True, uv_scale=0.6)


def _build_waterfront_barge(mat_hull, mat_wood, mat_dark, mat_amber, col):
    """34 W x 48 L x 3.0 H m steel canal barge with timber deck, coaming rails, bollards & fenders."""
    bm = bmesh.new()
    # Waterline steel hull (Z=-1.2..1.6)
    _add_box(bm, (0, 0, 0.2), (34.0, 48.0, 2.8), mi=0, bevel=0.45)
    # Raised weathered timber landing deck surface (top at Z=1.8 m)
    _add_box(bm, (0, 0, 1.65), (32.4, 46.4, 0.35), mi=1, bevel=0.08)
    # Low perimeter steel coaming & amber bumper corner lights
    for sx in (-16.6, 16.6):
        _add_box(bm, (sx, 0, 1.92), (0.85, 47.0, 0.65), mi=0)
        for fy in (-18.0, -6.0, 6.0, 18.0):
            # Dark rubber tire fenders along sides
            _add_cyl(bm, (sx + math.copysign(0.55, sx), fy, 0.8), (sx + math.copysign(0.85, sx), fy, 0.8), 0.72, segs=10, mi=2)
    for sy in (-23.6, 23.6):
        _add_box(bm, (0, sy, 1.92), (34.0, 0.85, 0.65), mi=0)
    # Corner mooring bollards & amber guide beacons
    for sx in (-15.5, 15.5):
        for sy in (-22.0, 22.0):
            _add_cyl(bm, (sx, sy, 1.8), (sx, sy, 2.95), 0.38, 0.34, segs=10, mi=2)
            _add_box(bm, (sx, sy, 3.12), (0.65, 0.65, 0.36), mi=3)
    return _finalize_mesh("City_WaterfrontBarge", bm, [mat_hull, mat_wood, mat_dark, mat_amber], col, smooth=False, uv_scale=0.06)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("CityKit")

    f1_a, f1_n, f1_orm, f1_em = C.gen_skyscraper_facade("modern_warm", 1024, seed=431)
    mat_sup = C.make_pbr_material("CityFacadeWarm", f1_a, f1_n, f1_orm, emission_arr=f1_em, emission_strength=1.15, normal_strength=0.9)

    f2_a, f2_n, f2_orm, f2_em = C.gen_skyscraper_facade("modern_cool", 1024, seed=437)
    mat_dia = C.make_pbr_material("CityFacadeCool", f2_a, f2_n, f2_orm, emission_arr=f2_em, emission_strength=1.10, normal_strength=0.9)

    f3_a, f3_n, f3_orm, f3_em = C.gen_skyscraper_facade("artdeco", 1024, seed=443)
    mat_dec = C.make_pbr_material("CityFacadeArtDeco", f3_a, f3_n, f3_orm, emission_arr=f3_em, emission_strength=1.20, normal_strength=1.0)

    f4_a, f4_n, f4_orm, f4_em = C.gen_skyscraper_facade("cantilever", 1024, seed=449)
    mat_can = C.make_pbr_material("CityFacadeCantilever", f4_a, f4_n, f4_orm, emission_arr=f4_em, emission_strength=1.12, normal_strength=0.9)

    st_a, st_n, st_orm = C.gen_weathered_steel((0.20, 0.25, 0.32), size=256, seed=439, rust_amount=0.10)
    mat_steel = C.make_pbr_material("CitySteelDark", st_a, st_n, st_orm)
    br_a, br_n, br_orm = C.gen_weathered_steel((0.26, 0.22, 0.17), size=256, seed=441, rust_amount=0.12)
    mat_bronze = C.make_pbr_material("CityBronzeLimestone", br_a, br_n, br_orm)
    cn_a, cn_n, cn_orm = C.gen_nordic_rock(512, moss_amount=0.03, seed=445)
    mat_concrete = C.make_pbr_material("CityConcreteWet", cn_a, cn_n, cn_orm, roughness=0.48)
    wd_a, wd_n, wd_orm = C.gen_timber_planks((0.28, 0.20, 0.14), size=512, plank_count=12, vertical=True, seed=447)
    mat_wood = C.make_pbr_material("CityTerraceWood", wd_a, wd_n, wd_orm)

    mat_amber = C.make_pbr_material(
        "CityAmberEmissive",
        base_color=(1.0, 0.78, 0.36, 1.0),
        emission_color=(1.0, 0.72, 0.28, 1.0),
        emission_strength=2.2,
        roughness=0.22,
    )
    mat_warm_cove = C.make_pbr_material(
        "CityWarmCove",
        base_color=(1.0, 0.88, 0.64, 1.0),
        emission_color=(1.0, 0.82, 0.50, 1.0),
        emission_strength=1.8,
        roughness=0.35,
    )
    mat_head = C.make_pbr_material(
        "CityCarHeadlight",
        base_color=(1.0, 0.96, 0.84, 1.0),
        emission_color=(1.0, 0.94, 0.80, 1.0),
        emission_strength=3.6,
        roughness=0.12,
    )
    mat_skylight_glass = C.make_pbr_material(
        "CitySkylightGlass",
        base_color=(0.30, 0.54, 0.72, 0.72),
        roughness=0.08,
        metallic=0.6,
        alpha_blend=True,
    )
    mat_car_body = C.make_pbr_material("CityCarSlate", base_color=(0.12, 0.16, 0.22, 1.0), roughness=0.22, metallic=0.72, coat=0.8)
    mat_car_dark = C.make_pbr_material("CityCarTire", base_color=(0.06, 0.065, 0.07, 1.0), roughness=0.82)
    mat_guest = C.make_pbr_material("CityGuestSilhouette", base_color=(0.09, 0.11, 0.15, 1.0), roughness=0.68)

    t1 = _build_tower_supertall(mat_sup, mat_steel, mat_amber, mat_warm_cove, col)
    t2 = _build_tower_diagrid(mat_dia, mat_steel, mat_amber, mat_warm_cove, col)
    t3 = _build_tower_artdeco(mat_dec, mat_bronze, mat_amber, mat_warm_cove, col)
    t4 = _build_tower_cantilever(mat_can, mat_steel, mat_amber, mat_warm_cove, col)
    bridge = _build_arch_bridge(mat_steel, mat_concrete, mat_amber, col)
    skylight = _build_glass_skylight(mat_steel, mat_skylight_glass, col)
    podium = _build_atrium_podium(mat_dia, mat_steel, col)
    terrace = _build_dinner_terrace(mat_concrete, mat_wood, mat_skylight_glass, mat_amber, mat_guest, col)
    head = _build_guest_head(mat_guest, col)
    lamp = _build_streetlamp(mat_steel, mat_amber, col)
    sedan = _build_car("City_Car_Sedan", False, mat_car_body, mat_skylight_glass, mat_car_dark, mat_head, mat_amber, col)
    suv = _build_car("City_Car_SUV", True, mat_bronze, mat_skylight_glass, mat_car_dark, mat_head, mat_amber, col)
    barge = _build_waterfront_barge(mat_steel, mat_wood, mat_car_dark, mat_amber, col)

    all_objs = [t1, t2, t3, t4, bridge, skylight, podium, terrace, head, lamp, sedan, suv, barge]

    # Preview 1: 4 architectural skyscrapers side-by-side!
    t1.location = (-88, 0, 0)
    t2.location = (-30, 0, 0)
    t3.location = (30, 0, 0)
    t4.location = (88, 0, 0)
    bridge.location = (0, 260, 0)
    podium.location = (180, 0, 0)
    skylight.location = (180, 0, 196)
    terrace.location = (260, 0, 0)
    head.location = (260, 0, 4)
    lamp.location = (-16, -90, 0)
    sedan.location = (-6, -90, 0)
    suv.location = (4, -90, 0)
    barge.location = (26, -110, 0)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(0, -320, 128),
        target_pos=(0, 0, 108),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_city_towers.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.04, 0.06, 0.11),
        key_strength=0.45,
        fill_strength=0.35,
        rim_strength=0.55,
        world_strength=0.55,
        clip_end=1000.0,
    )

    # Preview 2: street props close-up (cars, streetlamp, barge)
    C.render_preview(
        cam_pos=(8, -142, 12),
        target_pos=(8, -100, 3),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_city_props.png"),
        lens=38,
        res=(960, 620),
        bg_color=(0.06, 0.09, 0.15),
        key_strength=1.2,
        fill_strength=0.7,
        rim_strength=1.0,
        world_strength=0.65,
        clip_end=400.0,
    )

    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "city_kit.blend")
    glb_path = os.path.join(C.MODEL_DIR, "city_kit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
