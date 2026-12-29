"""Asset 1: Hero Red Parachute Pack (pack.glb) for NO CHUTE.

Matches PDF Pages 1, 5, 6, 7, 13:
- Pure vivid red ballistic Cordura container shell (the ONLY pure red object in the world).
- Sculpted ergonomic tapered crown, contoured back lumbar cushion (+Y Blender -> -Z Three.js),
  layered main/reserve flaps, side gussets, compression straps & Delrin buckles.
- Raised stitched off-white V-chevron on outer (-Y) face (and secondary upper V emblem).
- Curved tubular webbing top grab handle with Empty `GrabAnchor`.
- Recessed circular blinking LED beacon bezel & dome with Empty `BeaconAnchor`.
- Lower metallic eyelet ring with Empty `RibbonAnchor`.
- Inner padded back channels + 4 metallic quick-lock harness D-rings.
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


def _make_beveled_box(name, size, location=(0, 0, 0), rotation=(0, 0, 0), bevel_width=0.015, bevel_segs=3, mat=None, col=None, uv_scale=2.5):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges),
        offset=bevel_width,
        segments=bevel_segs,
        profile=0.55,
        affect="EDGES",
        clamp_overlap=True,
    )
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(location)
    obj.rotation_euler = rotation
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=uv_scale)
    if mat:
        obj.data.materials.append(mat)
    return obj


def _make_main_shell(name, mat, col):
    """Sculpted ergonomic parachute container shell with tapered upper crown & curved back."""
    bm = bmesh.new()
    # Multi-station profile along Z from -0.29 to +0.29 with smooth rounded crown dome
    stations = [
        (-0.292, 0.120, 0.056, 0.008),
        (-0.270, 0.172, 0.088, 0.006),
        (-0.230, 0.204, 0.108, 0.003),
        (-0.140, 0.220, 0.118, 0.000),
        ( 0.000, 0.222, 0.120, -0.003),
        ( 0.130, 0.214, 0.114, -0.006),
        ( 0.205, 0.194, 0.104, -0.009),
        ( 0.252, 0.162, 0.088, -0.011),
        ( 0.282, 0.120, 0.068, -0.013),
        ( 0.298, 0.072, 0.042, -0.014),
    ]
    n_ring = 36
    rings = []
    for z, rx, ry, y_off in stations:
        ring = []
        for i in range(n_ring):
            ang = (i / n_ring) * 2.0 * math.pi
            ca = math.cos(ang)
            sa = math.sin(ang)
            # Superellipse (squircle) cross-section for molded soft-shell pack look
            px = math.copysign(abs(ca) ** 0.62, ca) * rx
            py = math.copysign(abs(sa) ** 0.66, sa) * ry + y_off
            # Slightly flatten & recess the inner (+Y) back face to hug the pilot's spine
            if sa > 0.0:
                py *= 0.88
                arch = (1.0 - min(1.0, abs(px) / max(rx, 0.01)) ** 2) * 0.016
                py -= arch
            # Subtle domed outer (-Y) reserve curve
            if sa < 0.0:
                py -= (1.0 - min(1.0, abs(px) / max(rx, 0.01)) ** 2) * 0.012
            ring.append(bm.verts.new((px, py, z)))
        rings.append(ring)

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for i in range(n_ring):
            j = (i + 1) % n_ring
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))

    # Cap bottom and top cleanly with slight dome center
    bot_c = bm.verts.new((0, 0.006, -0.300))
    top_c = bm.verts.new((0, -0.015, 0.308))
    for i in range(n_ring):
        j = (i + 1) % n_ring
        bm.faces.new((rings[0][j], rings[0][i], bot_c))
        bm.faces.new((rings[-1][i], rings[-1][j], top_c))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=2.2)
    obj.data.materials.append(mat)
    return obj


def _make_tube_along_points(name, pts, radius=0.016, segs=12, mat=None, col=None, cap=True):
    bm = bmesh.new()
    rings = []
    for idx, p in enumerate(pts):
        p = Vector(p)
        if idx == 0:
            tangent = (Vector(pts[1]) - p).normalized()
        elif idx == len(pts) - 1:
            tangent = (p - Vector(pts[-2])).normalized()
        else:
            tangent = (Vector(pts[idx + 1]) - Vector(pts[idx - 1])).normalized()
        ref = Vector((0, 1, 0)) if abs(tangent.y) < 0.9 else Vector((1, 0, 0))
        binorm = tangent.cross(ref).normalized()
        norm = binorm.cross(tangent).normalized()
        ring = []
        for s in range(segs):
            a = (s / segs) * 2.0 * math.pi
            co = p + (norm * math.cos(a) + binorm * math.sin(a)) * radius
            ring.append(bm.verts.new(co))
        rings.append(ring)

    for r in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((rings[r][s], rings[r][ns], rings[r + 1][ns], rings[r + 1][s]))
    if cap:
        bm.faces.new(reversed(rings[0]))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=4.0)
    if mat:
        obj.data.materials.append(mat)
    return obj


def _make_chevron(name, y_face, z_center, width, thickness, depth, mat, col, invert_v=False, facing_sign=-1.0):
    """Crisp beveled off-white V-chevron emblem overlaid on pack face."""
    bm = bmesh.new()
    sign_z = -1.0 if invert_v else 1.0
    hw = width * 0.5
    h = width * 0.42
    pts_2d = [
        (-hw, -h * 0.35 * sign_z),
        (0.0, h * 0.65 * sign_z),
        (hw, -h * 0.35 * sign_z),
        (hw - thickness * 0.85, -h * 0.35 * sign_z - thickness * 0.9 * sign_z),
        (0.0, h * 0.65 * sign_z - thickness * 1.15 * sign_z),
        (-hw + thickness * 0.85, -h * 0.35 * sign_z - thickness * 0.9 * sign_z),
    ]
    y0 = y_face
    y1 = y_face + depth * facing_sign
    front = [bm.verts.new((px, y1, z_center + pz)) for px, pz in pts_2d]
    back = [bm.verts.new((px, y0, z_center + pz)) for px, pz in pts_2d]

    # Split cleanly into left arm & right arm quads
    bm.faces.new((front[0], front[1], front[4], front[5]))
    bm.faces.new((front[1], front[2], front[3], front[4]))
    bm.faces.new((back[5], back[4], back[1], back[0]))
    bm.faces.new((back[4], back[3], back[2], back[1]))
    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new((back[i], back[j], front[j], front[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0025, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, False)
    C.smart_uv_box(obj, scale=4.0)
    obj.data.materials.append(mat)
    return obj


def _make_d_ring(name, location, rotation, radius, mat, col):
    bm = bmesh.new()
    # D-shape ring curve
    pts = []
    for i in range(11):
        a = -math.pi * 0.5 + (i / 10) * math.pi
        pts.append((math.cos(a) * radius, 0.0, math.sin(a) * radius))
    pts.append((0.0, 0.0, radius))
    pts.append((-radius * 0.25, 0.0, radius))
    pts.append((-radius * 0.25, 0.0, -radius))
    pts.append((0.0, 0.0, -radius))
    bm.free()
    obj = _make_tube_along_points(name, pts, radius=radius * 0.20, segs=8, mat=mat, col=col, cap=True)
    obj.location = Vector(location)
    obj.rotation_euler = rotation
    return obj


def _make_cylinder(name, radius, depth, segs, location, rotation, mat, col, bevel_w=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    if bevel_w > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel_w, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(location)
    obj.rotation_euler = rotation
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=4.0)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("Pack")

    # Deep pure crimson-red Cordura matching PDF Page 1/6 (lower exposure saturation)
    red_a, red_n, red_orm = C.gen_cordura_fabric((0.76, 0.028, 0.018), size=512, weave_freq=108, seam_grid=False, seed=11, rough_base=0.58)
    mat_red = C.make_pbr_material("PackCorduraRed", red_a, red_n, red_orm, coat=0.06, coat_roughness=0.35, sheen=0.18, normal_strength=0.45)

    wht_a, wht_n, wht_orm = C.gen_cordura_fabric((0.96, 0.94, 0.90), size=512, weave_freq=120, seam_grid=False, seed=19, rough_base=0.55)
    mat_white = C.make_pbr_material("PackChevronWhite", wht_a, wht_n, wht_orm, sheen=0.18, normal_strength=0.30)

    web_a, web_n, web_orm = C.gen_cordura_fabric((0.14, 0.16, 0.185), size=512, weave_freq=128, seam_grid=False, seed=29, rough_base=0.72)
    mat_web = C.make_pbr_material("PackWebbingDark", web_a, web_n, web_orm, normal_strength=0.42)

    met_a, met_n, met_orm = C.gen_aircraft_hull((0.68, 0.72, 0.76), size=256, panel_cols=2, panel_rows=2, grime=0.12, metal_base=0.92, rough_base=0.24, seed=43)
    mat_metal = C.make_pbr_material("PackHardwareMetal", met_a, met_n, met_orm, normal_strength=0.30)

    mat_beacon = C.make_pbr_material(
        "PackBeaconEmissive",
        base_color=(1.0, 0.14, 0.10, 1.0),
        roughness=0.06,
        metallic=0.04,
        coat=1.0,
        coat_roughness=0.02,
        emission_color=(1.0, 0.08, 0.05, 1.0),
        emission_strength=5.5,
    )

    objs = []

    # 1. Main sculpted soft-shell container body
    objs.append(_make_main_shell("Pack_Shell", mat_red, col))

    # Outer layered flaps (proud of shell front face, clean seam line)
    objs.append(_make_beveled_box("Pack_ReserveFlap", (0.278, 0.026, 0.195), (0, -0.118, 0.125), (0.02, 0, 0), 0.011, 3, mat_red, col))
    objs.append(_make_beveled_box("Pack_MainFlap", (0.264, 0.028, 0.252), (0, -0.119, -0.092), (-0.01, 0, 0), 0.011, 3, mat_red, col))

    # Full horizontal mid-binding seam + top binding flush with flap faces
    objs.append(_make_beveled_box("Pack_TopBinding", (0.268, 0.024, 0.018), (0, -0.121, 0.218), (0, 0, 0), 0.005, 2, mat_web, col))
    objs.append(_make_beveled_box("Pack_MidBinding", (0.282, 0.024, 0.018), (0, -0.125, 0.028), (0, 0, 0), 0.005, 2, mat_web, col))
    objs.append(_make_beveled_box("Pack_LowerBOCPouch", (0.295, 0.036, 0.068), (0, -0.112, -0.228), (-0.06, 0, 0), 0.012, 3, mat_web, col))
    objs.append(_make_cylinder("Pack_RipcordTab", 0.016, 0.048, 12, (0.155, -0.118, -0.232), (0, math.pi * 0.5, 0), mat_white, col, 0.004))

    # Side gussets proud of curved shell contour (no z-clipping!)
    for s in (-1, 1):
        objs.append(_make_beveled_box(f"Pack_Gusset_{'L' if s < 0 else 'R'}", (0.040, 0.132, 0.345), (s * 0.214, -0.004, -0.012), (0, 0, 0), 0.014, 3, mat_web, col))
        for z_pos, tag in ((0.088, "Hi"), (-0.112, "Lo")):
            objs.append(_make_beveled_box(f"Pack_CompStrap_{tag}_{'L' if s < 0 else 'R'}", (0.018, 0.160, 0.032), (s * 0.228, -0.004, z_pos), (0, 0, 0), 0.005, 2, mat_web, col))
            objs.append(_make_beveled_box(f"Pack_SideBuckle_{tag}_{'L' if s < 0 else 'R'}", (0.024, 0.050, 0.042), (s * 0.234, -0.024, z_pos), (0, 0, 0), 0.005, 2, mat_metal, col))

    # Two vertical front webbing harness-tie rails seated cleanly proud of flaps
    for s in (-1, 1):
        objs.append(_make_beveled_box(f"Pack_FrontRail_{'L' if s < 0 else 'R'}", (0.028, 0.020, 0.415), (s * 0.136, -0.124, -0.008), (0, 0, 0), 0.004, 2, mat_web, col))

    # Crisp raised off-white V-chevrons (flat sharp shading via bevel normals, centered cleanly!)
    objs.append(_make_chevron("Pack_Chevron_Main", -0.131, -0.068, 0.195, 0.036, 0.010, mat_white, col, invert_v=False, facing_sign=-1.0))
    objs.append(_make_chevron("Pack_Chevron_Sub", -0.131, -0.138, 0.138, 0.026, 0.009, mat_white, col, invert_v=False, facing_sign=-1.0))
    # Subtle smaller inner chevron centered cleanly inside lumbar channel (never overlapping pads)
    objs.append(_make_chevron("Pack_Chevron_Inner", 0.098, 0.115, 0.068, 0.014, 0.008, mat_white, col, invert_v=False, facing_sign=1.0))

    # 6. Top curved tubular webbing grab handle + stitched anchor tabs
    handle_pts = [
        (-0.104, -0.012, 0.270),
        (-0.100, -0.012, 0.318),
        (-0.068, -0.012, 0.348),
        ( 0.000, -0.012, 0.356),
        ( 0.068, -0.012, 0.348),
        ( 0.100, -0.012, 0.318),
        ( 0.104, -0.012, 0.270),
    ]
    objs.append(_make_tube_along_points("Pack_GrabHandle", handle_pts, radius=0.016, segs=14, mat=mat_web, col=col))
    for s in (-1, 1):
        objs.append(_make_beveled_box(f"Pack_HandleTab_{'L' if s < 0 else 'R'}", (0.040, 0.044, 0.036), (s * 0.102, -0.012, 0.272), (0, 0, 0), 0.006, 2, mat_web, col))
        objs.append(_make_cylinder(f"Pack_HandleRivet_{'L' if s < 0 else 'R'}", 0.009, 0.050, 12, (s * 0.102, -0.012, 0.274), (math.pi * 0.5, 0, 0), mat_metal, col, 0.002))

    # 7. Recessed circular LED Beacon Assembly on upper reserve flap (-Y outer face)
    objs.append(_make_cylinder("Pack_BeaconBezel", 0.034, 0.022, 24, (0, -0.128, 0.128), (math.pi * 0.5, 0, 0), mat_metal, col, 0.004))
    bm_dome = bmesh.new()
    bmesh.ops.create_uvsphere(bm_dome, u_segments=20, v_segments=12, radius=0.024)
    for v in list(bm_dome.verts):
        if v.co.y > 0.002:
            v.co.y = 0.002
    me_dome = bpy.data.meshes.new("Pack_BeaconDome")
    bm_dome.to_mesh(me_dome)
    bm_dome.free()
    dome = bpy.data.objects.new("Pack_BeaconDome", me_dome)
    dome.location = Vector((0, -0.135, 0.128))
    C.link_to_collection(dome, col)
    C.set_smooth(dome, True)
    C.smart_uv_box(dome, scale=4.0)
    dome.data.materials.append(mat_beacon)
    objs.append(dome)

    # 8. Lower metallic grommet/eyelet ring for trailing ribbon attachment
    bm_ring = bmesh.new()
    segs_maj, segs_min = 18, 10
    r_maj, r_min = 0.022, 0.0055
    for i in range(segs_maj):
        a = (i / segs_maj) * 2 * math.pi
        for j in range(segs_min):
            b = (j / segs_min) * 2 * math.pi
            px = (r_maj + r_min * math.cos(b)) * math.cos(a)
            py = r_min * math.sin(b)
            pz = (r_maj + r_min * math.cos(b)) * math.sin(a)
            bm_ring.verts.new((px, py, pz))
    bm_ring.verts.ensure_lookup_table()
    for i in range(segs_maj):
        ni = (i + 1) % segs_maj
        for j in range(segs_min):
            nj = (j + 1) % segs_min
            bm_ring.faces.new((
                bm_ring.verts[i * segs_min + j],
                bm_ring.verts[ni * segs_min + j],
                bm_ring.verts[ni * segs_min + nj],
                bm_ring.verts[i * segs_min + nj],
            ))
    me_ring = bpy.data.meshes.new("Pack_RibbonEyelet")
    bm_ring.to_mesh(me_ring)
    bm_ring.free()
    eyelet = bpy.data.objects.new("Pack_RibbonEyelet", me_ring)
    eyelet.location = Vector((0.155, -0.092, -0.258))
    eyelet.rotation_euler = (0.35, 0.45, 0.2)
    C.link_to_collection(eyelet, col)
    C.set_smooth(eyelet, True)
    C.smart_uv_box(eyelet, scale=6.0)
    eyelet.data.materials.append(mat_metal)
    objs.append(eyelet)

    # 9. Inner (+Y) contoured padded lumbar channels & 4 quick-lock metallic D-rings (flush straps!)
    for s in (-1, 1):
        objs.append(_make_beveled_box(f"Pack_BackPad_{'L' if s < 0 else 'R'}", (0.118, 0.032, 0.415), (s * 0.096, 0.092, -0.022), (0, 0, 0), 0.014, 3, mat_web, col))
        for z_pos, tag in ((0.16, "Top"), (-0.17, "Bot")):
            objs.append(_make_d_ring(f"Pack_DRing_{tag}_{'L' if s < 0 else 'R'}", (s * 0.130, 0.112, z_pos), (math.pi * 0.5, 0, math.pi * 0.5 if s > 0 else -math.pi * 0.5), 0.022, mat_metal, col))
        objs.append(_make_beveled_box(f"Pack_RiserStrap_{'L' if s < 0 else 'R'}", (0.042, 0.018, 0.16), (s * 0.118, 0.078, 0.145), (-0.32, 0, 0), 0.005, 2, mat_web, col))

    # Empty anchors for Three.js IK & FX
    grab_anchor = C.add_empty("GrabAnchor", (0.0, -0.012, 0.356), size=0.08, col=col)
    beacon_anchor = C.add_empty("BeaconAnchor", (0.0, -0.156, 0.128), size=0.06, col=col)
    ribbon_anchor = C.add_empty("RibbonAnchor", (0.165, -0.098, -0.278), size=0.06, col=col)
    export_objs = objs + [grab_anchor, beacon_anchor, ribbon_anchor]

    # Save .blend and export .glb
    blend_path = os.path.join(C.BLEND_DIR, "pack.blend")
    glb_path = os.path.join(C.MODEL_DIR, "pack.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(export_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    # Verification renders
    C.render_preview(
        cam_pos=(0.68, -0.92, 0.38),
        target_pos=(0.0, -0.02, 0.02),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_pack_front.png"),
        lens=52,
        res=(800, 680),
        bg_color=(0.08, 0.11, 0.16),
        key_strength=1.8,
        fill_strength=0.8,
        rim_strength=2.4,
        world_strength=0.42,
    )
    C.render_preview(
        cam_pos=(-0.72, 0.88, 0.36),
        target_pos=(0.0, 0.02, 0.02),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_pack_back.png"),
        lens=52,
        res=(800, 680),
        bg_color=(0.08, 0.11, 0.16),
        key_strength=1.8,
        fill_strength=0.8,
        rim_strength=2.4,
        world_strength=0.42,
    )

    stats = C.collect_mesh_stats(export_objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
