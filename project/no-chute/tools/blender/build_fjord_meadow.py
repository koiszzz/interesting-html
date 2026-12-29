"""Batch 2C: Fjord Meadow Assets (fjord_village_kit.glb, fjord_foliage_kit.glb, fjord_sheep.glb).

Matches PDF Pages 5, 7, 12, 15 (ZERO pure red anywhere — red stays reserved for the parachute pack!):
1. fjord_village_kit.glb:
   - House_Ochre: Nordic two-story farmhouse in warm ochre-sienna clapboard + cream trim + slate roof + porch.
   - House_Slate: Coastal cottage in muted slate-blue + cream trim + dormer + pitched slate roof.
   - House_Timber: Weathered timber barn/boathouse + double barn doors + hayloft window.
   - Wooden_Pier: Timber jetty on weathered pilings with mooring bollards & cross-bracing.
   - Meadow_Fence: Rustic split-rail timber pasture fence.
2. fjord_foliage_kit.glb:
   - Pine_Tall (~17m): tapered bark trunk + 7 jagged drooping evergreen spruce bough whorls.
   - Pine_Medium (~11.5m): fuller mid-height Nordic spruce with 5 jagged bough whorls.
   - Meadow_Birch (~9.5m): pale birch trunk with forked limbs + organic multi-lobe leafy crown.
   - Cliff_Tuft (~2.8m W): low gnarled mossy alpine shrub cluster for cliff ledges.
3. fjord_sheep.glb:
   - Sheep_Standing & Sheep_Grazing: sculpted puffy wool fleece body (REMESH + SMOOTH + DECIMATE),
     charcoal face/snout, drooping ears, 4 slender legs with hooves, tail.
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


def _add_box_bm(bm, size, loc=(0, 0, 0), rot=(0, 0, 0), mi=0, bev=0.0):
    m = (
        Matrix.Translation(loc)
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    bmesh.ops.transform(bm, matrix=m, verts=verts)
    if bev > 0:
        edges = list({e for v in verts for e in v.link_edges})
        b_ret = bmesh.ops.bevel(bm, geom=edges, offset=bev, segments=2, affect="EDGES", clamp_overlap=True)
        for f in b_ret["faces"]:
            f.material_index = mi
        for v in b_ret["verts"]:
            if v.is_valid:
                for f in v.link_faces:
                    f.material_index = mi
    else:
        for v in verts:
            for f in v.link_faces:
                f.material_index = mi


def _add_cyl_bm(bm, r1, r2, depth, segs, loc=(0, 0, 0), rot=(0, 0, 0), mi=0):
    m = (
        Matrix.Translation(loc)
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.transform(bm, matrix=m, verts=ret["verts"])
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mi


def _add_gable_roof_bm(bm, width, depth, eave_z, ridge_h, overhang, mi_roof, mi_trim, mi_wall):
    """Proper pitched gabled Nordic roof with overhanging eaves, bargeboards & triangular gable walls."""
    hw = width * 0.5
    hd = depth * 0.5
    ow = hw + overhang
    od = hd + overhang

    # Gable triangular wall infills at +Y and -Y
    for s in (-1, 1):
        y = s * hd
        v0 = bm.verts.new((-hw, y, eave_z))
        v1 = bm.verts.new((hw, y, eave_z))
        v2 = bm.verts.new((0.0, y, eave_z + ridge_h))
        f = bm.faces.new((v0, v1, v2) if s < 0 else (v1, v0, v2))
        f.material_index = mi_wall

    # Thick sloped roof slabs (left & right pitches)
    slope_len = math.hypot(ow, ridge_h)
    slope_ang = math.atan2(ridge_h, ow)
    for s in (-1, 1):
        cx = s * (ow * 0.5)
        cz = eave_z + ridge_h * 0.5 + 0.08
        _add_box_bm(bm, (slope_len + 0.16, od * 2.0, 0.24), (cx, 0.0, cz), (0.0, s * slope_ang, 0.0), mi_roof, bev=0.02)
        # Crisp cream bargeboards on front & rear gable eaves
        for ys in (-1, 1):
            _add_box_bm(bm, (slope_len + 0.24, 0.14, 0.30), (cx, ys * (od - 0.02), cz - 0.02), (0.0, s * slope_ang, 0.0), mi_trim, bev=0.01)
    # Ridge cap
    _add_box_bm(bm, (0.34, od * 2.06, 0.18), (0.0, 0.0, eave_z + ridge_h + 0.18), (0, 0, 0), mi_roof, bev=0.02)


def _add_window_bm(bm, loc, rot_z, w, h, mi_trim, mi_glass, mi_lit=None, lit=False):
    m = Matrix.Translation(loc) @ Matrix.Rotation(rot_z, 4, "Z")
    # Local face outward is +Y
    for size, off, mi in (
        ((w + 0.22, 0.12, h + 0.22), (0, 0.04, 0), mi_trim),
        ((w, 0.10, h), (0, 0.07, 0), mi_lit if (lit and mi_lit is not None) else mi_glass),
        ((w, 0.12, 0.07), (0, 0.09, 0), mi_trim),
        ((0.07, 0.12, h), (0, 0.09, 0), mi_trim),
        ((w + 0.34, 0.20, 0.10), (0, 0.09, -h * 0.5 - 0.10), mi_trim),
    ):
        ret = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=size, verts=ret["verts"])
        bmesh.ops.transform(bm, matrix=m @ Matrix.Translation(off), verts=ret["verts"])
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mi


def _finalize_bm_obj(name, bm, mats, col, uv_scale=0.22, smooth=False):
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


# ---------------------------------------------------------------------------
# 1. FJORD VILLAGE KIT
# ---------------------------------------------------------------------------

def build_village_kit():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordVillageKit")

    oc_a, oc_n, oc_orm = C.gen_timber_planks((0.62, 0.38, 0.18), 512, 12, True, 311)
    mat_ochre = C.make_pbr_material("HouseOchreTimber", oc_a, oc_n, oc_orm, normal_strength=0.65)

    sl_a, sl_n, sl_orm = C.gen_timber_planks((0.20, 0.32, 0.43), 512, 12, True, 317)
    mat_slate_w = C.make_pbr_material("HouseSlateBlueTimber", sl_a, sl_n, sl_orm, normal_strength=0.65)

    tm_a, tm_n, tm_orm = C.gen_timber_planks((0.36, 0.25, 0.16), 512, 10, True, 323)
    mat_timber = C.make_pbr_material("HouseWeatheredTimber", tm_a, tm_n, tm_orm, normal_strength=0.72)

    rf_a, rf_n, rf_orm = C.gen_slate_roof(512, 321)
    mat_roof = C.make_pbr_material("NordicSlateRoof", rf_a, rf_n, rf_orm, normal_strength=0.82)

    st_a, st_n, st_orm = C.gen_nordic_rock(512, 0.08, 337)
    mat_stone = C.make_pbr_material("HouseStonePlinth", st_a, st_n, st_orm, normal_strength=0.75)

    mat_trim = C.make_pbr_material("HouseCreamTrim", base_color=(0.88, 0.85, 0.78, 1.0), roughness=0.68)
    mat_glass = C.make_pbr_material("HouseWindowDark", base_color=(0.06, 0.11, 0.16, 1.0), roughness=0.08, metallic=0.82, coat=0.9)
    mat_lit = C.make_pbr_material("HouseWindowWarm", base_color=(1.0, 0.86, 0.56, 1.0), roughness=0.2, emission_color=(1.0, 0.78, 0.40, 1.0), emission_strength=3.2)

    mats = (mat_ochre, mat_slate_w, mat_timber, mat_roof, mat_stone, mat_trim, mat_glass, mat_lit)

    # A. House_Ochre (10m x 8m x 8.5m two-story Nordic farmhouse with front porch!)
    bm1 = bmesh.new()
    _add_box_bm(bm1, (10.2, 8.2, 0.8), (0, 0, 0.4), mi=4)  # Stone plinth
    _add_box_bm(bm1, (9.8, 7.8, 4.8), (0, 0, 3.2), mi=0)   # Walls
    for sx in (-1, 1):
        for sy in (-1, 1):
            _add_box_bm(bm1, (0.32, 0.32, 4.9), (sx * 4.88, sy * 3.88, 3.2), mi=5)  # Cream corner boards
    _add_gable_roof_bm(bm1, 9.8, 7.8, 5.6, 3.1, 0.65, 3, 5, 0)
    _add_box_bm(bm1, (0.95, 0.95, 2.2), (2.4, -1.2, 8.2), mi=4, bev=0.03)  # Stone chimney
    # Front timber porch (+Y)
    _add_box_bm(bm1, (3.6, 2.0, 0.35), (0, 4.8, 0.25), mi=4)
    _add_box_bm(bm1, (3.8, 2.2, 0.18), (0, 4.9, 3.05), (0.14, 0, 0), mi=3)
    for px in (-1.55, 1.55):
        _add_box_bm(bm1, (0.20, 0.20, 2.75), (px, 5.65, 1.65), mi=5)
    _add_box_bm(bm1, (1.25, 0.16, 2.35), (0, 3.92, 1.95), mi=2)  # Front door
    # Windows (front, back, sides, gable)
    for wx in (-2.9, 2.9):
        _add_window_bm(bm1, (wx, 3.92, 2.25), 0.0, 1.25, 1.45, 5, 6, 7, lit=(wx < 0))
        _add_window_bm(bm1, (wx, 3.92, 4.35), 0.0, 1.15, 1.25, 5, 6, 7, lit=(wx > 0))
        _add_window_bm(bm1, (wx, -3.92, 2.25), math.pi, 1.25, 1.45, 5, 6, 7, lit=False)
        _add_window_bm(bm1, (wx, -3.92, 4.35), math.pi, 1.15, 1.25, 5, 6, 7, lit=True)
    _add_window_bm(bm1, (0.0, 3.92, 6.85), 0.0, 1.05, 1.10, 5, 6, 7, lit=True)
    for sy in (-1.8, 1.8):
        _add_window_bm(bm1, (4.92, sy, 2.35), -math.pi * 0.5, 1.15, 1.35, 5, 6, 7, lit=False)
        _add_window_bm(bm1, (-4.92, sy, 2.35), math.pi * 0.5, 1.15, 1.35, 5, 6, 7, lit=(sy > 0))
    house_ochre = _finalize_bm_obj("House_Ochre", bm1, mats, col, 0.22)

    # B. House_Slate (9m x 7.5m x 7.8m coastal Nordic slate-blue cottage with dormer!)
    bm2 = bmesh.new()
    _add_box_bm(bm2, (9.2, 7.6, 0.7), (0, 0, 0.35), mi=4)
    _add_box_bm(bm2, (8.8, 7.2, 4.2), (0, 0, 2.8), mi=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            _add_box_bm(bm2, (0.28, 0.28, 4.3), (sx * 4.38, sy * 3.58, 2.8), mi=5)
    _add_gable_roof_bm(bm2, 8.8, 7.2, 4.9, 2.8, 0.60, 3, 5, 1)
    _add_box_bm(bm2, (0.85, 0.85, 2.0), (-2.1, 1.0, 7.4), mi=4, bev=0.03)
    # Side roof dormer window
    _add_box_bm(bm2, (2.2, 2.4, 1.65), (2.2, 0.0, 6.2), mi=1)
    _add_box_bm(bm2, (2.5, 2.7, 0.22), (2.2, 0.0, 7.05), (0, 0.14, 0), mi=3)
    _add_window_bm(bm2, (3.32, 0.0, 6.15), -math.pi * 0.5, 1.1, 1.0, 5, 6, 7, lit=True)
    for wx in (-2.4, 0.0, 2.4):
        _add_window_bm(bm2, (wx, 3.62, 2.2), 0.0, 1.15, 1.35, 5, 6, 7, lit=(wx == 0.0))
        _add_window_bm(bm2, (wx, -3.62, 2.2), math.pi, 1.15, 1.35, 5, 6, 7, lit=(wx < 0))
    house_slate = _finalize_bm_obj("House_Slate", bm2, mats, col, 0.22)

    # C. House_Timber (11.5m x 8.2m x 9.2m weathered brown Nordic barn/boathouse)
    bm3 = bmesh.new()
    _add_box_bm(bm3, (11.6, 8.4, 0.7), (0, 0, 0.35), mi=4)
    _add_box_bm(bm3, (11.2, 8.0, 5.2), (0, 0, 3.3), mi=2)
    _add_gable_roof_bm(bm3, 11.2, 8.0, 5.9, 3.5, 0.70, 3, 5, 2)
    # Wide double barn doors with cream X-brace framing
    _add_box_bm(bm3, (3.6, 0.22, 3.6), (0, 4.02, 2.5), mi=5)
    _add_box_bm(bm3, (3.2, 0.26, 3.3), (0, 4.04, 2.45), mi=2)
    _add_box_bm(bm3, (0.14, 0.30, 3.3), (0, 4.06, 2.45), mi=5)
    _add_window_bm(bm3, (0.0, 4.02, 7.2), 0.0, 1.45, 1.55, 5, 6, 7, lit=True)
    house_timber = _finalize_bm_obj("House_Timber", bm3, mats, col, 0.20)

    # D. Wooden_Pier (3.2m W x 16m L x 1.8m H, waterline Z=0)
    bm4 = bmesh.new()
    # Deck planks running lengthwise
    for py in range(-7, 9):
        _add_box_bm(bm4, (3.2, 0.94, 0.16), (0, py * 1.0 - 0.5, 1.05), mi=2, bev=0.01)
    # Side stringers & submerged pilings + mooring bollards
    for sx in (-1.35, 1.35):
        _add_box_bm(bm4, (0.24, 16.0, 0.26), (sx, 0, 0.86), mi=2)
        for py in (-7.2, -3.6, 0.0, 3.6, 7.2):
            _add_cyl_bm(bm4, 0.16, 0.15, 3.2, 10, (sx, py, -0.15), (0, 0, 0), mi=2)
            if py in (-7.2, 0.0, 7.2):
                _add_cyl_bm(bm4, 0.16, 0.15, 0.55, 10, (sx, py, 1.38), (0, 0, 0), mi=4)  # Bollard cap
    pier = _finalize_bm_obj("Wooden_Pier", bm4, mats, col, 0.25)

    # E. Meadow_Fence (4.2m L x 1.15m H rustic Nordic split-rail timber fence)
    bm5 = bmesh.new()
    for px in (0.0, 4.2):
        _add_cyl_bm(bm5, 0.09, 0.075, 1.25, 8, (px, 0, 0.625), (0, 0, 0), mi=2)
    for rz in (0.48, 0.94):
        _add_box_bm(bm5, (4.4, 0.07, 0.12), (2.1, 0.06, rz), (0, 0.02 if rz > 0.6 else -0.015, 0), mi=2, bev=0.01)
    fence = _finalize_bm_obj("Meadow_Fence", bm5, mats, col, 0.40)

    # Arrange nicely side-by-side for .blend inspection & showcase render
    house_ochre.location = Vector((-16.0, 0.0, 0.0))
    house_slate.location = Vector((0.0, 0.0, 0.0))
    house_timber.location = Vector((16.5, 0.0, 0.0))
    pier.location = Vector((-14.0, 15.0, 0.0))
    fence.location = Vector((6.0, 12.0, 0.0))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_village_kit.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.render_preview(
        cam_pos=(6.0, 38.0, 14.0),
        target_pos=(0.0, 2.0, 3.0),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_village_kit.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.38, 0.50, 0.62),
        key_strength=2.0,
        fill_strength=0.95,
        rim_strength=1.5,
        world_strength=0.68,
    )

    objs = [house_ochre, house_slate, house_timber, pier, fence]
    for o in objs:
        o.location = Vector((0, 0, 0))
    bpy.context.view_layer.update()

    glb_path = os.path.join(C.MODEL_DIR, "fjord_village_kit.glb")
    C.export_glb(objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


# ---------------------------------------------------------------------------
# 2. FJORD FOLIAGE KIT
# ---------------------------------------------------------------------------

def _make_spruce_tree(name, height, base_rad, tiers, seed, mat_bark, mat_needle, col):
    """Organic Nordic spruce with tapered furrowed trunk & overlapping jagged drooping bough whorls."""
    bm = bmesh.new()
    # Tapered bark trunk
    _add_cyl_bm(bm, base_rad * 0.14, 0.04, height * 0.94, 8, (0, 0, height * 0.47), (0, 0, 0), mi=0)

    # Stacked scalloped star-skirted bough whorls (NOT a smooth primitive cone!)
    for t_i in range(tiers):
        u = t_i / max(1, tiers - 1)  # 0 bottom, 1 top
        z_base = height * (0.14 + u * 0.68)
        tier_h = height * (0.30 - u * 0.12)
        tier_r = base_rad * (1.0 - u * 0.72)
        n_rays = 16 if t_i < tiers - 2 else 12
        phase = seed * 1.7 + t_i * 0.85

        apex = bm.verts.new((math.sin(phase) * 0.06, math.cos(phase) * 0.06, z_base + tier_h))
        mid_ring, outer_ring = [], []
        for i in range(n_rays):
            a = (i / n_rays) * 2.0 * math.pi + phase
            is_branch = (i % 2 == 0)
            jag = (1.0 + 0.18 * math.sin(a * 3.0 + seed)) if is_branch else (0.58 + 0.10 * math.cos(a * 5.0))
            r_out = tier_r * jag
            droop = -0.35 * tier_r * (0.6 if is_branch else 0.25)
            outer_ring.append(bm.verts.new((math.cos(a) * r_out, math.sin(a) * r_out, z_base + droop)))
            mid_ring.append(bm.verts.new((math.cos(a) * r_out * 0.54, math.sin(a) * r_out * 0.54, z_base + tier_h * 0.46)))

        under_c = bm.verts.new((0, 0, z_base + tier_h * 0.12))
        for i in range(n_rays):
            j = (i + 1) % n_rays
            f1 = bm.faces.new((mid_ring[i], mid_ring[j], apex))
            f2 = bm.faces.new((outer_ring[i], outer_ring[j], mid_ring[j], mid_ring[i]))
            f3 = bm.faces.new((outer_ring[j], outer_ring[i], under_c))
            f1.material_index = f2.material_index = f3.material_index = 1

    return _finalize_bm_obj(name, bm, (mat_bark, mat_needle), col, 0.25, smooth=False)


def _make_birch_tree(name, height, mat_birch_bark, mat_leaf, col):
    bm = bmesh.new()
    # Pale forked birch trunk & 3 upper limbs
    _add_cyl_bm(bm, 0.24, 0.12, height * 0.52, 9, (0, 0, height * 0.26), (0.04, 0, 0), mi=0)
    branches = [
        ((0.0, 0.10, height * 0.48), (1.1, 0.7, height * 0.76), 0.10, 0.05),
        ((0.0, 0.10, height * 0.48), (-1.2, -0.4, height * 0.74), 0.10, 0.05),
        ((0.0, 0.10, height * 0.50), (0.2, -1.1, height * 0.78), 0.09, 0.04),
    ]
    for p0, p1, r0, r1 in branches:
        v0, v1 = Vector(p0), Vector(p1)
        rot = (v1 - v0).normalized().to_track_quat("Z", "X").to_euler()
        _add_cyl_bm(bm, r0, r1, (v1 - v0).length, 7, (v0 + v1) * 0.5, rot, mi=0)

    # Displaced multi-lobe lush leafy crown blobs
    crown_lobes = [
        ((0.0, 0.0, height * 0.76), (2.4, 2.2, 2.1)),
        ((1.3, 0.8, height * 0.68), (1.8, 1.7, 1.5)),
        ((-1.4, -0.5, height * 0.66), (1.9, 1.7, 1.6)),
        ((0.3, -1.2, height * 0.70), (1.7, 1.8, 1.5)),
        ((-0.6, 1.1, height * 0.72), (1.6, 1.7, 1.4)),
    ]
    for c, rad in crown_lobes:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, vec=rad, verts=ret["verts"])
        for v in ret["verts"]:
            d = 1.0 + 0.18 * math.sin(v.co.x * 2.7 + v.co.z * 3.1) * math.cos(v.co.y * 2.5)
            v.co *= d
            v.co += Vector(c)
            for f in v.link_faces:
                f.material_index = 1

    return _finalize_bm_obj(name, bm, (mat_birch_bark, mat_leaf), col, 0.25, smooth=True)


def _make_cliff_tuft(name, mat_bark, mat_moss_leaf, col):
    bm = bmesh.new()
    for ox, oy, oz, rx, ry, rz in (
        (0.0, 0.0, 0.55, 1.15, 0.95, 0.65),
        (0.75, 0.35, 0.42, 0.75, 0.68, 0.52),
        (-0.68, -0.32, 0.45, 0.82, 0.72, 0.55),
    ):
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, vec=(rx, ry, rz), verts=ret["verts"])
        for v in ret["verts"]:
            v.co *= (1.0 + 0.22 * math.sin(v.co.x * 4.1 + v.co.y * 3.7))
            v.co += Vector((ox, oy, oz))
            for f in v.link_faces:
                f.material_index = 1
    return _finalize_bm_obj(name, bm, (mat_bark, mat_moss_leaf), col, 0.5, smooth=True)


def build_foliage_kit():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordFoliageKit")

    bk_a, bk_n, bk_orm = C.gen_pine_bark(512, 331)
    mat_bark = C.make_pbr_material("PineBark", bk_a, bk_n, bk_orm, normal_strength=0.85)

    br_a, br_n, br_orm = C.gen_timber_planks((0.78, 0.75, 0.68), 256, 8, False, 349)
    mat_birch_bark = C.make_pbr_material("BirchBark", br_a, br_n, br_orm, normal_strength=0.45)

    nd_a, nd_n, nd_orm = C.gen_evergreen_bough((0.10, 0.23, 0.11), 512, 341)
    mat_needle = C.make_pbr_material("SpruceNeedles", nd_a, nd_n, nd_orm, normal_strength=0.78, double_sided=True)

    lf_a, lf_n, lf_orm = C.gen_evergreen_bough((0.24, 0.36, 0.13), 512, 353)
    mat_leaf = C.make_pbr_material("BirchLeaves", lf_a, lf_n, lf_orm, normal_strength=0.68)

    pine_tall = _make_spruce_tree("Pine_Tall", 17.0, 3.6, 7, 1.1, mat_bark, mat_needle, col)
    pine_med = _make_spruce_tree("Pine_Medium", 11.5, 2.9, 5, 3.7, mat_bark, mat_needle, col)
    birch = _make_birch_tree("Meadow_Birch", 9.6, mat_birch_bark, mat_leaf, col)
    tuft = _make_cliff_tuft("Cliff_Tuft", mat_bark, mat_leaf, col)

    pine_tall.location = Vector((-9.5, 0, 0))
    pine_med.location = Vector((-1.5, 0, 0))
    birch.location = Vector((6.5, 0, 0))
    tuft.location = Vector((12.8, 0, 0))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_foliage_kit.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.render_preview(
        cam_pos=(2.5, -28.0, 9.0),
        target_pos=(1.5, 0.0, 6.8),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_foliage_kit.png"),
        lens=36,
        res=(1024, 680),
        bg_color=(0.38, 0.52, 0.66),
        key_strength=1.9,
        fill_strength=0.9,
        rim_strength=1.5,
        world_strength=0.68,
    )

    objs = [pine_tall, pine_med, birch, tuft]
    for o in objs:
        o.location = Vector((0, 0, 0))
    bpy.context.view_layer.update()

    glb_path = os.path.join(C.MODEL_DIR, "fjord_foliage_kit.glb")
    C.export_glb(objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


# ---------------------------------------------------------------------------
# 3. FJORD SHEEP (Standing & Grazing)
# ---------------------------------------------------------------------------

def _make_sheep(name, grazing, mat_wool, mat_dark, col):
    bm_w = bmesh.new()
    # Sculpted puffy wool fleece body (fused via REMESH + SMOOTH + DECIMATE!)
    blobs = [
        ((0.0, 0.0, 0.68), (0.31, 0.52, 0.29)),
        ((0.0, 0.22, 0.72), (0.28, 0.28, 0.27)),
        ((0.0, -0.26, 0.70), (0.27, 0.26, 0.25)),
        ((0.0, -0.52, 0.64), (0.11, 0.14, 0.12)),  # Woolly tail
    ]
    if grazing:
        blobs.append(((-0.0, 0.44, 0.52), (0.19, 0.24, 0.20)))  # Lowered woolly neck
    else:
        blobs.append(((0.0, 0.44, 0.80), (0.18, 0.21, 0.20)))

    for c, rad in blobs:
        ret = bmesh.ops.create_icosphere(bm_w, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm_w, vec=rad, verts=ret["verts"])
        bmesh.ops.transform(bm_w, matrix=Matrix.Translation(c), verts=ret["verts"])

    me_w = bpy.data.meshes.new(f"_{name}_Wool")
    bm_w.to_mesh(me_w)
    bm_w.free()
    wool = bpy.data.objects.new(f"_{name}_Wool", me_w)
    C.link_to_collection(wool, col)
    m_rem = wool.modifiers.new("Remesh", "REMESH")
    m_rem.mode = "VOXEL"
    m_rem.voxel_size = 0.036
    m_rem.use_smooth_shade = True
    m_sm = wool.modifiers.new("Smooth", "SMOOTH")
    m_sm.factor = 0.55
    m_sm.iterations = 6
    C.apply_modifiers(wool)
    m_dec = wool.modifiers.new("Decimate", "DECIMATE")
    ct = sum(len(p.vertices) - 2 for p in wool.data.polygons)
    if ct > 1200:
        m_dec.ratio = 1100.0 / ct
        C.apply_modifiers(wool)
    C.smart_uv_box(wool, scale=1.4)
    wool.data.materials.append(mat_wool)

    # Dark charcoal organic sculpted head/snout, drooping ears & 4 tapered legs seated deeply inside wool!
    bm_d = bmesh.new()
    if grazing:
        head_c = Vector((0.0, 0.56, 0.30))
        head_rot = (-1.15, 0, 0)  # tilted FORWARD/DOWN toward grass!
    else:
        head_c = Vector((0.0, 0.58, 0.84))
        head_rot = (-1.85, 0, 0)  # facing forward (+Y)

    # Rounded organic head/snout ellipsoid
    ret_hd = bmesh.ops.create_uvsphere(bm_d, u_segments=14, v_segments=10, radius=1.0)
    bmesh.ops.scale(bm_d, vec=(0.115, 0.165, 0.115), verts=ret_hd["verts"])
    m_hd = Matrix.Translation(head_c) @ Matrix.Rotation(0.32 if not grazing else 1.05, 4, "X")
    bmesh.ops.transform(bm_d, matrix=m_hd, verts=ret_hd["verts"])
    for v in ret_hd["verts"]:
        for f in v.link_faces:
            f.material_index = 0

    for s in (-1, 1):
        _add_box_bm(bm_d, (0.14, 0.055, 0.032), head_c + Vector((s * 0.13, -0.04, 0.04)), (0, s * 0.42, 0), mi=0, bev=0.010)
    # Taller legs reaching Z=0.58 well INSIDE wool belly so zero floating gap!
    for lx, ly in ((-0.14, 0.25), (0.14, 0.25), (-0.15, -0.25), (0.15, -0.25)):
        _add_cyl_bm(bm_d, 0.038, 0.052, 0.58, 10, (lx, ly, 0.29), (0, 0, 0), mi=0)

    head_obj = _finalize_bm_obj(name, bm_d, (mat_dark,), col, 2.0, smooth=True)
    bpy.ops.object.select_all(action="DESELECT")
    wool.select_set(True)
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.join()
    C.set_smooth(head_obj, True)
    return head_obj


def build_sheep():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordSheep")

    wl_a, wl_n, wl_orm = C.gen_wool_fleece(256, 351)
    mat_wool = C.make_pbr_material("SheepWoolFleece", wl_a, wl_n, wl_orm, sheen=0.45, normal_strength=0.80)
    mat_dark = C.make_pbr_material("SheepCharcoalFace", base_color=(0.14, 0.13, 0.125, 1.0), roughness=0.84)

    standing = _make_sheep("Sheep_Standing", False, mat_wool, mat_dark, col)
    grazing = _make_sheep("Sheep_Grazing", True, mat_wool, mat_dark, col)
    standing.location = Vector((-0.78, 0, 0))
    grazing.location = Vector((0.78, 0, 0))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_sheep.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.render_preview(
        cam_pos=(2.2, 2.8, 1.35),
        target_pos=(0.0, 0.0, 0.52),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_sheep.png"),
        lens=46,
        res=(900, 620),
        bg_color=(0.24, 0.34, 0.18),
        key_strength=1.9,
        fill_strength=0.95,
        rim_strength=1.6,
        world_strength=0.62,
    )

    for o in (standing, grazing):
        o.location = Vector((0, 0, 0))
    bpy.context.view_layer.update()

    glb_path = os.path.join(C.MODEL_DIR, "fjord_sheep.glb")
    C.export_glb([standing, grazing], glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats([standing, grazing])
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_all():
    return {
        "fjord_village_kit": build_village_kit(),
        "fjord_foliage_kit": build_foliage_kit(),
        "fjord_sheep": build_sheep(),
    }


if __name__ == "__main__":
    print(build_all())
