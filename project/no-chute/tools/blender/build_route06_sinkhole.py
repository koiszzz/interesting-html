"""Batch 3 / Route 06: The Sinkhole modular 3D asset pack (sinkhole_kit.glb).

Exports (all centered at origin with ground pivot at Z=0 Blender -> Y=0 Three.js):
  - Sinkhole_Palm        (~10.5 m tall curved ringed coconut palm + 11 arched fronds + coconuts)
  - Sinkhole_JungleTree  (~16 m tall buttressed tropical rainforest canopy tree)
  - Sinkhole_Bird        (~2.8 m wingspan sculpted gliding white tropical seabird, forward +Y -> -Z)
  - Sinkhole_RockRim     (~36 W x 24 H x 24 D m overhanging mossy limestone rim boulder + hanging vines)
Strict rule: ZERO pure red anywhere (emerald/moss/limestone/ivory only!).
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


def _add_cyl_chain(bm, pts, radii, segs=7, mi=0):
    rings = []
    for i, (pt, rad) in enumerate(zip(pts, radii)):
        p = Vector(pt)
        if i == 0:
            d = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1:
            d = (p - Vector(pts[i - 1])).normalized()
        else:
            d = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        ref = Vector((1, 0, 0)) if abs(d.x) < 0.85 else Vector((0, 1, 0))
        u = d.cross(ref).normalized()
        v = d.cross(u).normalized()
        ring = []
        for s in range(segs):
            a = (s / segs) * 2.0 * math.pi
            ring.append(bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * rad))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
            f.material_index = mi
    f_top = bm.faces.new(rings[-1])
    f_top.material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=True, uv_scale=0.3):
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


def _build_palm(mat_trunk, mat_frond, col):
    """Curved ringed coconut palm (~10.5 m tall) with 11 arched radiating multi-segment fronds."""
    bm = bmesh.new()
    pts, radii = [], []
    n_seg = 9
    for i in range(n_seg + 1):
        t = i / n_seg
        x = math.sin(t * 1.4) * 1.35
        y = math.cos(t * 1.1) * 0.35 - 0.35
        z = t * 9.8
        ring_bump = 1.0 + 0.14 * math.sin(i * math.pi)
        r = (0.42 * (1.0 - t * 0.56)) * ring_bump
        pts.append((x, y, z))
        radii.append(r)
    _add_cyl_chain(bm, pts, radii, segs=7, mi=0)
    crown = Vector(pts[-1])

    # 11 arched palm fronds
    for i in range(11):
        ang = (i / 11) * 2.0 * math.pi + (0.2 if i % 2 == 0 else -0.1)
        elev = 0.55 if i % 2 == 0 else 0.15
        flen = 3.8 + (i % 3) * 0.45
        dir_xy = Vector((math.cos(ang), math.sin(ang), 0.0))
        side_xy = Vector((-math.sin(ang), math.cos(ang), 0.0))

        prev_l = None
        prev_r = None
        for s in range(6):
            u = s / 5
            dist = u * flen
            arch_z = elev * flen * u * 0.55 - (u * u) * 2.1
            width = 0.72 * math.sin(u * math.pi * 0.92 + 0.12)
            center = crown + dir_xy * dist + Vector((0, 0, arch_z))
            vl = bm.verts.new(center - side_xy * width - Vector((0, 0, width * 0.18)))
            vc = bm.verts.new(center)
            vr = bm.verts.new(center + side_xy * width - Vector((0, 0, width * 0.18)))
            if prev_l is not None:
                f1 = bm.faces.new((prev_l[0], prev_l[1], vc, vl))
                f2 = bm.faces.new((prev_l[1], prev_r, vr, vc))
                f1.material_index = 1
                f2.material_index = 1
            prev_l = (vl, vc)
            prev_r = vr

    return _finalize_mesh("Sinkhole_Palm", bm, [mat_trunk, mat_frond], col, smooth=True, uv_scale=0.35)


def _build_jungle_tree(mat_trunk, mat_leaf, col):
    """Realistic branching tropical rainforest emergent tree (~16 m tall) with umbrella bough fans."""
    bm = bmesh.new()
    # Slightly curved main trunk tapering upward
    pts = [(0, 0, 0), (0.14, 0.05, 3.8), (-0.18, 0.22, 7.6), (0.05, 0.12, 10.8)]
    radii = [1.15, 0.66, 0.48, 0.30]
    _add_cyl_chain(bm, pts, radii, segs=8, mi=0)

    # 5 fluted buttress roots flaring down to ground Z=0
    for i in range(5):
        a = (i / 5) * 2.0 * math.pi + 0.2
        _add_cyl_chain(
            bm,
            [(math.cos(a) * 1.85, math.sin(a) * 1.85, 0.0), (math.cos(a) * 0.92, math.sin(a) * 0.92, 1.5), (math.cos(a) * 0.42, math.sin(a) * 0.42, 3.4)],
            [0.34, 0.26, 0.18],
            segs=6,
            mi=0,
        )

    # 5 curved forked primary limbs radiating outward into wide umbrella canopy!
    boughs = [
        (0.0, 0.0, 14.2, 4.8, 1.35, 0.0),
        (3.4, 1.6, 12.6, 3.6, 1.05, 0.4),
        (-3.2, 1.8, 12.4, 3.5, 1.0, 1.1),
        (0.5, -3.5, 12.0, 3.6, 1.05, 2.3),
        (-1.8, -2.6, 13.4, 3.2, 0.95, 3.1),
        (2.4, -2.0, 13.0, 3.0, 0.92, 4.0),
        (-2.8, -0.4, 11.4, 2.9, 0.88, 4.9),
        (1.6, 3.0, 11.8, 2.9, 0.90, 5.4),
        (-0.8, 2.4, 13.6, 2.8, 0.92, 6.0),
    ]
    for bx, by, bz, rad_xy, th_z, ph in boughs[:5]:
        if math.hypot(bx, by) > 0.6:
            _add_cyl_chain(bm, [(0.0, 0.1, 9.6), (bx * 0.55, by * 0.55, (9.6 + bz) * 0.5), (bx * 0.85, by * 0.85, bz - 0.5)], [0.24, 0.16, 0.09], segs=6, mi=0)

    # 9 overlapping irregular jagged umbrella-canopy bough fans (NO lumpy spheres!)
    for cx, cy, cz, rx, rz, ph in boughs:
        n_rays = 14
        top_c = bm.verts.new((cx, cy, cz + rz * 0.95))
        bot_c = bm.verts.new((cx, cy, cz - rz * 0.35))
        ring_mid, ring_out = [], []
        for i in range(n_rays):
            a = (i / n_rays) * 2.0 * math.pi + ph
            jag = (1.0 + 0.22 * math.sin(a * 5.0 + ph)) if i % 2 == 0 else (0.72 + 0.12 * math.cos(a * 3.0))
            ro = rx * jag
            droop = -0.22 * ro * (0.65 if i % 2 == 0 else 0.3)
            ring_out.append(bm.verts.new((cx + math.cos(a) * ro, cy + math.sin(a) * ro, cz + droop)))
            ring_mid.append(bm.verts.new((cx + math.cos(a) * ro * 0.55, cy + math.sin(a) * ro * 0.55, cz + rz * 0.45)))
        for i in range(n_rays):
            j = (i + 1) % n_rays
            bm.faces.new((ring_mid[i], ring_mid[j], top_c)).material_index = 1
            bm.faces.new((ring_out[i], ring_out[j], ring_mid[j], ring_mid[i])).material_index = 1
            bm.faces.new((ring_out[j], ring_out[i], bot_c)).material_index = 1

    return _finalize_mesh("Sinkhole_JungleTree", bm, [mat_trunk, mat_leaf], col, smooth=False, uv_scale=0.18)


def _build_bird(mat_bird, col):
    """Sculpted gliding tropical white seabird (~2.8 m wingspan, forward +Y Blender = -Z Three.js)."""
    bm = bmesh.new()
    # Streamlined fuselage body along Y
    body_pts = [(0, -0.78, 0.0), (0, -0.30, 0.04), (0, 0.22, 0.05), (0, 0.62, 0.03), (0, 0.88, -0.02)]
    body_r = [0.05, 0.16, 0.19, 0.11, 0.03]
    _add_cyl_chain(bm, body_pts, body_r, segs=8, mi=0)

    # Swept cambered wings (left & right)
    for side in (-1, 1):
        prev_le = None
        prev_te = None
        for i in range(6):
            u = i / 5
            x = side * (0.14 + u * 1.32)
            # Slight dihedral lift mid-wing, crisp swept tip
            z = math.sin(u * math.pi * 0.72) * 0.18 - (u ** 2) * 0.06
            y_le = 0.26 - u * 0.36
            chord = 0.48 * (1.0 - u * 0.78)
            v_le = bm.verts.new((x, y_le, z + 0.02))
            v_te = bm.verts.new((x, y_le - chord, z - 0.02))
            if prev_le is not None:
                if side > 0:
                    f = bm.faces.new((prev_le, v_le, v_te, prev_te))
                else:
                    f = bm.faces.new((v_le, prev_le, prev_te, v_te))
                f.material_index = 0
            prev_le, prev_te = v_le, v_te

    # Fanned tail
    vt0 = bm.verts.new((0.0, -0.68, 0.01))
    vt1 = bm.verts.new((-0.28, -1.16, 0.0))
    vt2 = bm.verts.new((0.0, -1.08, 0.02))
    vt3 = bm.verts.new((0.28, -1.16, 0.0))
    f_tail = bm.faces.new((vt0, vt1, vt2, vt3))
    f_tail.material_index = 0

    return _finalize_mesh("Sinkhole_Bird", bm, [mat_bird], col, smooth=True, uv_scale=0.6)


def _build_rock_rim(mat_limestone, mat_vine, col):
    """High-detail overhanging mossy karst limestone rim boulder (subdiv=4) with stalactites & hanging vines."""
    bm = bmesh.new()
    ret = bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    for v in ret["verts"]:
        strata = 0.08 * math.sin(v.co.z * 8.0)
        n = 1.0 + 0.22 * math.sin(v.co.x * 3.2 + v.co.z * 2.4) + 0.14 * math.cos(v.co.y * 4.1) + strata
        v.co.x *= 18.0 * n
        v.co.y *= 11.5 * n
        if v.co.y > 0.0:
            v.co.y *= 1.38
        v.co.z *= 11.0 * n
        v.co.z += 2.0
        for f in v.link_faces:
            f.material_index = 0

    # Hanging karst stalactites tucked beneath the overhanging lip
    for i in range(6):
        sx = -11.5 + i * 4.5
        sy = 7.5 + (i % 2) * 2.4
        slen = 4.2 + (i % 3) * 1.8
        _add_cyl_chain(bm, [(sx, sy, 0.5), (sx, sy, -slen * 0.6), (sx, sy, -slen)], [1.1, 0.55, 0.12], segs=7, mi=0)

    # Draped multi-strand emerald jungle vines plunging downward from the overhang lip (Z < 0)
    for i in range(18):
        vx = -14.5 + i * 1.72 + math.sin(i * 2.3) * 0.75
        vy = 9.0 + math.cos(i * 1.7) * 2.8
        vlen = 14.0 + (i % 4) * 5.5
        pts = [(vx, vy, 3.0), (vx + 0.4, vy + 0.5, -vlen * 0.35), (vx - 0.3, vy + 0.2, -vlen * 0.72), (vx + 0.2, vy + 0.4, -vlen)]
        radii = [0.22, 0.28, 0.20, 0.09]
        _add_cyl_chain(bm, pts, radii, segs=6, mi=1)

    return _finalize_mesh("Sinkhole_RockRim", bm, [mat_limestone, mat_vine], col, smooth=False, uv_scale=0.06)


def _build_karst_ledge(mat_limestone, mat_vine, col):
    """Natural mossy limestone cave balcony (34 W x 72 H x 46 L m, flat rock deck at Z=0) + stalactites & vines."""
    bm = bmesh.new()
    # Sculpted overhanging karst rock mass descending 72 m down into shaft wall
    lobes = [
        (0, 0, -9.0, 18.0, 23.0, 11.0),
        (-5.0, 0, -28.0, 16.5, 20.5, 21.0),
        (-9.0, 0, -52.0, 13.5, 17.5, 22.0),
    ]
    for cx, cy, cz, sx, sy, sz in lobes:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        for v in ret["verts"]:
            n = 1.0 + 0.18 * math.sin(v.co.x * 3.2 + cz * 0.1) + 0.12 * math.cos(v.co.y * 3.8)
            v.co.x = cx + v.co.x * sx * n
            v.co.y = cy + v.co.y * sy * n
            v.co.z = cz + v.co.z * sz * n
            for f in v.link_faces:
                f.material_index = 0
    for v in bm.verts:
        if v.co.z > -0.6:
            v.co.z = 0.0
    # Hanging stalactites & draped jungle vines under balcony edge (+X face)
    for i in range(6):
        sy = -16.0 + i * 6.4
        slen = 5.5 + (i % 3) * 3.2
        _add_cyl_chain(bm, [(12.0, sy, -2.5), (12.0, sy, -2.5 - slen)], [1.1, 0.16], segs=6, mi=0)
    for i in range(10):
        vy = -19.0 + i * 4.2
        vlen = 16.0 + (i % 4) * 6.0
        _add_cyl_chain(bm, [(14.5, vy, -1.0), (14.8, vy + 0.5, -vlen * 0.5), (14.2, vy - 0.3, -vlen)], [0.22, 0.25, 0.08], segs=5, mi=1)
    return _finalize_mesh("Sinkhole_KarstLedge", bm, [mat_limestone, mat_vine], col, smooth=False, uv_scale=0.05)


def _build_cenote_island(mat_limestone, mat_meadow, col):
    """Organic terraced limestone & mossy boulder cenote island (76 W x 76 D m, meadow Z=0.2)."""
    bm = bmesh.new()
    # Submerged limestone shelf rising to natural rocky rim & emerald grassy crown
    n_seg = 28
    levels = [(-4.2, 41.0, 0), (-0.8, 36.5, 0), (0.05, 33.8, 1), (0.22, 31.5, 1)]
    rings = []
    for z, rad, _ in levels:
        ring = []
        for i in range(n_seg):
            a = (i / n_seg) * 2.0 * math.pi
            wob = 1.0 + 0.08 * math.sin(a * 5.0 + 0.4) + 0.05 * math.cos(a * 9.0)
            ring.append(bm.verts.new((math.cos(a) * rad * wob, math.sin(a) * rad * wob, z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        mi = levels[k + 1][2]
        for i in range(n_seg):
            j = (i + 1) % n_seg
            bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i])).material_index = mi
    bm.faces.new(rings[-1]).material_index = 1
    # Ring of 10 low natural mossy limestone shoreline boulders around island perimeter
    for i in range(10):
        a = (i / 10) * 2.0 * math.pi + 0.25
        bx, by = math.cos(a) * 33.0, math.sin(a) * 33.0
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        sx, sy, sz = 3.2 + (i % 3) * 0.9, 2.8 + (i % 2) * 0.7, 1.5 + (i % 3) * 0.45
        for v in ret["verts"]:
            v.co.x = bx + v.co.x * sx
            v.co.y = by + v.co.y * sy
            v.co.z = max(-0.8, v.co.z * sz + 0.35)
            for f in v.link_faces:
                f.material_index = 0
    return _finalize_mesh("Sinkhole_CenoteIsland", bm, [mat_limestone, mat_meadow], col, smooth=False, uv_scale=0.04)


def _build_rim_deck(mat_timber, mat_limestone, col):
    """Natural weathered bamboo/timber expedition lookout deck (34 x 34 x 2.4 m) on mossy stone corners."""
    bm = bmesh.new()
    # 4 corner mossy foundation stone piers
    for sx in (-15.5, 15.5):
        for sy in (-15.5, 15.5):
            ret = bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=(3.2, 3.2, 2.2), verts=ret["verts"])
            bmesh.ops.transform(bm, matrix=Matrix.Translation((sx, sy, -0.9)), verts=ret["verts"])
            for f in {f for v in ret["verts"] for f in v.link_faces}:
                f.material_index = 1
    # Heavy perimeter timber beams & planked deck top at Z=0.0
    ret_d = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(33.0, 33.0, 0.75), verts=ret_d["verts"])
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, 0, -0.37)), verts=ret_d["verts"])
    for f in {f for v in ret_d["verts"] for f in v.link_faces}:
        f.material_index = 0
    # Low rustic timber edge curb logs
    for sx in (-16.1, 16.1):
        _add_cyl_chain(bm, [(sx, -16.2, 0.2), (sx, 16.2, 0.2)], [0.35, 0.35], segs=8, mi=0)
    for sy in (-16.1, 16.1):
        _add_cyl_chain(bm, [(-16.2, sy, 0.2), (16.2, sy, 0.2)], [0.35, 0.35], segs=8, mi=0)
    return _finalize_mesh("Sinkhole_RimDeck", bm, [mat_timber, mat_limestone], col, smooth=False, uv_scale=0.14)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("SinkholeKit")

    bark_a, bark_n, bark_orm = C.gen_pine_bark(256, seed=461)
    mat_trunk = C.make_pbr_material("SinkholeBark", bark_a, bark_n, bark_orm)

    frond_a, frond_n, frond_orm = C.gen_evergreen_bough(base_rgb=(0.14, 0.38, 0.16), size=256, seed=463)
    mat_frond = C.make_pbr_material("SinkholePalmFrond", frond_a, frond_n, frond_orm, double_sided=True)

    leaf_a, leaf_n, leaf_orm = C.gen_evergreen_bough(base_rgb=(0.11, 0.31, 0.13), size=256, seed=465)
    mat_leaf = C.make_pbr_material("SinkholeJungleLeaf", leaf_a, leaf_n, leaf_orm, double_sided=True)

    lim_a, lim_n, lim_orm = C.gen_nordic_rock(512, moss_amount=0.58, seed=467)
    mat_limestone = C.make_pbr_material("SinkholeLimestone", lim_a, lim_n, lim_orm, normal_strength=1.15)
    tm_a, tm_n, tm_orm = C.gen_timber_planks((0.38, 0.27, 0.17), 512, 12, True, 471)
    mat_timber = C.make_pbr_material("SinkholeDeckTimber", tm_a, tm_n, tm_orm)
    md_a, md_n, md_orm = C.gen_evergreen_bough(base_rgb=(0.18, 0.36, 0.14), size=512, seed=473)
    mat_meadow = C.make_pbr_material("SinkholeIslandMeadow", md_a, md_n, md_orm, roughness=0.92)
    mat_bird = C.make_pbr_material("SinkholeBirdWhite", base_color=(0.94, 0.93, 0.89, 1.0), roughness=0.62, double_sided=True)

    palm = _build_palm(mat_trunk, mat_frond, col)
    jtree = _build_jungle_tree(mat_trunk, mat_leaf, col)
    bird = _build_bird(mat_bird, col)
    rim = _build_rock_rim(mat_limestone, mat_frond, col)
    ledge = _build_karst_ledge(mat_limestone, mat_frond, col)
    island = _build_cenote_island(mat_limestone, mat_meadow, col)
    deck = _build_rim_deck(mat_timber, mat_limestone, col)

    all_objs = [palm, jtree, bird, rim, ledge, island, deck]
    palm.location = (-36, -12, 0)
    jtree.location = (-20, -12, 0)
    bird.location = (-12, -16, 14)
    rim.location = (22, 0, 0)
    ledge.location = (-44, 34, 48)
    island.location = (38, 48, 0)
    deck.location = (-4, -36, 2)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(-12, -78, 28),
        target_pos=(-2, 0, 10),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_sinkhole_upgrade.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.38, 0.62, 0.60),
        key_strength=1.2,
        fill_strength=0.7,
        rim_strength=0.8,
        world_strength=0.78,
        clip_end=600.0,
    )

    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "sinkhole_kit.blend")
    glb_path = os.path.join(C.MODEL_DIR, "sinkhole_kit.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
