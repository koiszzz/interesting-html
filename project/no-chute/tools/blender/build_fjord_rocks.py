"""Batch 2A: Sculpted Fjord Geological Assets (fjord_rock_kit.glb & fjord_stone_arch.glb).

Matches PDF Pages 5, 7, 8, 9:
- fjord_rock_kit.glb:
  - Cliff_Ledge_Hero (~26m W x 20m H x 48m L): stepped overhanging coastal rock shelf with mossy top.
  - Cliff_Buttress_Tall (~32m W x 85m H x 42m D): faceted alpine granite buttress pillar.
  - Cliff_Overhang_Crag (~24m W x 28m H x 28m D): dramatic jutting proximity-flight rock crag.
- fjord_stone_arch.glb:
  - Fjord_StoneArch (~68m W, clear tunnel ~42m W x 46m H, total ~72m H): organic vaulted coastal arch.
  - Fjord_StoneArch_Col: low-poly (~600 tri) matching collision mesh for Jolt addStaticMesh().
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


def _rock_noise(p, freq=0.08, seed=1.0):
    """Deterministic multi-frequency 3D geological strata & fracture displacement."""
    x, y, z = p.x * freq + seed * 3.1, p.y * freq - seed * 1.7, p.z * freq + seed * 2.3
    strata = math.sin(z * 3.4 + math.sin(y * 0.9) * 1.1) * 0.55
    step = math.sin(z * 7.2 + x * 0.6) * 0.22
    crag1 = math.sin(x * 1.7 + y * 2.1 + z * 0.8) * math.cos(y * 1.4 - z * 1.9)
    crag2 = math.sin(x * 3.9 - z * 3.2) * math.sin(y * 3.5 + x * 1.8) * 0.45
    return strata + step + crag1 * 0.65 + crag2


def _add_deformed_lobe(bm, center, radii, rot_euler=(0, 0, 0), sub=2):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    bmesh.ops.scale(bm, vec=radii, verts=ret["verts"])
    m = (
        Matrix.Translation(center)
        @ Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )
    bmesh.ops.transform(bm, matrix=m, verts=ret["verts"])
    return ret["verts"]


def _sculpt_rock_object(name, bm, voxel_size, target_tris, noise_amp, noise_freq, seed, mat_rock, mat_moss, col, moss_z_thresh=0.68):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)

    # Fuse lobes into solid geological mass with minimal smoothing to keep crisp rock planes!
    m_rem = obj.modifiers.new("Remesh", "REMESH")
    m_rem.mode = "VOXEL"
    m_rem.voxel_size = voxel_size
    m_rem.use_smooth_shade = False
    m_sm = obj.modifiers.new("Smooth", "SMOOTH")
    m_sm.factor = 0.35
    m_sm.iterations = 2
    C.apply_modifiers(obj)

    # Sharp angular stratified rock fracture displacement along normals
    for v in obj.data.vertices:
        n = v.normal
        disp = _rock_noise(v.co, freq=noise_freq, seed=seed) * noise_amp
        # Quantize slightly for crisp natural granite cleavage ledges
        step = math.floor(v.co.z * 0.22) * 0.28 + (v.co.z * 0.22 - math.floor(v.co.z * 0.22)) ** 2 * 0.45
        v.co.x += n.x * disp + math.sin(step * 4.2 + seed) * noise_amp * 0.22
        v.co.y += n.y * disp
        v.co.z += n.z * disp * 0.48

    obj.data.update()
    cur_t = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_t > target_tris:
        m_dec = obj.modifiers.new("Decimate", "DECIMATE")
        m_dec.ratio = float(target_tris) / float(cur_t)
        C.apply_modifiers(obj)

    # Crisp flat-faceted granite look via weighted smooth off (or partial smooth) -> sharp geological edges!
    C.set_smooth(obj, False)
    C.smart_uv_box(obj, scale=0.055)
    obj.data.materials.append(mat_rock)
    obj.data.materials.append(mat_moss)

    # Assign moss material ONLY cleanly on broad top shelves (avoid jagged isolated side triangles!)
    for p in obj.data.polygons:
        p.material_index = 1 if (p.normal.z > moss_z_thresh and p.center.z > 0.0) else 0

    return obj


def _make_rock_materials():
    rk_a, rk_n, rk_orm = C.gen_nordic_rock(1024, moss_amount=0.14, seed=301)
    mat_rock = C.make_pbr_material("FjordRockGneiss", rk_a, rk_n, rk_orm, normal_strength=1.0)

    ms_a, ms_n, ms_orm = C.gen_nordic_rock(512, moss_amount=0.78, seed=309)
    # Desaturated natural alpine heather moss matching Nordic palette
    ms_a[..., 0] *= 0.68
    ms_a[..., 1] *= 0.88
    ms_a[..., 2] *= 0.56
    mat_moss = C.make_pbr_material("FjordRockMoss", ms_a, ms_n, ms_orm, normal_strength=0.82)
    return mat_rock, mat_moss


def build_rock_kit():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordRockKit")
    mat_rock, mat_moss = _make_rock_materials()

    # 1. Cliff_Ledge_Hero (~26m W x 20m H x 48m L) — overhanging coastal shelf
    bm1 = bmesh.new()
    _add_deformed_lobe(bm1, (0, 0, 2.0), (12.5, 22.0, 7.2), (0.04, 0.06, 0.05), 3)
    _add_deformed_lobe(bm1, (-3.0, -10.0, -3.5), (10.2, 14.0, 6.8), (0, -0.1, 0.2), 2)
    _add_deformed_lobe(bm1, (3.2, 11.0, 4.2), (9.8, 12.5, 6.0), (-0.08, 0.05, -0.15), 2)
    _add_deformed_lobe(bm1, (-1.0, 2.0, -7.0), (8.5, 19.0, 5.5), (0, 0, 0.04), 2)
    ledge = _sculpt_rock_object("Cliff_Ledge_Hero", bm1, 1.35, 3800, 1.85, 0.09, 1.3, mat_rock, mat_moss, col, 0.56)

    # 2. Cliff_Buttress_Tall (~32m W x 85m H x 42m D) — dramatic alpine granite pillar
    bm2 = bmesh.new()
    _add_deformed_lobe(bm2, (0, 0, 24.0), (15.5, 19.0, 24.0), (0.05, -0.04, 0.12), 3)
    _add_deformed_lobe(bm2, (-2.5, 3.0, 48.0), (12.8, 16.5, 22.0), (-0.06, 0.08, -0.1), 3)
    _add_deformed_lobe(bm2, (2.2, -4.0, 68.0), (10.5, 14.0, 16.0), (0.08, 0.05, 0.22), 2)
    _add_deformed_lobe(bm2, (3.5, 6.0, 10.0), (14.0, 18.0, 16.0), (0.0, 0.10, -0.18), 2)
    buttress = _sculpt_rock_object("Cliff_Buttress_Tall", bm2, 2.0, 4600, 2.6, 0.065, 4.7, mat_rock, mat_moss, col, 0.62)

    # 3. Cliff_Overhang_Crag (~24m W x 28m H x 28m D) — sharp jutting proximity rock
    bm3 = bmesh.new()
    _add_deformed_lobe(bm3, (0, 0, 10.0), (11.5, 12.5, 11.5), (0.12, 0.22, 0.08), 3)
    _add_deformed_lobe(bm3, (5.5, -2.5, 15.5), (8.2, 9.5, 7.8), (-0.15, 0.35, -0.2), 2)
    _add_deformed_lobe(bm3, (-4.0, 4.0, 2.0), (9.5, 10.0, 9.0), (0.05, -0.18, 0.3), 2)
    crag = _sculpt_rock_object("Cliff_Overhang_Crag", bm3, 1.25, 3200, 2.1, 0.10, 8.9, mat_rock, mat_moss, col, 0.60)

    # 4. Fjord_CliffTerrace (~36 W x 96 H x 60 L m): flat mossy rock summit plateau at Z=0
    # tapering solidly downward (-96m) & back into the cliff wall (NO floating shelf!)
    bm4 = bmesh.new()
    _add_deformed_lobe(bm4, (-3.0, 0.0, -8.0), (19.0, 30.0, 10.5), (0.0, 0.0, 0.0), 3)
    _add_deformed_lobe(bm4, (-7.0, 0.0, -28.0), (18.5, 27.5, 22.0), (0.0, -0.12, 0.0), 3)
    _add_deformed_lobe(bm4, (-11.0, 2.0, -56.0), (15.5, 24.0, 26.0), (0.05, -0.16, 0.08), 3)
    _add_deformed_lobe(bm4, (-14.0, -3.0, -80.0), (12.0, 19.0, 20.0), (-0.04, -0.18, -0.05), 2)
    terrace = _sculpt_rock_object("Fjord_CliffTerrace", bm4, 1.75, 4200, 2.1, 0.075, 15.2, mat_rock, mat_moss, col, 0.58)
    # Level the summit plateau cleanly to flat natural rock terrace at Z=0
    for v in terrace.data.vertices:
        if v.co.z > -1.2:
            if abs(v.co.x) < 16.0 and abs(v.co.y) < 26.0:
                v.co.z = min(0.0, v.co.z * 0.15)
            else:
                v.co.z = min(0.0, v.co.z)
    terrace.data.update()
    for p in terrace.data.polygons:
        if p.center.z > -0.6 and p.normal.z > 0.72:
            p.material_index = 1

    # 5. Fjord_TimberWharf (38 W x 50 L m, waterline Z=0, deck Z=0.8 m):
    # coastal stacked granite breakwater + submerged pilings + Nordic planked ferry wharf + crates
    tm_a, tm_n, tm_orm = C.gen_timber_planks((0.36, 0.25, 0.16), 512, 12, True, 345)
    mat_timber = C.make_pbr_material("WharfWeatheredTimber", tm_a, tm_n, tm_orm, normal_strength=0.75)
    bm_wh = bmesh.new()
    # Granite breakwater riprap base submerged from Z=-8.0 to Z=0.35
    ret_bw = bmesh.ops.create_cube(bm_wh, size=1.0)
    bmesh.ops.scale(bm_wh, vec=(38.0, 50.0, 8.4), verts=ret_bw["verts"])
    bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((0.0, 0.0, -3.85)), verts=ret_bw["verts"])
    for f in {f for v in ret_bw["verts"] for f in v.link_faces}:
        f.material_index = 0
    # Beveled timber wharf deck planks at top Z=0.8 m
    ret_dk = bmesh.ops.create_cube(bm_wh, size=1.0)
    bmesh.ops.scale(bm_wh, vec=(35.6, 47.6, 0.55), verts=ret_dk["verts"])
    bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((0.0, 0.0, 0.52)), verts=ret_dk["verts"])
    for f in {f for v in ret_dk["verts"] for f in v.link_faces}:
        f.material_index = 2
    # Heavy perimeter fender rails, mooring pilings (-8..+1.8), bollards & corner cargo crates
    for sx in (-18.2, 18.2):
        for py in range(-22, 23, 8):
            rc = bmesh.ops.create_cone(bm_wh, cap_ends=True, segments=10, radius1=0.45, radius2=0.42, depth=10.0)
            bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((sx, py, -3.2)), verts=rc["verts"])
            for f in {f for v in rc["verts"] for f in v.link_faces}:
                f.material_index = 2
        rf = bmesh.ops.create_cube(bm_wh, size=1.0)
        bmesh.ops.scale(bm_wh, vec=(0.65, 48.0, 0.65), verts=rf["verts"])
        bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((sx, 0, 1.0)), verts=rf["verts"])
        for f in {f for v in rf["verts"] for f in v.link_faces}:
            f.material_index = 2
    for sx, sy in ((-16.2, -21.5), (16.2, -21.5), (-16.2, 21.5), (16.2, 21.5)):
        rb = bmesh.ops.create_cone(bm_wh, cap_ends=True, segments=10, radius1=0.38, radius2=0.34, depth=1.15)
        bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((sx, sy, 1.35)), verts=rb["verts"])
        for f in {f for v in rb["verts"] for f in v.link_faces}:
            f.material_index = 0
    for cx, cy in ((-14.8, -16.0), (-14.8, -13.4), (14.8, 16.5)):
        rcr = bmesh.ops.create_cube(bm_wh, size=1.0)
        bmesh.ops.scale(bm_wh, vec=(1.9, 1.9, 1.6), verts=rcr["verts"])
        bmesh.ops.transform(bm_wh, matrix=Matrix.Translation((cx, cy, 1.6)), verts=rcr["verts"])
        for f in {f for v in rcr["verts"] for f in v.link_faces}:
            f.material_index = 2
    me_wh = bpy.data.meshes.new("Fjord_TimberWharf")
    bm_wh.to_mesh(me_wh)
    bm_wh.free()
    wharf = bpy.data.objects.new("Fjord_TimberWharf", me_wh)
    C.link_to_collection(wharf, col)
    C.set_smooth(wharf, False)
    C.smart_uv_box(wharf, scale=0.08)
    for m in (mat_rock, mat_moss, mat_timber):
        wharf.data.materials.append(m)

    # Arrange side-by-side cleanly for .blend & showcase render
    ledge.location = Vector((-44.0, 0.0, 10.0))
    buttress.location = Vector((0.0, 0.0, 0.0))
    crag.location = Vector((42.0, 0.0, 6.0))
    terrace.location = Vector((-96.0, 0.0, 62.0))
    wharf.location = Vector((96.0, 0.0, 4.0))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_rock_kit.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    C.render_preview(
        cam_pos=(18.0, -142.0, 48.0),
        target_pos=(0.0, 0.0, 32.0),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_rock_kit.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.38, 0.52, 0.66),
        key_strength=1.9,
        fill_strength=0.9,
        rim_strength=1.5,
        world_strength=0.72,
    )

    C.render_preview(
        cam_pos=(18.0, -165.0, 72.0),
        target_pos=(-8.0, 0.0, 22.0),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_natural_lz.png"),
        lens=26,
        res=(1024, 680),
        bg_color=(0.38, 0.54, 0.68),
        key_strength=1.8,
        fill_strength=0.9,
        rim_strength=1.5,
        world_strength=0.72,
        clip_end=600.0,
    )

    # Reset each modular asset to origin (0,0,0) before GLB export!
    all_objs = [ledge, buttress, crag, terrace, wharf]
    for o in all_objs:
        o.location = Vector((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    glb_path = os.path.join(C.MODEL_DIR, "fjord_rock_kit.glb")
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_stone_arch():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordStoneArch")
    mat_rock, mat_moss = _make_rock_materials()

    # Organic asymmetric coastal stone arch (~68m span, ~42m wide x ~46m high flight opening, ~72m total height)
    bm = bmesh.new()
    # Twin battered rock piers
    for side in (-1, 1):
        _add_deformed_lobe(bm, (side * 30.5, 0.0, 4.0), (13.5, 16.5, 24.0), (0.04, -side * 0.14, 0.08), 3)
        _add_deformed_lobe(bm, (side * 28.0, 1.5, 26.0), (11.5, 14.5, 22.0), (-0.05, -side * 0.22, -0.06), 3)
        _add_deformed_lobe(bm, (side * 34.0, -2.0, -14.0), (15.0, 18.0, 14.0), (0.02, 0.06, 0.12), 2)

    # Vaulted arch bridge span made from overlapping curved rock segments
    n_seg = 11
    for i in range(n_seg):
        t = (i / (n_seg - 1)) * 2.0 - 1.0  # -1..1
        ax = t * 26.5
        az = 49.5 + (1.0 - t * t) * 11.0 + math.sin(t * 2.5) * 1.4
        rx = 8.8 + abs(t) * 2.8
        ry = 11.8 + (1.0 - abs(t)) * 2.2
        rz = 7.4 + abs(t) * 3.8 + (1.2 if i in (4, 5, 6) else 0.0)
        _add_deformed_lobe(bm, (ax, math.sin(i * 1.4) * 1.8, az), (rx, ry, rz), (0.05 * t, -0.35 * t, 0.08), 3)

    arch = _sculpt_rock_object("Fjord_StoneArch", bm, 1.65, 8200, 2.35, 0.075, 12.4, mat_rock, mat_moss, col, 0.56)

    # Low-poly Jolt collision mesh duplicate (~600 tris)
    col_mesh = arch.data.copy()
    col_mesh.name = "Fjord_StoneArch_ColMesh"
    arch_col = bpy.data.objects.new("Fjord_StoneArch_Col", col_mesh)
    C.link_to_collection(arch_col, col)
    m_dec = arch_col.modifiers.new("Decimate", "DECIMATE")
    m_dec.ratio = 600.0 / max(600, sum(len(p.vertices) - 2 for p in col_mesh.polygons))
    C.apply_modifiers(arch_col)
    arch_col.hide_render = True

    blend_path = os.path.join(C.BLEND_DIR, "fjord_stone_arch.blend")
    glb_path = os.path.join(C.MODEL_DIR, "fjord_stone_arch.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb([arch, arch_col], glb_path, export_skins=False, export_morph=False, export_apply=True)

    C.render_preview(
        cam_pos=(18.0, -138.0, 26.0),
        target_pos=(0.0, 0.0, 26.0),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_stone_arch.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.38, 0.54, 0.70),
        key_strength=1.9,
        fill_strength=0.95,
        rim_strength=1.8,
        world_strength=0.72,
    )

    stats = C.collect_mesh_stats([arch, arch_col])
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_both():
    return {
        "fjord_rock_kit": build_rock_kit(),
        "fjord_stone_arch": build_stone_arch(),
    }


if __name__ == "__main__":
    print(build_both())
