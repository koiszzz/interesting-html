"""Batch 3 / Route 02: Canyon at Noon modular 3D asset pack (canyon_kit.glb).

Exports (all centered at origin with rail/ground pivot at Z=0 Blender -> Y=0 Three.js, forward +Y -> -Z):
  - Canyon_Locomotive       (~4.8 W x 5.4 H x 22 L m)
  - Canyon_TrainCar_Ochre   (~4.8 W x 5.2 H x 22 L m)
  - Canyon_TrainCar_Teal    (~4.8 W x 5.2 H x 22 L m)
  - Canyon_TrussBridge      (~14.4 W x 24 H x 44 L m single modular Warren steel portal span)
  - Canyon_TunnelPortal     (~92 W x 68 H x 24 D m sandstone arched tunnel mouth)
  - Canyon_SandstoneSpire   (~32 W x 180 H x 68 D m sculpted stratified canyon fin)
Strict rule: ZERO pure red anywhere (muted ochre/terracotta/teal only!).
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
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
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
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-4:
        return
    d.normalize()
    ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()
    ring0, ring1 = [], []
    for i in range(segs):
        a = (i / segs) * 2.0 * math.pi
        dir_v = u * math.cos(a) + v * math.sin(a)
        ring0.append(bm.verts.new(v0 + dir_v * r0))
        ring1.append(bm.verts.new(v1 + dir_v * r1))
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i]))
        f.material_index = mi
    f0 = bm.faces.new(list(reversed(ring0)))
    f1 = bm.faces.new(ring1)
    f0.material_index = mi
    f1.material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=False, uv_scale=0.25):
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


def _add_bogies(bm, mi_dark=2):
    """Add front and rear twin-axle rail bogie trucks seated cleanly at Z=0."""
    for by in (-6.8, 6.8):
        _add_box(bm, (0, by, 0.72), (3.6, 3.8, 0.45), mi=mi_dark)
        for ay in (by - 1.2, by + 1.2):
            _add_cyl(bm, (-1.85, ay, 0.52), (1.85, ay, 0.52), 0.16, segs=8, mi=mi_dark)
            for sx in (-1.42, 1.42):
                _add_cyl(bm, (sx - 0.14, ay, 0.52), (sx + 0.14, ay, 0.52), 0.52, segs=12, mi=mi_dark)
    # Couplers
    for sy in (-11.1, 11.1):
        _add_box(bm, (0, sy, 1.05), (0.55, 0.8, 0.36), mi=mi_dark)


def _build_locomotive(mats, col):
    """High-detail lead diesel-electric freight locomotive facing +Y Blender (-Z Three.js)."""
    bm = bmesh.new()
    _add_bogies(bm, mi_dark=2)
    # Main underframe chassis & side step wells
    _add_box(bm, (0, 0, 1.32), (4.6, 21.8, 0.65), mi=2, bevel=0.07)
    for sx in (-2.28, 2.28):
        for sy in (-10.2, 10.2):
            _add_box(bm, (sx, sy, 0.92), (0.36, 1.1, 0.52), mi=2)
    # Long rear engine hood with chamfered roof brow & louver fins
    _add_box(bm, (0, -2.8, 3.25), (3.35, 13.6, 3.25), mi=0, bevel=0.16)
    _add_box(bm, (0, -2.8, 2.22), (3.44, 13.7, 0.48), mi=1)
    for sx in (-1.70, 1.70):
        for ly in range(-8, 1, 2):
            _add_box(bm, (sx, ly, 3.72), (0.12, 1.25, 0.95), mi=2, bevel=0.02)
    # Elevated forward cab with sun-visor brow & horn cluster
    _add_box(bm, (0, 5.4, 3.68), (4.4, 4.4, 3.55), mi=0, bevel=0.16)
    _add_box(bm, (0, 7.65, 5.22), (4.25, 0.65, 0.22), mi=0, bevel=0.04)
    _add_box(bm, (0, 5.4, 2.22), (4.48, 4.48, 0.48), mi=1)
    # Sloped low front nose & heavy ribbed cowcatcher plow
    _add_box(bm, (0, 8.9, 2.62), (3.45, 3.1, 2.0), mi=1, bevel=0.16)
    _add_box(bm, (0, 10.6, 0.95), (4.0, 0.85, 1.05), mi=2, bevel=0.08)
    for px in (-1.2, -0.4, 0.4, 1.2):
        _add_box(bm, (px, 11.02, 0.85), (0.16, 0.16, 0.82), mi=2)
    # Recessed cab windows
    for sx in (-1.05, 1.05):
        _add_box(bm, (sx, 7.62, 4.25), (1.42, 0.18, 0.95), mi=3)
    for sx in (-2.22, 2.22):
        _add_box(bm, (sx, 5.4, 4.25), (0.16, 2.4, 0.95), mi=3)
    # Roof AC / radiator fan blisters, twin exhaust stacks & cylindrical air reservoirs
    _add_box(bm, (0, -6.4, 5.05), (2.7, 4.8, 0.55), mi=2, bevel=0.08)
    for fy in (-7.6, -5.2):
        _add_cyl(bm, (0, fy, 5.28), (0, fy, 5.52), 0.72, 0.72, segs=12, mi=2)
    _add_box(bm, (0, -1.6, 5.02), (1.9, 2.2, 0.42), mi=2, bevel=0.06)
    for ey in (-3.2, -0.4):
        _add_cyl(bm, (0, ey, 4.8), (0, ey, 5.52), 0.28, 0.24, segs=10, mi=2)
    for sx in (-1.35, 1.35):
        _add_cyl(bm, (sx, -3.5, 0.88), (sx, 1.5, 0.88), 0.28, 0.28, segs=10, mi=2)
    # Side walkways, ladders & stanchion handrails
    for sx in (-2.15, 2.15):
        for py in range(-9, 10, 3):
            _add_cyl(bm, (sx, py, 1.62), (sx, py, 2.75), 0.048, segs=6, mi=1)
        _add_cyl(bm, (sx, -9.2, 2.75), (sx, 3.0, 2.75), 0.048, segs=6, mi=1)
    # Glowing dual warm headlights
    _add_box(bm, (0, 10.48, 2.95), (0.95, 0.2, 0.42), mi=4)
    _add_box(bm, (0, 7.62, 5.05), (0.72, 0.2, 0.34), mi=4)
    # Fuel tank slung between bogies
    _add_box(bm, (0, 0.0, 0.72), (3.4, 6.2, 0.72), mi=2, bevel=0.14)

    return _finalize_mesh("Canyon_Locomotive", bm, mats, col, smooth=False, uv_scale=0.18)


def _build_boxcar(name, mat_body, mat_dark, mat_trim, col):
    """Corrugated freight boxcar (~4.8 W x 5.2 H x 22 L m) with flat roof catwalk for pack landing."""
    bm = bmesh.new()
    _add_bogies(bm, mi_dark=1)
    # Underframe
    _add_box(bm, (0, 0, 1.32), (4.65, 21.8, 0.56), mi=1)
    # Main corrugated cargo body (top sits at Z=5.12 -> walkable roof!)
    _add_box(bm, (0, 0, 3.30), (4.72, 21.4, 3.55), mi=0, bevel=0.10)
    # Sliding side doors & frames
    for sx in (-2.38, 2.38):
        _add_box(bm, (sx, 0, 3.22), (0.14, 3.8, 3.15), mi=2, bevel=0.04)
        # Side vertical reinforcement ribs
        for ry in (-8.4, -5.6, -2.8, 2.8, 5.6, 8.4):
            _add_box(bm, (sx, ry, 3.30), (0.12, 0.22, 3.45), mi=0)
    # End access ladders & roof grab irons
    for sy in (-10.82, 10.82):
        for sx in (-1.95, -1.45):
            _add_cyl(bm, (sx, sy, 1.4), (sx, sy, 5.15), 0.04, segs=6, mi=1)
        for rz in (1.9, 2.55, 3.2, 3.85, 4.5):
            _add_cyl(bm, (-1.95, sy, rz), (-1.45, sy, rz), 0.035, segs=6, mi=1)
    # Flat center roof catwalk + raised roof hatches (max Z = 5.25)
    _add_box(bm, (0, 0, 5.14), (1.35, 21.6, 0.14), mi=1)
    for hy in (-6.5, 6.5):
        _add_box(bm, (0, hy, 5.18), (1.8, 2.2, 0.16), mi=2, bevel=0.04)
    return _finalize_mesh(name, bm, [mat_body, mat_dark, mat_trim], col, smooth=False, uv_scale=0.16)


def _build_truss_bridge(mat_steel, mat_dark, col):
    """Single 44m riveted Warren steel truss railway portal span (rail base Z=0)."""
    bm = bmesh.new()
    half_w = 6.9
    height = 24.0
    length = 44.0
    n_bays = 4
    bay = length / n_bays
    y_start = -length * 0.5

    # Trackside heavy base chords
    for sx in (-half_w, half_w):
        _add_box(bm, (sx, 0, 0.65), (1.15, length + 0.4, 1.3), mi=0, bevel=0.06)
        _add_box(bm, (sx, 0, height), (1.15, length + 0.4, 1.15), mi=0, bevel=0.06)
        for i in range(n_bays + 1):
            y = y_start + i * bay
            # Vertical steel column
            _add_box(bm, (sx, y, height * 0.5), (0.98, 0.98, height), mi=0, bevel=0.05)
            if i < n_bays:
                y2 = y + bay
                # Diagonal X/Warren bracing
                if i % 2 == 0:
                    _add_cyl(bm, (sx, y, 1.1), (sx, y2, height - 0.5), 0.34, segs=6, mi=1)
                else:
                    _add_cyl(bm, (sx, y, height - 0.5), (sx, y2, 1.1), 0.34, segs=6, mi=1)

    # Overhead transverse portal girders & cross bracing
    for i in range(n_bays + 1):
        y = y_start + i * bay
        _add_box(bm, (0, y, height), (half_w * 2 + 1.2, 1.1, 1.15), mi=0, bevel=0.06)
        # Knee braces at corners
        for sx in (-1, 1):
            _add_cyl(bm, (sx * half_w, y, height - 4.8), (sx * (half_w - 3.6), y, height), 0.28, segs=6, mi=1)
        if i < n_bays:
            y2 = y + bay
            _add_cyl(bm, (-half_w, y, height), (half_w, y2, height), 0.22, segs=6, mi=1)
            _add_cyl(bm, (half_w, y, height), (-half_w, y2, height), 0.22, segs=6, mi=1)

    return _finalize_mesh("Canyon_TrussBridge", bm, [mat_steel, mat_dark], col, smooth=False, uv_scale=0.12)


def _build_tunnel_portal(mat_rock, mat_masonry, mat_dark, col):
    """Sculpted canyon-spanning sandstone mountain headwall (~260 W x 240 H x 44 D m) with rugged mesa crags."""
    bm = bmesh.new()
    # Sculpted flanking & overhead mesa blocks subdivided for real stratified rock silhouettes!
    rock_blocks = [
        ((-74.0, 0.0, 118.0), (132.0, 44.0, 236.0)),
        ((74.0, 0.0, 118.0), (132.0, 44.0, 236.0)),
        ((0.0, 0.0, 138.0), (34.0, 44.0, 198.0)),
        ((0.0, 0.0, 12.0), (260.0, 44.0, 24.0)),
    ]
    for ctr, sz in rock_blocks:
        _add_box(bm, ctr, sz, mi=0, bevel=3.2)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=4, use_grid_fill=True)

    # Displace vertices into dramatic stepped Navajo sandstone strata & natural crest shoulders
    for v in bm.verts:
        if v.co.z < 25.0 and abs(v.co.x) < 12.0:
            continue
        if abs(v.co.x) < 12.5 and v.co.z < 43.0:
            continue
        strata = math.sin(v.co.z * 0.14) * 3.8 + math.sin(v.co.z * 0.34) * 1.6
        alcove = math.sin(v.co.x * 0.075 + v.co.z * 0.04) * 6.5 + math.cos(v.co.x * 0.17) * 3.2
        v.co.y += (strata + alcove) * (0.9 if v.co.y < 0 else -0.7)
        if v.co.z > 195.0:
            # Irregular stepped canyon ridge crest (zero flat cube top!)
            v.co.z += math.sin(v.co.x * 0.045) * 20.0 + math.cos(v.co.x * 0.12) * 8.5 - abs(v.co.x) * 0.08
        if abs(v.co.x) > 100.0:
            v.co.x += math.copysign(strata * 0.9, v.co.x)

    # Dressed stone masonry portal arch ring facing -Y Blender (+Z Three.js)
    n_arch = 14
    for i in range(n_arch + 1):
        ang = (i / n_arch) * math.pi
        ax = math.cos(ang) * 9.0
        az = 30.0 + math.sin(ang) * 9.0
        ret = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(2.6, 4.2, 3.0), verts=ret["verts"])
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(ang - math.pi * 0.5, 3, "Y"), verts=ret["verts"])
        bmesh.ops.transform(bm, matrix=Matrix.Translation((ax, -22.5, az)), verts=ret["verts"])
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 1
    for sx in (-9.0, 9.0):
        _add_box(bm, (sx, -22.5, 26.8), (2.6, 4.2, 7.6), mi=1, bevel=0.15)
    # Recessed black interior tunnel void
    _add_box(bm, (0.0, 2.0, 30.5), (16.4, 42.0, 16.0), mi=2)

    return _finalize_mesh("Canyon_TunnelPortal", bm, [mat_rock, mat_masonry, mat_dark], col, smooth=False, uv_scale=0.012)


def _build_mesa_butte(mat_rock, col):
    """Grounded natural stepped Navajo sandstone mesa butte (46 W x 210 H x 66 L m, flat tabletop at Z=210)."""
    bm = bmesh.new()
    # Stepped tapering mesa tiers rising from broad talus apron (Z=0) up to natural tabletop (Z=210)
    tiers = [
        (0.0, 56.0, 68.0, 88.0, 48.0, 68.0),
        (56.0, 128.0, 52.0, 72.0, 42.0, 62.0),
        (128.0, 210.0, 44.0, 64.0, 36.0, 56.0),
    ]
    n_seg = 24
    for z0, z1, rx0, ry0, rx1, ry1 in tiers:
        ring0, ring1 = [], []
        for i in range(n_seg):
            a = (i / n_seg) * 2.0 * math.pi
            crag = 1.0 + 0.10 * math.sin(a * 5.0 + z0 * 0.05) + 0.06 * math.cos(a * 9.0)
            ring0.append(bm.verts.new((math.cos(a) * rx0 * 0.5 * crag, math.sin(a) * ry0 * 0.5 * crag, z0)))
            ring1.append(bm.verts.new((math.cos(a) * rx1 * 0.5 * crag, math.sin(a) * ry1 * 0.5 * crag, z1)))
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((ring0[i], ring0[j], ring1[j], ring1[i])).material_index = 0
        bm.faces.new(ring1).material_index = 0
    # Flat level sandstone landing summit rim (32 x 50 m cleanly flat at Z=210.0)
    _add_box(bm, (0, 0, 208.5), (34.0, 52.0, 3.0), mi=0, bevel=0.8)
    for v in bm.verts:
        if v.co.z > 209.8:
            v.co.z = 210.0
    return _finalize_mesh("Canyon_MesaButte", bm, [mat_rock], col, smooth=False, uv_scale=0.014)


def _build_track_embankment(mat_ballast, mat_timber, mat_steel, col):
    """Modular 80 m sloped crushed-stone rail embankment with 3D timber sleepers & twin steel rails (top Z=24)."""
    bm = bmesh.new()
    # Trapezoidal ballast bed from Z=0 (18 W) to Z=23.6 (9.2 W)
    pts0 = [(-9.0, -40.0, 0.0), (9.0, -40.0, 0.0), (9.0, 40.0, 0.0), (-9.0, 40.0, 0.0)]
    pts1 = [(-4.6, -40.0, 23.6), (4.6, -40.0, 23.6), (4.6, 40.0, 23.6), (-4.6, 40.0, 23.6)]
    v0 = [bm.verts.new(p) for p in pts0]
    v1 = [bm.verts.new(p) for p in pts1]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((v0[i], v0[j], v1[j], v1[i])).material_index = 0
    bm.faces.new(v1).material_index = 0
    bm.faces.new(list(reversed(v0))).material_index = 0
    # 3D timber sleepers spaced every 1.6 m along 80 m length
    for i in range(-24, 25):
        _add_box(bm, (0, i * 1.6, 23.72), (5.8, 0.42, 0.24), mi=1)
    # Twin steel rails seated cleanly at Z=24.0
    for sx in (-1.42, 1.42):
        _add_box(bm, (sx, 0.0, 23.92), (0.22, 80.0, 0.26), mi=2)
    return _finalize_mesh("Canyon_TrackEmbankment", bm, [mat_ballast, mat_timber, mat_steel], col, smooth=False, uv_scale=0.08)


def _build_distant_mesa(mat_rock, col):
    """Monumental sculpted desert mesa butte (150 W x 240 H x 120 D m) for far-horizon vista."""
    bm = bmesh.new()
    n_seg = 20
    levels = [(0, 75, 62), (90, 62, 50), (190, 48, 38), (240, 42, 32)]
    rings = []
    for z, rx, ry in levels:
        r = []
        for i in range(n_seg):
            a = (i / n_seg) * 2.0 * math.pi
            wob = 1.0 + 0.14 * math.sin(a * 4.0 + z * 0.02) + 0.09 * math.cos(a * 7.0)
            r.append(bm.verts.new((math.cos(a) * rx * wob, math.sin(a) * ry * wob, z)))
        rings.append(r)
    for k in range(len(rings) - 1):
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i])).material_index = 0
    bm.faces.new(rings[-1]).material_index = 0
    return _finalize_mesh("Canyon_DistantMesa", bm, [mat_rock], col, smooth=False, uv_scale=0.008)


def _build_sandstone_spire(mat_rock, col):
    """High-detail sculpted stratified sandstone cliff fin (~32 W x 180 H x 68 D m, base Z=0)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(30.0, 66.0, 180.0), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0, 90.0)), verts=bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=13, use_grid_fill=True)

    for v in bm.verts:
        z_norm = max(0.0, min(1.0, v.co.z / 180.0))
        # Stepped Navajo sedimentary ledges + vertical wind-carved alcoves
        step = math.sin(v.co.z * 0.14) * 2.6 + math.sin(v.co.z * 0.36) * 1.4 + math.cos(v.co.z * 0.62) * 0.55
        alcove = math.sin(v.co.y * 0.11 + v.co.z * 0.03) * 3.8 + math.cos(v.co.y * 0.23 - v.co.z * 0.08) * 1.8
        taper = 1.0 - 0.34 * (z_norm ** 1.65)
        v.co.x = v.co.x * taper + math.copysign(step * 0.72, v.co.x) + alcove * 0.65
        v.co.y = v.co.y * (1.0 - 0.22 * (z_norm ** 1.5)) + step * 0.50
        if v.co.z > 170.0:
            v.co.z += math.sin(v.co.y * 0.12) * 7.5 + math.cos(v.co.x * 0.2) * 3.0
        elif v.co.z < 1.0:
            v.co.z = 0.0

    for f in bm.faces:
        f.material_index = 0
    return _finalize_mesh("Canyon_SandstoneSpire", bm, [mat_rock], col, smooth=False, uv_scale=0.016)


def _build_boulder_cluster(mat_rock, mat_scrub, col):
    """High-detail stratified sandstone desert boulder & scrub cluster (ground Z=0)."""
    bm = bmesh.new()
    specs = [(0.0, 0.0, 2.2, 2.6, 1.55, 1.8), (2.4, 1.2, 1.2, 1.6, 1.05, 1.2), (-2.1, -0.9, 1.0, 1.4, 0.85, 1.1)]
    for cx, cy, sx, sy, sz, seed in specs:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in ret["verts"]:
            n = 1.0 + 0.18 * math.sin(v.co.x * 3.5 + seed) + 0.12 * math.cos(v.co.z * 5.2)
            v.co.x = cx + v.co.x * sx * n
            v.co.y = cy + v.co.y * sy * n
            v.co.z = max(0.0, v.co.z * sz * n + sz * 0.52)
            for f in v.link_faces:
                f.material_index = 0
    # Desert scrub bush tucked beside boulders
    ret_s = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in ret_s["verts"]:
        n = 1.0 + 0.28 * math.sin(v.co.x * 5.0) * math.cos(v.co.y * 5.0)
        v.co.x = -1.6 + v.co.x * 1.1 * n
        v.co.y = 1.9 + v.co.y * 1.0 * n
        v.co.z = max(0.0, v.co.z * 0.72 * n + 0.45)
        for f in v.link_faces:
            f.material_index = 1
    return _finalize_mesh("Canyon_BoulderCluster", bm, [mat_rock, mat_scrub], col, smooth=False, uv_scale=0.18)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("CanyonKit")

    # Shared compact PBR textures (512px large / 256px accents)
    rock_a, rock_n, rock_orm = C.gen_sandstone_strata(512, seed=401)
    mat_rock = C.make_pbr_material("CanyonSandstone", rock_a, rock_n, rock_orm, normal_strength=1.2)
    mas_a, mas_n, mas_orm = C.gen_weathered_steel((0.46, 0.33, 0.23), size=256, seed=409, rust_amount=0.10)
    mat_masonry = C.make_pbr_material("CanyonMasonry", mas_a, mas_n, mas_orm, roughness=0.88)

    loco_a, loco_n, loco_orm = C.gen_weathered_steel((0.18, 0.26, 0.34), size=512, seed=411, rust_amount=0.16)
    mat_loco = C.make_pbr_material("CanyonLocoSlate", loco_a, loco_n, loco_orm)

    och_a, och_n, och_orm = C.gen_weathered_steel((0.68, 0.44, 0.18), size=512, seed=413, corrugated=True, rust_amount=0.22)
    mat_ochre = C.make_pbr_material("CanyonCarOchre", och_a, och_n, och_orm)

    teal_a, teal_n, teal_orm = C.gen_weathered_steel((0.24, 0.42, 0.46), size=512, seed=415, corrugated=True, rust_amount=0.20)
    mat_teal = C.make_pbr_material("CanyonCarTeal", teal_a, teal_n, teal_orm)

    st_a, st_n, st_orm = C.gen_weathered_steel((0.32, 0.25, 0.21), size=256, seed=417, rust_amount=0.35)
    mat_steel = C.make_pbr_material("CanyonTrussSteel", st_a, st_n, st_orm)
    mat_dark = C.make_pbr_material("CanyonDarkIron", base_color=(0.08, 0.08, 0.09, 1.0), roughness=0.62, metallic=0.65)
    mat_black = C.make_pbr_material("CanyonTunnelVoid", base_color=(0.015, 0.012, 0.010, 1.0), roughness=0.98)
    mat_glass = C.make_pbr_material("CanyonCabGlass", base_color=(0.09, 0.14, 0.19, 1.0), roughness=0.12, metallic=0.45)
    mat_head = C.make_pbr_material(
        "CanyonHeadlightEmissive",
        base_color=(1.0, 0.94, 0.78, 1.0),
        emission_color=(1.0, 0.90, 0.65, 1.0),
        emission_strength=4.5,
        roughness=0.15,
    )
    mat_stripe = C.make_pbr_material("CanyonStripeOchre", base_color=(0.86, 0.62, 0.19, 1.0), roughness=0.48, metallic=0.18)
    mat_scrub = C.make_pbr_material("CanyonDesertScrub", base_color=(0.30, 0.36, 0.18, 1.0), roughness=0.92)
    bal_a, bal_n, bal_orm = C.gen_nordic_rock(512, moss_amount=0.0, seed=405)
    mat_ballast = C.make_pbr_material("CanyonBallastGravel", bal_a, bal_n, bal_orm, roughness=0.92)
    tm_a, tm_n, tm_orm = C.gen_timber_planks((0.24, 0.16, 0.10), size=256, plank_count=8, vertical=False, seed=407)
    mat_timber = C.make_pbr_material("CanyonRailSleeper", tm_a, tm_n, tm_orm)

    loco = _build_locomotive([mat_loco, mat_stripe, mat_dark, mat_glass, mat_head], col)
    car_o = _build_boxcar("Canyon_TrainCar_Ochre", mat_ochre, mat_dark, mat_stripe, col)
    car_t = _build_boxcar("Canyon_TrainCar_Teal", mat_teal, mat_dark, mat_steel, col)
    truss = _build_truss_bridge(mat_steel, mat_dark, col)
    tunnel = _build_tunnel_portal(mat_rock, mat_masonry, mat_black, col)
    spire = _build_sandstone_spire(mat_rock, col)
    boulder = _build_boulder_cluster(mat_rock, mat_scrub, col)
    mesa = _build_mesa_butte(mat_rock, col)
    embank = _build_track_embankment(mat_ballast, mat_timber, mat_steel, col)
    dist_mesa = _build_distant_mesa(mat_rock, col)

    all_objs = [loco, car_o, car_t, truss, tunnel, spire, boulder, mesa, embank, dist_mesa]

    # Lineup render preview 1: Train + Truss close-up
    loco.location = (0, 12, 0)
    car_o.location = (0, -12, 0)
    car_t.location = (0, -36, 0)
    truss.location = (0, 0, 0)
    tunnel.location = (180, 0, 0)
    spire.location = (-85, 0, 0)
    boulder.location = (18, 12, 0)
    mesa.location = (-95, -160, 0)
    embank.location = (0, -140, 0)
    dist_mesa.location = (120, -220, 0)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(28, 34, 14),
        target_pos=(0, 2, 4),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_canyon_train.png"),
        lens=36,
        res=(960, 720),
        bg_color=(0.68, 0.48, 0.34),
        key_strength=1.2,
        fill_strength=0.6,
        rim_strength=0.9,
        world_strength=0.75,
        clip_end=600.0,
    )

    # Preview 2: Upgraded Mesa Butte, Embankment & Tunnel Headwall
    C.render_preview(
        cam_pos=(-28, -320, 145),
        target_pos=(-10, -140, 95),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_canyon_upgrade.png"),
        lens=26,
        res=(1024, 680),
        bg_color=(0.72, 0.50, 0.36),
        key_strength=0.8,
        fill_strength=0.5,
        rim_strength=0.6,
        world_strength=0.85,
        clip_end=1000.0,
    )

    # Reset ALL modular parts back to origin (0, 0, 0) before export!
    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "canyon_kit.blend")
    glb_path = os.path.join(C.MODEL_DIR, "canyon_kit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
