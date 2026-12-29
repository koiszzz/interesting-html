"""Assets 4 & 5: Exit Cargo Plane Interior (exit_plane.glb) & Twin-Prop Pickup Plane (pickup_plane.glb).

1. exit_plane.glb (PDF Pages 1 & 5 row 01):
   - Floor top at Z = 0, open rear ramp doorway facing +Y (Blender) -> -Z (Three.js) at Y = +2.0 m.
   - Interior depth 6.2 m (Y = -4.2 .. +2.0), width ~4.6 m, height ~3.45 m.
   - Curved rounded-corner cargo fuselage shell + 5 heavy chamfered bulkhead ribs & longitudinal stringers.
   - Diagonal hydraulic ramp actuator struts (olive cylinder + chrome inner piston rod + clevis brackets).
   - Iconic vertical caged GREEN EXIT LAMPS (3 stacked ribbed glowing green glass segments).
   - Warm recessed ceiling light strips, overhead curved cable/hydraulic conduit bundles across door arch.
   - Ribbed diamond-plate cargo floor, tie-down tracks, beveled rear lip, scuffed yellow-black hazard strip.
   - Strapped military/aviation cargo crates with recessed panels & latches along left & right walls.

2. pickup_plane.glb (PDF Page 15):
   - High-wing twin-turboprop utility plane (Twin Otter / Skyvan silhouette).
   - Tapered aerodynamic fuselage (~11 m long, nose pointing +Y -> -Z Three.js), cockpit windshield & cabin windows.
   - Upswept rear cargo tail with Empty `HookAnchor`.
   - High-mounted tapered airfoil wing (~15.5 m span) with diagonal wing struts.
   - Twin under-wing engine nacelles, exhaust stacks, spinners, child propeller discs `Prop_L` & `Prop_R`.
   - Swept vertical stabilizer with dorsal fillet, horizontal tailplane, fixed tricycle landing gear.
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


def _make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bev=0.012, segs=2, mat=None, col=None, uv_scale=0.6):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bev > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, segments=segs, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(loc)
    obj.rotation_euler = rot
    C.link_to_collection(obj, col)
    C.set_smooth(obj, bev > 0)
    C.smart_uv_box(obj, scale=uv_scale)
    if mat:
        obj.data.materials.append(mat)
    return obj


def _make_cyl(name, r1, r2, depth, segs, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, col=None, uv_scale=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(loc)
    obj.rotation_euler = rot
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=uv_scale)
    if mat:
        obj.data.materials.append(mat)
    return obj


def _make_arch_rib(name, y_pos, width, height, corner_r, thick, depth, mat, col):
    """U-shaped rounded-corner interior fuselage bulkhead rib (open downward at floor Z=0)."""
    bm = bmesh.new()
    hw = width * 0.5
    pts = [(-hw, 0.0), (-hw, height - corner_r)]
    for i in range(7):
        a = math.pi - (i / 6) * (math.pi * 0.5)
        pts.append((-(hw - corner_r) + math.cos(a) * corner_r, (height - corner_r) + math.sin(a) * corner_r))
    for i in range(7):
        a = (math.pi * 0.5) - (i / 6) * (math.pi * 0.5)
        pts.append(((hw - corner_r) + math.cos(a) * corner_r, (height - corner_r) + math.sin(a) * corner_r))
    pts.append((hw, 0.0))

    rings = []
    hd = depth * 0.5
    for idx, (px, pz) in enumerate(pts):
        if idx == 0:
            t = Vector((pts[1][0] - px, 0, pts[1][1] - pz)).normalized()
        elif idx == len(pts) - 1:
            t = Vector((px - pts[-2][0], 0, pz - pts[-2][1])).normalized()
        else:
            t = Vector((pts[idx + 1][0] - pts[idx - 1][0], 0, pts[idx + 1][1] - pts[idx - 1][1])).normalized()
        # Inward normal pointing toward cabin center (0, 0, height*0.45)
        n_in = Vector((t.z, 0, -t.x)).normalized()
        v0 = bm.verts.new((px, y_pos - hd, pz))
        v1 = bm.verts.new((px, y_pos + hd, pz))
        v2 = bm.verts.new((px + n_in.x * thick, y_pos + hd, pz + n_in.z * thick))
        v3 = bm.verts.new((px + n_in.x * thick, y_pos - hd, pz + n_in.z * thick))
        rings.append((v0, v1, v2, v3))

    for i in range(len(rings) - 1):
        a0, a1, a2, a3 = rings[i]
        b0, b1, b2, b3 = rings[i + 1]
        bm.faces.new((a0, b0, b1, a1))
        bm.faces.new((a1, b1, b2, a2))
        bm.faces.new((a2, b2, b3, a3))
        bm.faces.new((a3, b3, b0, a0))
    bm.faces.new((rings[0][0], rings[0][1], rings[0][2], rings[0][3]))
    bm.faces.new((rings[-1][3], rings[-1][2], rings[-1][1], rings[-1][0]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, False)
    C.smart_uv_box(obj, scale=0.45)
    obj.data.materials.append(mat)
    return obj


def _make_tube(name, pts, radius, segs, mat, col):
    bm = bmesh.new()
    rings = []
    for idx, p in enumerate(pts):
        pv = Vector(p)
        if idx == 0:
            t = (Vector(pts[1]) - pv).normalized()
        elif idx == len(pts) - 1:
            t = (pv - Vector(pts[-2])).normalized()
        else:
            t = (Vector(pts[idx + 1]) - Vector(pts[idx - 1])).normalized()
        u, v = (t.cross(Vector((0, 0, 1))) if abs(t.z) < 0.9 else t.cross(Vector((1, 0, 0)))).normalized(), None
        v = t.cross(u).normalized()
        rings.append([bm.verts.new(pv + (u * math.cos(i / segs * 2 * math.pi) + v * math.sin(i / segs * 2 * math.pi)) * radius) for i in range(segs)])
    for r in range(len(rings) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]))
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=1.5)
    obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------------------
# ASSET 4: EXIT CARGO PLANE INTERIOR
# ---------------------------------------------------------------------------

def build_exit_plane():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("ExitPlane")

    hull_a, hull_n, hull_orm = C.gen_aircraft_hull((0.35, 0.34, 0.29), size=512, panel_cols=4, panel_rows=4, grime=0.30, metal_base=0.45, rough_base=0.52, seed=101)
    mat_hull = C.make_pbr_material("ExitHullOlive", hull_a, hull_n, hull_orm, normal_strength=0.65, double_sided=True)

    rib_a, rib_n, rib_orm = C.gen_aircraft_hull((0.46, 0.43, 0.36), size=512, panel_cols=3, panel_rows=3, grime=0.22, metal_base=0.40, rough_base=0.56, seed=107)
    mat_rib = C.make_pbr_material("ExitRibTan", rib_a, rib_n, rib_orm, normal_strength=0.55)

    fl_a, fl_n, fl_orm = C.gen_diamond_plate((0.18, 0.19, 0.20), size=512, seed=113)
    mat_floor = C.make_pbr_material("ExitDeckFloor", fl_a, fl_n, fl_orm, normal_strength=0.72)

    hz_a, hz_n, hz_orm = C.gen_hazard_stripes(size=512, seed=127)
    mat_hazard = C.make_pbr_material("ExitHazardStrip", hz_a, hz_n, hz_orm, normal_strength=0.45)

    cr_a, cr_n, cr_orm = C.gen_aircraft_hull((0.26, 0.28, 0.24), size=256, panel_cols=2, panel_rows=2, grime=0.34, metal_base=0.22, rough_base=0.68, seed=131)
    mat_crate = C.make_pbr_material("ExitCargoCrate", cr_a, cr_n, cr_orm, normal_strength=0.50)

    dk_a, dk_n, dk_orm = C.gen_aircraft_hull((0.14, 0.15, 0.17), size=256, panel_cols=2, panel_rows=2, grime=0.15, metal_base=0.78, rough_base=0.36, seed=137)
    mat_dark = C.make_pbr_material("ExitDarkMetal", dk_a, dk_n, dk_orm, normal_strength=0.35)

    mat_chrome = C.make_pbr_material("ExitChromeRod", base_color=(0.82, 0.85, 0.88, 1.0), roughness=0.14, metallic=0.96)
    mat_green = C.make_pbr_material(
        "ExitLampGreen",
        base_color=(0.35, 1.0, 0.62, 1.0),
        roughness=0.12,
        metallic=0.0,
        emission_color=(0.18, 1.0, 0.54, 1.0),
        emission_strength=9.0,
    )
    mat_warm = C.make_pbr_material(
        "CabinLampWarm",
        base_color=(1.0, 0.92, 0.78, 1.0),
        roughness=0.20,
        metallic=0.0,
        emission_color=(1.0, 0.86, 0.62, 1.0),
        emission_strength=6.5,
    )

    objs = []

    # 1. Cargo floor (top surface EXACTLY at Z = 0.0, open edge at Y = +2.05)
    objs.append(_make_box("Exit_Floor", (5.4, 6.4, 0.24), (0.0, -1.15, -0.12), bev=0.015, mat=mat_floor, col=col, uv_scale=0.6))

    # Recessed steel roller/tie-down tracks running lengthwise down the ramp deck
    for tx in (-1.25, -0.58, 0.58, 1.25):
        objs.append(_make_box(f"Exit_Track_{tx:.2f}", (0.14, 5.8, 0.024), (tx, -1.05, 0.004), bev=0.004, mat=mat_dark, col=col))

    # Clean raised scuffed yellow-black hazard threshold strip right at open exit lip (Y = +1.76)
    bm_hz = bmesh.new()
    uv_hz = bm_hz.loops.layers.uv.verify()
    v0 = bm_hz.verts.new((-2.25, 1.48, 0.012))
    v1 = bm_hz.verts.new((2.25, 1.48, 0.012))
    v2 = bm_hz.verts.new((2.25, 2.02, 0.012))
    v3 = bm_hz.verts.new((-2.25, 2.02, 0.012))
    f_hz = bm_hz.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(f_hz.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv_hz].uv = uv
    me_hz = bpy.data.meshes.new("Exit_HazardStrip")
    bm_hz.to_mesh(me_hz)
    bm_hz.free()
    hz = bpy.data.objects.new("Exit_HazardStrip", me_hz)
    C.link_to_collection(hz, col)
    hz.data.materials.append(mat_hazard)
    objs.append(hz)
    objs.append(_make_box("Exit_RearLip", (4.85, 0.14, 0.24), (0.0, 2.06, -0.115), bev=0.012, mat=mat_dark, col=col))

    # 2. Curved rounded-arch cargo fuselage shell (encloses left, right & ceiling, open at +Y)
    objs.append(_make_arch_rib("Exit_Shell", -1.10, 5.20, 3.62, 0.92, 0.22, 6.26, mat_hull, col))

    # 5 heavy chamfered interior bulkhead ribs & longitudinal wall stringers
    for idx, ry in enumerate((-3.75, -2.35, -0.95, 0.45, 1.88)):
        thick = 0.26 if idx == 4 else 0.18
        depth = 0.30 if idx == 4 else 0.18
        objs.append(_make_arch_rib(f"Exit_Rib_{idx}", ry, 4.96, 3.48, 0.86, thick, depth, mat_rib, col))

    for s in (-1, 1):
        for sz in (0.95, 1.65, 2.35):
            objs.append(_make_box(f"Exit_Stringer_{s}_{sz:.1f}", (0.10, 6.1, 0.10), (s * 2.34, -1.05, sz), bev=0.01, mat=mat_rib, col=col))

    # 3. Diagonal hydraulic ramp actuator struts (left & right framing door!)
    for s, tag in ((-1, "L"), (1, "R")):
        p_bot = Vector((s * 1.92, 1.25, 0.08))
        p_top = Vector((s * 2.18, 1.72, 2.68))
        mid_p = p_bot.lerp(p_top, 0.48)
        d = (p_top - p_bot).normalized()
        rot = d.to_track_quat("Z", "X").to_euler()
        objs.append(_make_cyl(f"Exit_HydCyl_{tag}", 0.085, 0.085, (mid_p - p_bot).length + 0.12, 14, (p_bot + mid_p) * 0.5, rot, mat_crate, col))
        objs.append(_make_cyl(f"Exit_HydRod_{tag}", 0.042, 0.042, (p_top - mid_p).length + 0.06, 12, (mid_p + p_top) * 0.5, rot, mat_chrome, col))
        objs.append(_make_box(f"Exit_HydBracketBot_{tag}", (0.20, 0.24, 0.18), p_bot, bev=0.01, mat=mat_dark, col=col))
        objs.append(_make_box(f"Exit_HydBracketTop_{tag}", (0.20, 0.22, 0.18), p_top, bev=0.01, mat=mat_dark, col=col))

        # 4. Iconic vertical caged GREEN EXIT LAMPS (3 stacked glowing glass segments rotated cleanly INWARD!)
        lx, ly, lz = s * 1.98, 1.56, 1.56
        objs.append(_make_box(f"Exit_LampBack_{tag}", (0.20, 0.24, 0.78), (lx + s * 0.08, ly, lz), bev=0.015, mat=mat_dark, col=col))
        for seg_i, z_off in enumerate((-0.21, 0.0, 0.21)):
            # Glowing green cylinders face inward & slightly toward camera so they shine vividly!
            objs.append(_make_cyl(f"Exit_LampGlow_{tag}_{seg_i}", 0.095, 0.095, 0.165, 16, (lx - s * 0.04, ly - 0.06, lz + z_off), (0, 0, 0), mat_green, col))
        # Protective horizontal cage rings framing glowing green lenses
        for z_off in (-0.31, -0.105, 0.105, 0.31):
            objs.append(_make_box(f"Exit_LampCage_{tag}_{z_off:.2f}", (0.22, 0.24, 0.022), (lx - s * 0.02, ly - 0.04, lz + z_off), bev=0.004, mat=mat_dark, col=col))

        # 5. Recessed warm overhead cabin light strips
        for wy in (-2.4, -0.25, 1.15):
            objs.append(_make_box(f"Exit_CeilHousing_{tag}_{wy:.1f}", (0.24, 0.72, 0.09), (s * 1.18, wy, 3.24), bev=0.01, mat=mat_dark, col=col))
            objs.append(_make_box(f"Exit_CeilGlow_{tag}_{wy:.1f}", (0.16, 0.62, 0.04), (s * 1.18, wy, 3.19), bev=0.006, mat=mat_warm, col=col))

        # 6. Strapped military/aviation cargo crates along left & right walls
        objs.append(_make_box(f"Exit_CrateA_{tag}", (0.76, 1.38, 0.56), (s * 1.92, 0.35, 0.28), bev=0.022, mat=mat_crate, col=col))
        objs.append(_make_box(f"Exit_CrateB_{tag}", (0.72, 1.24, 0.64), (s * 1.94, -1.25, 0.32), bev=0.022, mat=mat_crate, col=col))
        # Tie-down straps over crates
        for sy in (0.05, 0.65, -0.95, -1.55):
            cz = 0.29 if sy > -0.5 else 0.33
            objs.append(_make_box(f"Exit_Strap_{tag}_{sy:.2f}", (0.79, 0.055, cz * 2.0), (s * 1.92, sy, cz), bev=0.005, mat=mat_dark, col=col))

    # 7. Curved overhead hydraulic/cable conduit pipes across top doorway arch
    for z_off, rad in ((3.16, 0.036), (3.08, 0.024)):
        pts = [
            (-1.95, 1.62, z_off - 0.32),
            (-1.25, 1.62, z_off),
            (0.0, 1.62, z_off + 0.06),
            (1.25, 1.62, z_off),
            (1.95, 1.62, z_off - 0.32),
        ]
        objs.append(_make_tube(f"Exit_Conduit_{z_off:.2f}", pts, rad, 10, mat_dark, col))

    # Rear bulkhead closing far interior wall behind camera (-Y = -4.15)
    objs.append(_make_box("Exit_BackWall", (5.2, 0.22, 3.62), (0.0, -4.18, 1.81), bev=0.015, mat=mat_hull, col=col))

    # Empty ramp exit marker
    exit_anchor = C.add_empty("ExitThresholdAnchor", (0.0, 1.78, 0.02), size=0.16, col=col)
    export_objs = objs + [exit_anchor]

    blend_path = os.path.join(C.BLEND_DIR, "exit_plane.blend")
    glb_path = os.path.join(C.MODEL_DIR, "exit_plane.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(export_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    # Preview framing matching PDF Page 1 & Page 5 row 01 (looking out open ramp door!)
    C.render_preview(
        cam_pos=(0.0, -2.85, 1.72),
        target_pos=(0.0, 2.2, 1.38),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_exit_plane.png"),
        lens=24,
        res=(1024, 680),
        bg_color=(0.56, 0.72, 0.88),
        world_strength=1.15,
        extra_lights=[
            ("_CabWarm", (0.0, 0.2, 2.95), 0.75, (1.0, 0.86, 0.65), 1.6),
            ("_GreenL", (-1.65, 1.45, 1.55), 0.45, (0.28, 1.0, 0.56), 0.6),
            ("_GreenR", (1.65, 1.45, 1.55), 0.45, (0.28, 1.0, 0.56), 0.6),
            ("_SkyBounce", (0.0, 4.5, 1.8), 1.45, (0.85, 0.92, 1.0), 2.8),
        ],
    )

    stats = C.collect_mesh_stats(export_objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


# ---------------------------------------------------------------------------
# ASSET 5: TWIN-PROP PICKUP PLANE (Twin Otter / Skyvan Utility Silhouette)
# ---------------------------------------------------------------------------

def build_pickup_plane():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("PickupPlane")

    body_a, body_n, body_orm = C.gen_aircraft_hull((0.86, 0.84, 0.78), size=512, panel_cols=4, panel_rows=4, grime=0.14, metal_base=0.28, rough_base=0.38, seed=201)
    mat_body = C.make_pbr_material("PickupCreamHull", body_a, body_n, body_orm, coat=0.35, coat_roughness=0.18, normal_strength=0.40)

    navy_a, navy_n, navy_orm = C.gen_aircraft_hull((0.12, 0.22, 0.34), size=512, panel_cols=4, panel_rows=4, grime=0.12, metal_base=0.34, rough_base=0.34, seed=211)
    mat_navy = C.make_pbr_material("PickupSlateNavy", navy_a, navy_n, navy_orm, coat=0.40, coat_roughness=0.16, normal_strength=0.38)

    gold_a, gold_n, gold_orm = C.gen_aircraft_hull((0.88, 0.58, 0.16), size=256, panel_cols=2, panel_rows=2, grime=0.08, metal_base=0.30, rough_base=0.32, seed=223)
    mat_gold = C.make_pbr_material("PickupAmberStripe", gold_a, gold_n, gold_orm, coat=0.45, coat_roughness=0.14, normal_strength=0.25)

    mat_glass = C.make_pbr_material("PickupGlass", base_color=(0.06, 0.12, 0.18, 1.0), roughness=0.06, metallic=0.88, coat=1.0, coat_roughness=0.02)
    mat_dark = C.make_pbr_material("PickupDarkMetal", base_color=(0.12, 0.14, 0.16, 1.0), roughness=0.48, metallic=0.72)
    mat_rubber = C.make_pbr_material("PickupTire", base_color=(0.08, 0.08, 0.09, 1.0), roughness=0.88, metallic=0.02)

    prop_rgba = C.gen_prop_blur(256)
    mat_prop = C.make_pbr_material("PickupPropDisc", albedo_arr=prop_rgba, roughness=0.5, metallic=0.1, double_sided=True, alpha_blend=True)

    objs = []

    # 1. Sculpted multi-station tapered aerodynamic fuselage (nose pointing +Y -> -Z Three.js)
    stations = [
        (-5.60, 0.34, 0.32, 0.58),  # Tail cone
        (-4.20, 0.62, 0.58, 0.34),  # Upswept rear cargo ramp belly
        (-2.20, 0.90, 0.92, 0.08),
        ( 0.00, 0.96, 1.00, 0.00),  # Mid cabin
        ( 2.20, 0.94, 0.98, 0.00),
        ( 3.20, 0.86, 0.84, -0.06), # Cockpit brow taper
        ( 4.10, 0.72, 0.62, -0.22), # Windshield drop
        ( 5.05, 0.50, 0.44, -0.32), # Nose radome
        ( 5.65, 0.22, 0.20, -0.36), # Nose tip
    ]
    bm_f = bmesh.new()
    n_ring = 28
    rings = []
    for y, rx, rz, z_off in stations:
        ring = []
        for i in range(n_ring):
            a = (i / n_ring) * 2.0 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            px = math.copysign(abs(ca) ** 0.76, ca) * rx
            pz = math.copysign(abs(sa) ** 0.74, sa) * rz + z_off
            ring.append(bm_f.verts.new((px, y, pz)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for i in range(n_ring):
            j = (i + 1) % n_ring
            bm_f.faces.new((rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]))
    c_tail = bm_f.verts.new((0, -5.75, 0.62))
    c_nose = bm_f.verts.new((0, 5.82, -0.38))
    for i in range(n_ring):
        j = (i + 1) % n_ring
        bm_f.faces.new((rings[0][j], rings[0][i], c_tail))
        bm_f.faces.new((rings[-1][i], rings[-1][j], c_nose))
    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    me_f = bpy.data.meshes.new("Pickup_Fuselage")
    bm_f.to_mesh(me_f)
    bm_f.free()
    fuse = bpy.data.objects.new("Pickup_Fuselage", me_f)
    C.link_to_collection(fuse, col)
    C.set_smooth(fuse, True)
    C.smart_uv_box(fuse, scale=0.28)
    fuse.data.materials.append(mat_body)
    fuse.data.materials.append(mat_navy)
    fuse.data.materials.append(mat_gold)
    fuse.data.materials.append(mat_glass)
    for p in fuse.data.polygons:
        c = p.center
        if c.y > 4.85:
            p.material_index = 1  # Navy nose cone
        elif -0.10 < c.z < 0.08 and c.y > -4.6 and c.y < 3.8:
            p.material_index = 2  # Amber livery stripe
        elif c.z < -0.10 and c.y > -4.5 and c.y < 3.8:
            p.material_index = 1  # Navy belly
        elif 2.95 < c.y < 4.10 and c.z > 0.14:
            p.material_index = 3  # Cockpit windshield wrap
    objs.append(fuse)

    # Recessed cabin side windows
    for s in (-1, 1):
        for wy in (-1.2, -0.2, 0.8, 1.8):
            objs.append(_make_box(f"Pickup_Win_{s}_{wy:.1f}", (0.06, 0.56, 0.40), (s * 0.94, wy, 0.28), bev=0.04, mat=mat_glass, col=col))

    # 2. High-mounted cambered tapered airfoil wing (15.4 m span!)
    bm_w = bmesh.new()
    span_stations = [
        (-7.70, 0.65, 1.05, 0.14),
        (-3.20, 0.98, 1.00, 0.22),
        ( 0.00, 1.06, 0.98, 0.25),
        ( 3.20, 0.98, 1.00, 0.22),
        ( 7.70, 0.65, 1.05, 0.14),
    ]
    w_rings = []
    for x, hc, wz, ht in span_stations:
        ring = []
        n_af = 18
        for i in range(n_af):
            a = (i / n_af) * 2.0 * math.pi
            # NACA airfoil chordwise param (y forward = +Y)
            y_norm = math.cos(a) * 0.5 + 0.5  # 0=trailing, 1=leading
            t = 1.0 - y_norm
            py = (y_norm - 0.5) * (hc * 2.0) + 0.35
            sign = 1.0 if a <= math.pi else -1.0
            thick = ht * (1.4 * math.sqrt(max(0.0, t)) - 0.6 * t - 0.5 * t * t)
            camber = 0.05 * math.sin(t * math.pi)
            ring.append(bm_w.verts.new((x, py, wz + camber + sign * thick)))
        w_rings.append(ring)
    for r in range(len(w_rings) - 1):
        for i in range(18):
            j = (i + 1) % 18
            bm_w.faces.new((w_rings[r][i], w_rings[r][j], w_rings[r + 1][j], w_rings[r + 1][i]))
    bm_w.faces.new(reversed(w_rings[0]))
    bm_w.faces.new(w_rings[-1])
    bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
    me_w = bpy.data.meshes.new("Pickup_MainWing")
    bm_w.to_mesh(me_w)
    bm_w.free()
    wing = bpy.data.objects.new("Pickup_MainWing", me_w)
    C.link_to_collection(wing, col)
    C.set_smooth(wing, True)
    C.smart_uv_box(wing, scale=0.25)
    wing.data.materials.append(mat_body)
    wing.data.materials.append(mat_gold)
    for p in wing.data.polygons:
        if abs(p.center.x) > 6.8:
            p.material_index = 1  # High-vis amber wingtips
    objs.append(wing)

    # Flip nose-cone orientation so wider base sits flush on nacelle and sharp point leads forward (+Y)
    for s, tag in ((-1, "L"), (1, "R")):
        # Wing strut from lower fuselage to mid-wing
        p0 = Vector((s * 0.88, 0.25, -0.72))
        p1 = Vector((s * 3.85, 0.35, 0.96))
        rot_st = (p1 - p0).normalized().to_track_quat("Z", "X").to_euler()
        objs.append(_make_cyl(f"Pickup_WingStrut_{tag}", 0.055, 0.048, (p1 - p0).length, 10, (p0 + p1) * 0.5, rot_st, mat_navy, col))

        # Streamlined turboprop nacelle
        objs.append(_make_cyl(f"Pickup_Nacelle_{tag}", 0.36, 0.42, 2.35, 18, (s * 3.15, 0.72, 0.72), (math.pi * 0.5, 0, 0), mat_navy, col))
        # Spinner: wider base r1=0.33 against nacelle (+Y=1.90), pointed tip r2=0.06 leading forward (+Y=2.55)
        objs.append(_make_cyl(f"Pickup_Spinner_{tag}", 0.33, 0.06, 0.65, 18, (s * 3.15, 2.22, 0.72), (-math.pi * 0.5, 0, 0), mat_gold, col))
        objs.append(_make_cyl(f"Pickup_Exhaust_{tag}", 0.09, 0.07, 0.42, 10, (s * 3.15 + s * 0.32, 1.35, 0.65), (0, s * math.pi * 0.35, 0), mat_dark, col))

        # Alpha-blended spinning propeller disc mesh (`Prop_L`, `Prop_R`)
        bm_p = bmesh.new()
        uv_p = bm_p.loops.layers.uv.verify()
        segs = 28
        c_v = bm_p.verts.new((0, 0, 0))
        ring = [bm_p.verts.new((math.cos(i / segs * 2 * math.pi) * 1.24, 0, math.sin(i / segs * 2 * math.pi) * 1.24)) for i in range(segs)]
        for i in range(segs):
            j = (i + 1) % segs
            f = bm_p.faces.new((c_v, ring[i], ring[j]))
            ai = i / segs * 2 * math.pi
            aj = j / segs * 2 * math.pi
            for loop, uv in zip(f.loops, ((0.5, 0.5), (0.5 + math.cos(ai) * 0.5, 0.5 + math.sin(ai) * 0.5), (0.5 + math.cos(aj) * 0.5, 0.5 + math.sin(aj) * 0.5))):
                loop[uv_p].uv = uv
        me_p = bpy.data.meshes.new(f"Prop_{tag}")
        bm_p.to_mesh(me_p)
        bm_p.free()
        prop = bpy.data.objects.new(f"Prop_{tag}", me_p)
        prop.location = Vector((s * 3.15, 2.08, 0.72))
        C.link_to_collection(prop, col)
        prop.data.materials.append(mat_prop)
        objs.append(prop)

    # 3. Swept vertical stabilizer & horizontal tailplane
    objs.append(_make_box("Pickup_VTail", (0.18, 1.95, 2.55), (0.0, -4.75, 1.85), (-0.28, 0, 0), bev=0.05, mat=mat_navy, col=col))
    objs.append(_make_box("Pickup_VTailCap", (0.20, 1.35, 0.42), (0.0, -5.05, 3.02), (-0.12, 0, 0), bev=0.04, mat=mat_gold, col=col))
    objs.append(_make_box("Pickup_HTail", (5.20, 1.22, 0.16), (0.0, -4.85, 0.85), bev=0.04, mat=mat_body, col=col))

    # 4. Fixed tricycle landing gear with wheel fairings
    for gx, gy, gz, tag in ((0.0, 3.85, -1.18, "Nose"), (-1.45, 0.25, -1.18, "MainL"), (1.45, 0.25, -1.18, "MainR")):
        sx = 0.0 if tag == "Nose" else (gx * 0.62)
        p_top = Vector((sx, gy, -0.58))
        p_bot = Vector((gx, gy, gz))
        rot_g = (p_bot - p_top).normalized().to_track_quat("Z", "X").to_euler()
        objs.append(_make_cyl(f"Pickup_GearLeg_{tag}", 0.05, 0.045, (p_bot - p_top).length, 10, (p_top + p_bot) * 0.5, rot_g, mat_dark, col))
        objs.append(_make_cyl(f"Pickup_Wheel_{tag}", 0.28, 0.28, 0.18, 16, p_bot, (0, math.pi * 0.5, 0), mat_rubber, col))

    # Empty HookAnchor under tail ramp for skyhook pickup cable!
    hook_anchor = C.add_empty("HookAnchor", (0.0, -4.45, 0.12), size=0.25, col=col)
    export_objs = objs + [hook_anchor]

    blend_path = os.path.join(C.BLEND_DIR, "pickup_plane.blend")
    glb_path = os.path.join(C.MODEL_DIR, "pickup_plane.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(export_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    # Low-angle 3/4 flight framing showing FULL wingspan cleanly inside frame!
    C.render_preview(
        cam_pos=(12.2, 13.5, -3.5),
        target_pos=(0.0, -0.2, 0.55),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_pickup_plane.png"),
        lens=36,
        res=(960, 680),
        bg_color=(0.34, 0.50, 0.68),
        key_strength=1.8,
        fill_strength=0.9,
        rim_strength=1.8,
        world_strength=0.68,
    )

    stats = C.collect_mesh_stats(export_objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_both():
    return {
        "exit_plane": build_exit_plane(),
        "pickup_plane": build_pickup_plane(),
    }


if __name__ == "__main__":
    print(build_both())
