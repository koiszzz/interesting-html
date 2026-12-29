"""Batch 3 / Route 05: Blue Ice Glacier modular 3D asset pack (glacier_kit.glb).

Exports (all centered at origin with ground pivot at Z=0 Blender -> Y=0 Three.js):
  - Glacier_IceWall      (~36 W x 240 H x 90 D m sculpted crystalline crevasse wall fin)
  - Glacier_IceShard     (~18 W x 55 H x 18 D m jagged sculpted serac spire cluster)
  - Glacier_BasecampTent (~3.8 W x 2.4 H x 4.6 L m geodesic amber/navy expedition dome + sled + flag)
Strict rule: ZERO pure red anywhere (cerulean/cyan/amber/navy only!).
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


def _add_cyl(bm, p0, p1, r0, r1=None, segs=8, mi=0):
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
    f0 = bm.faces.new(list(reversed(ring0)))
    f1 = bm.faces.new(ring1)
    f0.material_index = mi
    f1.material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=False, uv_scale=0.05):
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


def _build_ice_wall(mat_ice, col):
    """High-detail sculpted fluted glacial ice wall (26 W x 240 H x 88 D m, X in [-13, 13], base Z=0)."""
    bm = bmesh.new()
    n_y = 38
    n_z = 28
    half_x = 9.2
    depth = 88.0
    height = 240.0
    ring_verts = []
    for iz in range(n_z + 1):
        vz = (iz / n_z) * height
        zn = iz / n_z
        row = []
        pts_2d = []
        for iy in range(n_y + 1):
            vy = -depth * 0.5 + (iy / n_y) * depth
            flute = math.sin(vy * 0.16 + zn * 1.2) * 2.2 + math.cos(vy * 0.37 - zn * 1.8) * 1.15 + math.sin(vy * 0.72) * 0.42
            pts_2d.append((half_x * (1.0 - 0.18 * zn) + flute, vy))
        for iy in range(n_y, -1, -1):
            vy = -depth * 0.5 + (iy / n_y) * depth
            flute = math.sin(vy * 0.18 - zn * 1.4) * 2.2 + math.cos(vy * 0.33 + zn * 1.1) * 1.15 + math.cos(vy * 0.68) * 0.42
            pts_2d.append((-half_x * (1.0 - 0.18 * zn) - flute, vy))
        for px, py in pts_2d:
            cx = max(-13.0, min(13.0, px))
            cz = vz
            if iz == n_z:
                cz += abs(math.sin(py * 0.09)) * 14.0 + abs(math.cos(py * 0.21)) * 5.0
            row.append(bm.verts.new((cx, py, cz)))
        ring_verts.append(row)

    n_loop = len(ring_verts[0])
    for iz in range(n_z):
        for k in range(n_loop):
            nk = (k + 1) % n_loop
            f = bm.faces.new((ring_verts[iz][k], ring_verts[iz][nk], ring_verts[iz + 1][nk], ring_verts[iz + 1][k]))
            f.material_index = 0
    bm.faces.new(list(reversed(ring_verts[0]))).material_index = 0
    bm.faces.new(ring_verts[-1]).material_index = 0

    return _finalize_mesh("Glacier_IceWall", bm, [mat_ice], col, smooth=True, uv_scale=0.022)


def _build_ice_shard(mat_ice, col):
    """High-detail cluster of 5 jagged crystalline glacial serac spires (base Z=0)."""
    bm = bmesh.new()
    specs = [
        (0.0, 0.0, 56.0, 7.6, 0.08, -0.06),
        (-5.8, 3.2, 38.0, 5.4, -0.18, 0.14),
        (5.5, -2.8, 31.0, 4.8, 0.20, 0.12),
        (-2.2, -5.0, 26.0, 4.0, -0.14, -0.18),
        (3.8, 4.6, 22.0, 3.6, 0.16, -0.12),
    ]
    for cx, cy, h, rad, rx, ry in specs:
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=rad, radius2=rad * 0.08, depth=h)
        verts = ret["verts"]
        for v in verts:
            ang = math.atan2(v.co.y, v.co.x)
            v.co.x *= 1.0 + 0.24 * math.sin(ang * 3.0 + v.co.z * 0.14)
            v.co.y *= 1.0 + 0.20 * math.cos(ang * 2.0 - v.co.z * 0.12)
        xf = Matrix.Translation((cx, cy, h * 0.48)) @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y")
        bmesh.ops.transform(bm, matrix=xf, verts=verts)
        for v in verts:
            if v.co.z < 0.0:
                v.co.z = 0.0
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = 0
    return _finalize_mesh("Glacier_IceShard", bm, [mat_ice], col, smooth=False, uv_scale=0.045)


def _build_basecamp_tent(mat_amber, mat_navy, mat_alum, mat_wood, col):
    """Geodesic expedition dome tent + dark vestibule + supply crate + sled + pennant flag."""
    bm = bmesh.new()
    # mats: [0]=amber_nylon, [1]=navy_floor_trim, [2]=aluminum_poles, [3]=crate_wood

    # Groundsheet plinth
    _add_cyl(bm, (0, 0, 0.0), (0, 0, 0.18), 1.95, 1.92, segs=12, mi=1)
    # Higher-detail dome shell (subdiv=3) + fuel drum on cargo sled
    ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.9)
    for v in ret["verts"]:
        if v.co.z < 0.0:
            v.co.z = 0.0
        v.co.z *= 1.08
        v.co.y *= 1.15
        v.co.z += 0.12
        for f in v.link_faces:
            f.material_index = 1 if v.co.z < 0.55 else 0
    # Entry vestibule tunnel (+Y front)
    _add_box(bm, (0, 1.95, 0.72), (1.35, 1.15, 1.25), mi=1, bevel=0.14)
    # External aluminum geodesic pole arches
    for ang in (0.0, math.pi * 0.35, -math.pi * 0.35):
        prev = None
        for i in range(11):
            t = (i / 10) * math.pi
            px = math.cos(t) * 1.96
            pz = 0.14 + math.sin(t) * 2.12
            p = Vector((px * math.cos(ang), px * math.sin(ang) * 1.15, pz))
            if prev is not None:
                _add_cyl(bm, prev, p, 0.032, segs=6, mi=2)
            prev = p
    # Supply sled & wooden crate beside tent
    _add_box(bm, (2.65, -0.4, 0.14), (0.85, 2.35, 0.18), mi=2)
    _add_box(bm, (2.65, -0.4, 0.55), (0.76, 1.15, 0.68), mi=3, bevel=0.04)
    # Tall expedition pennant flag pole (amber pennant — NO pure red!)
    _add_cyl(bm, (-2.15, 1.25, 0.0), (-2.15, 1.25, 3.65), 0.038, segs=6, mi=2)
    _add_box(bm, (-1.75, 1.25, 3.35), (0.82, 0.04, 0.42), mi=0)

    return _finalize_mesh("Glacier_BasecampTent", bm, [mat_amber, mat_navy, mat_alum, mat_wood], col, smooth=True, uv_scale=0.35)


def _build_ice_shelf(mat_ice, col):
    """Continuous lofted fluted cerulean glacial ice buttress (36 W x 240 H x 54 L m, flat bench at Z=240)."""
    bm = bmesh.new()
    n_seg = 28
    n_z = 22
    rings = []
    for iz in range(n_z + 1):
        t = iz / n_z
        z = t * 240.0
        # Smooth natural taper from wide grounded foot (Z=0) up to flared cornice rim (Z=240)
        sx = 22.0 * (1.0 - 0.16 * t) + 1.8 * math.sin(t * math.pi * 2.0) + (1.6 if t > 0.88 else 0.0) * ((t - 0.88) / 0.12 if t > 0.88 else 0.0)
        sy = 33.0 * (1.0 - 0.18 * t) + 2.0 * math.cos(t * math.pi * 1.5)
        ring = []
        for i in range(n_seg):
            a = (i / n_seg) * 2.0 * math.pi
            flute = 1.0 + 0.10 * math.sin(a * 7.0 + t * 2.4) + 0.05 * math.cos(a * 13.0 - t * 3.1)
            ring.append(bm.verts.new((math.cos(a) * sx * flute, math.sin(a) * sy * flute, z)))
        rings.append(ring)
    for iz in range(n_z):
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((rings[iz][i], rings[iz][j], rings[iz + 1][j], rings[iz + 1][i])).material_index = 0
    bm.faces.new(list(reversed(rings[0]))).material_index = 0
    bm.faces.new(rings[-1]).material_index = 0
    return _finalize_mesh("Glacier_IceShelf", bm, [mat_ice], col, smooth=True, uv_scale=0.018)


def _build_moraine_rocks(mat_rock, mat_snow, col):
    """Frost-dusted angular dark-granite moraine boulder cluster (replaces procedural icosahedrons)."""
    bm = bmesh.new()
    specs = [(0, 0, 2.8, 2.2, 1.9, 1.0), (2.5, 1.3, 1.7, 1.4, 1.2, 2.5), (-2.1, -0.8, 1.5, 1.3, 1.1, 4.0)]
    for cx, cy, sx, sy, sz, seed in specs:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in ret["verts"]:
            n = 1.0 + 0.22 * math.sin(v.co.x * 4.0 + seed) + 0.14 * math.cos(v.co.z * 5.0 + seed)
            v.co.x = cx + v.co.x * sx * n
            v.co.y = cy + v.co.y * sy * n
            v.co.z = max(0.0, v.co.z * sz * n + sz * 0.45)
            for f in v.link_faces:
                f.material_index = 1 if (f.normal.z > 0.62 and v.co.z > sz * 0.55) else 0
    return _finalize_mesh("Glacier_MoraineRocks", bm, [mat_rock, mat_snow], col, smooth=False, uv_scale=0.18)


def _build_ice_chunk(mat_ice, col):
    """Sculpted jagged crystalline avalanche ice/snow chunk (replaces SphereGeometry balls)."""
    bm = bmesh.new()
    ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in ret["verts"]:
        ang = math.atan2(v.co.y, v.co.x)
        n = 0.85 + 0.28 * math.sin(ang * 3.0 + v.co.z * 2.5) + 0.18 * math.cos(v.co.x * 3.5)
        v.co *= n
        for f in v.link_faces:
            f.material_index = 0
    return _finalize_mesh("Glacier_IceChunk", bm, [mat_ice], col, smooth=False, uv_scale=0.45)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("GlacierKit")

    ice_a, ice_n, ice_orm = C.gen_glacial_ice(512, seed=421)
    mat_ice = C.make_pbr_material(
        "GlacierBlueIce",
        ice_a, ice_n, ice_orm,
        coat=0.45,
        coat_roughness=0.14,
        emission_color=(0.08, 0.44, 0.70, 1.0),
        emission_strength=0.18,
        normal_strength=1.15,
    )

    amb_a, amb_n, amb_orm = C.gen_ripstop_nylon((0.88, 0.60, 0.16), size=256, grid_freq=32, seed=451, rough_base=0.52)
    mat_amber = C.make_pbr_material("GlacierTentAmber", amb_a, amb_n, amb_orm)
    mat_navy = C.make_pbr_material("GlacierTentNavy", base_color=(0.14, 0.22, 0.30, 1.0), roughness=0.68)
    mat_alum = C.make_pbr_material("GlacierAluminum", base_color=(0.72, 0.76, 0.80, 1.0), roughness=0.32, metallic=0.88)
    mat_wood = C.make_pbr_material("GlacierCrateWood", base_color=(0.42, 0.30, 0.18, 1.0), roughness=0.78)
    rk_a, rk_n, rk_orm = C.gen_nordic_rock(256, moss_amount=0.0, seed=455)
    mat_rock = C.make_pbr_material("GlacierMoraineGranite", rk_a, rk_n, rk_orm, roughness=0.90)
    mat_snow = C.make_pbr_material("GlacierFrostSnow", base_color=(0.86, 0.94, 0.98, 1.0), roughness=0.72)

    wall = _build_ice_wall(mat_ice, col)
    shard = _build_ice_shard(mat_ice, col)
    tent = _build_basecamp_tent(mat_amber, mat_navy, mat_alum, mat_wood, col)
    shelf = _build_ice_shelf(mat_ice, col)
    moraine = _build_moraine_rocks(mat_rock, mat_snow, col)
    chunk = _build_ice_chunk(mat_ice, col)

    all_objs = [wall, shard, tent, shelf, moraine, chunk]
    wall.location = (-48, 0, 0)
    shelf.location = (6, 0, 0)
    shard.location = (48, 0, 0)
    tent.location = (34, -36, 0)
    moraine.location = (22, -36, 0)
    chunk.location = (10, -36, 8)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(16, -240, 128),
        target_pos=(0, 0, 96),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_glacier_upgrade.png"),
        lens=30,
        res=(1024, 680),
        bg_color=(0.30, 0.56, 0.74),
        key_strength=0.65,
        fill_strength=0.45,
        rim_strength=0.75,
        world_strength=0.78,
        clip_end=900.0,
    )

    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "glacier_kit.blend")
    glb_path = os.path.join(C.MODEL_DIR, "glacier_kit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
