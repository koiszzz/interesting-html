"""Batch 3 / Route 03: Storm at Sea modular 3D asset pack (storm_kit.glb).

Exports (all centered at origin with waterline/ground pivot at Z=0 Blender -> Y=0 Three.js):
  - Storm_Lighthouse   (waterline Z=0, total height 62 m, lantern core at Z=58 m)
  - Storm_Carrier      (waterline Z=0, flight deck at Z=16.0 m, 64 W x 274 L m,
                        starboard radar island at X=+26, Y=+22 Blender -> Z=-22 Three.js)
Strict rule: ZERO pure red anywhere (amber/slate/white/navy only!).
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


def _add_cyl(bm, p0, p1, r0, r1=None, segs=12, mi=0, cap=True):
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
    if cap:
        f0 = bm.faces.new(list(reversed(ring0)))
        f1 = bm.faces.new(ring1)
        f0.material_index = mi
        f1.material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=False, uv_scale=0.14):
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


def _build_lighthouse(mats, col):
    """Coastal rocky islet + keeper cottage + banded tower + gallery + lantern (Z=58) + copper dome."""
    # mats: [0]=basalt, [1]=white_plaster, [2]=navy_band, [3]=dark_iron, [4]=glass, [5]=lantern_emissive, [6]=copper_roof
    bm = bmesh.new()

    # Sculpted dark basalt sea-rock islet (Z=0..16, higher subdiv=4)
    ret = bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    for v in ret["verts"]:
        ang = math.atan2(v.co.y, v.co.x)
        ridge = 1.0 + 0.20 * math.sin(ang * 5.0) + 0.14 * math.cos(ang * 9.0 + v.co.z * 3.0)
        v.co.x *= 26.0 * ridge
        v.co.y *= 22.0 * ridge
        if v.co.z < -0.1:
            v.co.z = 0.0
        else:
            v.co.z = max(0.0, v.co.z * 16.5 + math.sin(ang * 4.0) * 1.6)
        for f in v.link_faces:
            f.material_index = 0

    # Stone foundation plinth at Z=13..18
    _add_cyl(bm, (0, 0, 12.0), (0, 0, 18.0), 8.2, 7.6, segs=16, mi=0)

    # Natural east coastal basalt rock shelf + reinforced steel/iron rescue deck integrated into islet!
    ret_sh = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    for v in ret_sh["verts"]:
        ang = math.atan2(v.co.y, v.co.x)
        v.co.x = 26.0 + v.co.x * 16.5 * (1.0 + 0.14 * math.sin(ang * 5.0))
        v.co.y = 2.0 + v.co.y * 15.5 * (1.0 + 0.12 * math.cos(ang * 4.0))
        v.co.z = max(0.0, v.co.z * 16.6 if v.co.z < 0.85 else 15.8)
        for f in v.link_faces:
            f.material_index = 0
    _add_box(bm, (26.0, 2.0, 16.25), (22.0, 22.0, 0.55), mi=3, bevel=0.14)
    # Perimeter safety beacons & steel knee struts bracing shelf into islet
    for sx in (16.5, 35.5):
        for sy in (-7.5, 11.5):
            _add_box(bm, (sx, sy, 16.75), (0.6, 0.6, 0.45), mi=5)
            _add_cyl(bm, (sx, sy, 16.0), (sx * 0.82, sy * 0.82, 9.0), 0.32, segs=6, mi=3)

    # Keeper's coastal cottage attached on side with chimney & pitched roof
    _add_box(bm, (-8.8, 1.5, 17.5), (9.0, 7.4, 6.2), mi=1, bevel=0.18)
    _add_box(bm, (-8.8, 1.5, 21.4), (9.6, 8.0, 1.8), mi=2, bevel=0.14)
    _add_box(bm, (-11.8, 3.2, 23.4), (1.3, 1.3, 3.4), mi=0, bevel=0.06)
    _add_box(bm, (-8.8, -2.28, 18.0), (2.2, 0.2, 1.6), mi=5)

    # Tapered lighthouse tower alternating white plaster & dark navy bands (Z=18..54)
    bands = [
        (18.0, 27.0, 5.4, 4.9, 1),
        (27.0, 35.0, 4.9, 4.45, 2),
        (35.0, 44.0, 4.45, 4.0, 1),
        (44.0, 51.5, 4.0, 3.65, 2),
        (51.5, 54.0, 3.65, 3.55, 1),
    ]
    for z0, z1, r0, r1, mi in bands:
        _add_cyl(bm, (0, 0, z0), (0, 0, z1), r0, r1, segs=24, mi=mi)

    # Corbel brackets under cantilevered iron gallery deck + continuous top handrail ring
    for i in range(16):
        a = (i / 16) * 2.0 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        _add_cyl(bm, (ca * 3.5, sa * 3.5, 52.0), (ca * 4.7, sa * 4.7, 53.7), 0.16, segs=6, mi=3)
    _add_cyl(bm, (0, 0, 53.6), (0, 0, 54.5), 4.65, 4.85, segs=24, mi=3)
    for i in range(16):
        a = (i / 16) * 2.0 * math.pi
        na = ((i + 1) / 16) * 2.0 * math.pi
        px, py = math.cos(a) * 4.55, math.sin(a) * 4.55
        nx, ny = math.cos(na) * 4.55, math.sin(na) * 4.55
        _add_cyl(bm, (px, py, 54.5), (px, py, 55.85), 0.11, segs=6, mi=3)
        _add_cyl(bm, (px, py, 55.85), (nx, ny, 55.85), 0.08, segs=6, mi=3)
    # Lantern room glass drum + warm glowing Fresnel core at Z=58.0!
    _add_cyl(bm, (0, 0, 54.5), (0, 0, 60.2), 2.55, 2.55, segs=14, mi=5)
    for i in range(8):
        a = (i / 8) * 2.0 * math.pi
        px, py = math.cos(a) * 3.15, math.sin(a) * 3.15
        _add_cyl(bm, (px, py, 54.5), (px, py, 60.6), 0.16, segs=6, mi=3)
    # Lantern ring cornice & copper dome roof
    _add_cyl(bm, (0, 0, 60.2), (0, 0, 61.1), 3.45, 3.2, segs=16, mi=3)
    _add_cyl(bm, (0, 0, 61.1), (0, 0, 64.2), 3.15, 0.35, segs=16, mi=6)
    _add_cyl(bm, (0, 0, 64.2), (0, 0, 66.8), 0.16, 0.05, segs=8, mi=3)

    return _finalize_mesh("Storm_Lighthouse", bm, mats, col, smooth=True, uv_scale=0.08)


def _add_parked_jet(bm, cx, cy, cz, yaw, mi_hull=0, mi_dark=3):
    """Compact naval jet silhouette parked along far carrier deck edge."""
    rot = Matrix.Rotation(yaw, 4, "Z")
    xf = Matrix.Translation((cx, cy, cz)) @ rot

    def _pbox(loc, sz, mi):
        ret = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=sz, verts=ret["verts"])
        bmesh.ops.transform(bm, matrix=xf @ Matrix.Translation(loc), verts=ret["verts"])
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = mi

    _pbox((0, 0, 1.35), (2.0, 11.5, 1.35), mi_hull)       # fuselage
    _pbox((0, 6.2, 1.2), (1.1, 2.8, 0.9), mi_hull)         # nose cone
    _pbox((0, 2.4, 2.05), (1.1, 2.8, 0.72), mi_dark)       # canopy
    _pbox((0, -0.8, 1.4), (9.4, 3.2, 0.28), mi_hull)       # swept wings
    for sx in (-1.3, 1.3):
        _pbox((sx, -4.4, 2.6), (0.24, 2.4, 2.2), mi_hull)  # twin tail fins


def _build_carrier(mats, col):
    """Aircraft carrier matching storm.js colliders: deck at Z=16m (64W x 274L), island at (+26, +22)."""
    # mats: [0]=hull_slate, [1]=flight_deck, [2]=dark_steel, [3]=window_dark, [4]=amber_lights
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    # Flared naval hull (waterline Z=0..15.2, narrower lower hull flaring outward to sponsons)
    _add_box(bm, (0, 0, 7.2), (48.0, 250.0, 14.4), mi=0, bevel=1.0)
    # Properly bounded trapezoidal bow prow strictly inside Z in [0.0, 15.2] (NEVER pokes above Z=16.6 deck!)
    bow_pts_bot = [(-22.0, 124.0, 0.0), (22.0, 124.0, 0.0), (6.0, 144.0, 0.0), (-6.0, 144.0, 0.0)]
    bow_pts_top = [(-24.0, 124.0, 15.2), (24.0, 124.0, 15.2), (10.0, 146.0, 15.2), (-10.0, 146.0, 15.2)]
    b_verts = [bm.verts.new(p) for p in bow_pts_bot]
    t_verts = [bm.verts.new(p) for p in bow_pts_top]
    for i in range(4):
        j = (i + 1) % 4
        f = bm.faces.new((b_verts[i], b_verts[j], t_verts[j], t_verts[i]))
        f.material_index = 0
    f_b = bm.faces.new(list(reversed(b_verts)))
    f_t = bm.faces.new(t_verts)
    f_b.material_index = 0
    f_t.material_index = 0

    # Main flight deck slab (64 W x 274 L, top surface exact Z = 16.6 m)
    deck_ret = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(64.0, 274.0, 1.2), verts=deck_ret["verts"])
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0, 16.0)), verts=deck_ret["verts"])
    for f in {f for v in deck_ret["verts"] for f in v.link_faces}:
        if f.normal.z > 0.7:
            f.material_index = 1
            for loop in f.loops:
                u = (loop.vert.co.x / 64.0) + 0.5
                v_uv = (loop.vert.co.y / 274.0) + 0.5
                loop[uv_layer].uv = (u, v_uv)
        else:
            f.material_index = 0

    # Deck-edge catwalks, safety rescue nets & amber perimeter lighting pods
    for sx in (-32.8, 32.8):
        _add_box(bm, (sx, 0, 15.2), (1.8, 250.0, 0.7), mi=2)
        for ly in range(-110, 115, 28):
            _add_box(bm, (sx, ly, 16.75), (0.8, 1.4, 0.35), mi=4)
        # Slanted perimeter deck-edge fall arrest net frames + lifeboat capsule pods
        for ny in range(-96, 97, 48):
            _add_cyl(bm, (sx, ny, 15.2), (sx + math.copysign(3.2, sx), ny, 14.3), 0.14, segs=6, mi=2)
            _add_cyl(bm, (sx + math.copysign(1.4, sx), ny + 12.0, 14.6), (sx + math.copysign(1.4, sx), ny + 14.5, 14.6), 0.72, segs=10, mi=0)

    # Arrestor cables across aft landing zone (Y: -88..-52)
    for ay in (-88.0, -76.0, -64.0, -52.0):
        _add_box(bm, (0, ay, 16.68), (38.0, 0.35, 0.16), mi=2)

    # Starboard Radar Island Superstructure at EXACT storm.js collider spot: X=+26, Y=+22 Blender (= Z=-22 Three.js)
    ix, iy = 26.0, 22.0
    _add_box(bm, (ix, iy, 23.0), (10.8, 33.5, 13.0), mi=0, bevel=0.45)       # lower island block
    _add_box(bm, (ix, iy + 2.0, 32.2), (9.2, 21.0, 6.2), mi=0, bevel=0.35)  # upper bridge tier
    _add_box(bm, (ix, iy + 4.5, 36.8), (7.4, 12.5, 3.6), mi=0, bevel=0.25)   # pri-fly tower
    # Bridge dark glass wrap windows + external wing catwalks + white spherical satcom radomes
    _add_box(bm, (ix - 0.1, iy + 4.5, 37.3), (7.7, 11.2, 1.35), mi=3)
    _add_box(bm, (ix - 0.1, iy + 2.0, 33.0), (9.5, 17.5, 1.25), mi=3)
    _add_box(bm, (ix - 5.2, iy + 2.0, 31.2), (2.2, 16.0, 0.45), mi=2)
    for ry in (iy - 10.5, iy + 11.0):
        rd = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.55)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((ix, ry, 30.8)), verts=rd["verts"])
        for f in {f for v in rd["verts"] for f in v.link_faces}:
            f.material_index = 2
    # Tripod lattice radar mast & angled dish bars
    _add_cyl(bm, (ix, iy - 4.0, 35.2), (ix, iy - 4.0, 52.0), 1.3, 0.42, segs=10, mi=2)
    for lx in (-2.2, 2.2):
        _add_cyl(bm, (ix + lx, iy - 6.8, 35.2), (ix, iy - 4.0, 48.0), 0.32, segs=6, mi=2)
    _add_box(bm, (ix, iy - 4.0, 44.5), (9.5, 1.1, 1.4), mi=2)
    _add_box(bm, (ix, iy - 4.0, 49.0), (6.2, 0.9, 1.1), mi=2)
    _add_box(bm, (ix, iy - 4.0, 52.4), (0.9, 0.9, 0.9), mi=4)

    # Raised jet blast deflectors behind forward catapult slots + deck-edge aircraft elevators
    for jx in (-5.0, 5.0):
        _add_box(bm, (jx, 42.0, 17.05), (5.2, 3.6, 0.9), mi=2)
    for ey in (-48.0, 46.0):
        _add_box(bm, (34.2, ey, 15.8), (6.2, 18.0, 0.8), mi=2)

    # 4 parked naval jets well outside the central landing corridor (|X| >= 22)
    _add_parked_jet(bm, -23.5, 62.0, 16.6, -0.35, mi_hull=0, mi_dark=3)
    _add_parked_jet(bm, -23.5, 36.0, 16.6, -0.35, mi_hull=0, mi_dark=3)
    _add_parked_jet(bm, -23.5, -92.0, 16.6, 0.25, mi_hull=0, mi_dark=3)
    _add_parked_jet(bm, 23.0, -76.0, 16.6, -0.25, mi_hull=0, mi_dark=3)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Storm_Carrier")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Storm_Carrier", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, False)
    for m in mats:
        obj.data.materials.append(m)
    return obj


def _build_escort_ship(mats, col):
    """~95 m naval escort destroyer flanking the carrier (waterline Z=0, amber beacons, ZERO pure red!)."""
    # mats: [0]=hull_slate, [1]=dark_steel, [2]=window_dark, [3]=amber_lights
    bm = bmesh.new()
    # Main tapered steel hull (Z=0..6.8)
    _add_box(bm, (0, -4.0, 3.4), (12.6, 68.0, 6.8), mi=0, bevel=0.6)
    bp_bot = [(-5.8, 30.0, 0.0), (5.8, 30.0, 0.0), (1.0, 49.0, 0.0), (-1.0, 49.0, 0.0)]
    bp_top = [(-6.3, 30.0, 6.8), (6.3, 30.0, 6.8), (1.8, 52.0, 7.6), (-1.8, 52.0, 7.6)]
    bv = [bm.verts.new(p) for p in bp_bot]
    tv = [bm.verts.new(p) for p in bp_top]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((bv[i], bv[j], tv[j], tv[i])).material_index = 0
    bm.faces.new(list(reversed(bv))).material_index = 0
    bm.faces.new(tv).material_index = 0

    # Stepped superstructure bridge, hangar & exhaust stack
    _add_box(bm, (0, 6.0, 9.8), (9.8, 22.0, 6.2), mi=0, bevel=0.3)
    _add_box(bm, (0, 10.5, 14.6), (8.2, 11.5, 3.8), mi=0, bevel=0.25)
    _add_box(bm, (0, 16.4, 14.9), (7.4, 0.4, 1.3), mi=2)
    _add_box(bm, (0, -14.0, 9.0), (9.4, 16.0, 4.6), mi=0, bevel=0.3)
    _add_box(bm, (0, -4.0, 14.8), (4.6, 5.2, 4.4), mi=1, bevel=0.2)
    # Bow turret silhouette
    _add_cyl(bm, (0, 26.5, 6.8), (0, 26.5, 8.8), 2.4, 2.0, segs=8, mi=1)
    _add_cyl(bm, (0, 27.5, 8.1), (0, 34.0, 8.5), 0.24, 0.16, segs=6, mi=1)
    # Radar masts, twin radomes, amber nav beacons & clearly painted aft helipad (Y: -38..-16, Z: 7.6m)
    for rx in (-2.4, 2.4):
        rd = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.05)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((rx, 3.5, 16.8)), verts=rd["verts"])
        for f in {f for v in rd["verts"] for f in v.link_faces}:
            f.material_index = 1
    _add_box(bm, (0, -27.5, 7.22), (11.6, 21.0, 0.85), mi=1, bevel=0.1)
    # Painted amber perimeter edge markings for Temp LZ helipad
    for hx in (-5.2, 5.2):
        _add_box(bm, (hx, -27.5, 7.68), (0.35, 19.6, 0.08), mi=3)
    for hy in (-37.0, -18.0):
        _add_box(bm, (0, hy, 7.68), (10.4, 0.35, 0.08), mi=3)
    _add_cyl(bm, (0, 8.5, 16.5), (0, 8.5, 29.0), 0.85, 0.28, segs=10, mi=1)
    _add_box(bm, (0, 8.5, 24.5), (6.4, 0.65, 0.9), mi=1)
    _add_box(bm, (0, 8.5, 29.4), (0.8, 0.8, 0.8), mi=3)
    _add_box(bm, (-5.8, -28.0, 7.2), (0.65, 0.65, 0.65), mi=3)
    _add_box(bm, (5.8, -28.0, 7.2), (0.65, 0.65, 0.65), mi=3)
    return _finalize_mesh("Storm_EscortShip", bm, mats, col, smooth=False, uv_scale=0.06)


def _build_skerry_rocks(mat_basalt, col):
    """Jagged wave-battered coastal basalt sea-stack cluster (replaces procedural Three.js rocks)."""
    bm = bmesh.new()
    specs = [(0, 0, 9.5, 7.5, 6.2, 1.0), (8.5, 3.8, 5.2, 4.4, 3.8, 2.3), (-7.2, -2.6, 6.0, 5.0, 4.5, 4.1)]
    for cx, cy, sx, sy, sz, seed in specs:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in ret["verts"]:
            ang = math.atan2(v.co.y, v.co.x)
            n = 1.0 + 0.24 * math.sin(ang * 4.0 + seed) + 0.16 * math.cos(v.co.z * 5.0 + seed)
            v.co.x = cx + v.co.x * sx * n
            v.co.y = cy + v.co.y * sy * n
            v.co.z = max(0.0, v.co.z * sz * n + sz * 0.28)
            for f in v.link_faces:
                f.material_index = 0
    return _finalize_mesh("Storm_SkerryRocks", bm, [mat_basalt], col, smooth=False, uv_scale=0.10)


def _build_horizon_island(mat_basalt, col):
    """Monumental distant stormy sea-stack island silhouette (180 W x 95 H x 120 D m)."""
    bm = bmesh.new()
    peaks = [(0, 0, 62, 48, 95, 0.8), (-48, 18, 42, 34, 58, 2.1), (52, -16, 46, 36, 68, 3.7)]
    for cx, cy, rx, ry, h, seed in peaks:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in ret["verts"]:
            ang = math.atan2(v.co.y, v.co.x)
            ridge = 1.0 + 0.22 * math.sin(ang * 5.0 + seed) + 0.14 * math.cos(v.co.z * 4.0)
            v.co.x = cx + v.co.x * rx * ridge
            v.co.y = cy + v.co.y * ry * ridge
            v.co.z = max(0.0, v.co.z * h * ridge)
            for f in v.link_faces:
                f.material_index = 0
    return _finalize_mesh("Storm_HorizonIsland", bm, [mat_basalt], col, smooth=False, uv_scale=0.025)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("StormKit")

    bas_a, bas_n, bas_orm = C.gen_nordic_rock(512, moss_amount=0.04, seed=420)
    mat_basalt = C.make_pbr_material("StormBasaltRock", bas_a, bas_n, bas_orm)

    lh_w_a, lh_w_n, lh_w_orm = C.gen_weathered_steel((0.84, 0.83, 0.79), size=256, seed=422, rust_amount=0.08)
    mat_lh_white = C.make_pbr_material("StormLighthouseWhite", lh_w_a, lh_w_n, lh_w_orm, roughness=0.72)
    mat_lh_navy = C.make_pbr_material("StormLighthouseNavy", base_color=(0.14, 0.24, 0.34, 1.0), roughness=0.68)
    mat_iron = C.make_pbr_material("StormDarkIron", base_color=(0.10, 0.12, 0.14, 1.0), roughness=0.58, metallic=0.65)
    mat_copper = C.make_pbr_material("StormCopperDome", base_color=(0.20, 0.36, 0.33, 1.0), roughness=0.45, metallic=0.55)
    mat_lantern = C.make_pbr_material(
        "StormLanternEmissive",
        base_color=(1.0, 0.94, 0.70, 1.0),
        emission_color=(1.0, 0.90, 0.58, 1.0),
        emission_strength=5.0,
        roughness=0.12,
    )

    hull_a, hull_n, hull_orm = C.gen_weathered_steel((0.23, 0.28, 0.34), size=512, seed=425, rust_amount=0.22)
    mat_hull = C.make_pbr_material("CarrierHullSlate", hull_a, hull_n, hull_orm)

    dk_a, dk_n, dk_orm = C.gen_carrier_deck(1024, seed=441)
    mat_deck = C.make_pbr_material("CarrierFlightDeck", dk_a, dk_n, dk_orm, normal_strength=1.0)
    mat_win = C.make_pbr_material("CarrierBridgeGlass", base_color=(0.06, 0.11, 0.16, 1.0), roughness=0.12, metallic=0.5)
    mat_amber = C.make_pbr_material(
        "CarrierBeaconAmberEmissive",
        base_color=(1.0, 0.74, 0.24, 1.0),
        emission_color=(1.0, 0.68, 0.18, 1.0),
        emission_strength=3.6,
        roughness=0.2,
    )

    lh = _build_lighthouse([mat_basalt, mat_lh_white, mat_lh_navy, mat_iron, mat_win, mat_lantern, mat_copper], col)
    carrier = _build_carrier([mat_hull, mat_deck, mat_iron, mat_win, mat_amber], col)
    escort = _build_escort_ship([mat_hull, mat_iron, mat_win, mat_amber], col)
    skerry = _build_skerry_rocks(mat_basalt, col)
    island = _build_horizon_island(mat_basalt, col)

    lh.location = (-88, 0, 0)
    carrier.location = (0, 0, 0)
    escort.location = (76, 20, 0)
    skerry.location = (-135, -30, 0)
    island.location = (-180, 120, 0)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(10, 210, 52),
        target_pos=(-10, 70, 18),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_storm_upgrade.png"),
        lens=30,
        res=(1024, 680),
        bg_color=(0.14, 0.21, 0.28),
        key_strength=0.5,
        fill_strength=0.38,
        rim_strength=0.55,
        world_strength=0.68,
        clip_end=950.0,
    )

    all_objs = [lh, carrier, escort, skerry, island]
    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "storm_kit.blend")
    glb_path = os.path.join(C.MODEL_DIR, "storm_kit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
