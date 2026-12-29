"""Asset 3: 9-Cell Ram-Air Canopy (canopy.glb) for NO CHUTE.

Matches PDF Pages 5, 12, 13, 15:
- Origin at pilot riser/harness attachment point (0, 0, 0).
- Arched span ~7.9 m (X), chord ~2.55 m (Y, leading edge toward +Y -> -Z Three.js), crown Z = +4.65 m.
- Continuous sculpted 9-cell ram-air airfoil (top & bottom skins, 10 pinched structural rib seams,
  open curved leading-edge air-intake mouths, dark internal baffle ribs, wingtip stabilizers).
- Red & white racing livery via 1024x1024 NumPy ripstop nylon PBR texture.
- Physical branching cascade suspension lines (A/B/C/D lines -> upper cascades -> 4 main webbing risers)
  plus steering brake lines & yellow/red steering toggle handles with Empty `Toggle_L` and `Toggle_R`.
- Shape Keys on Canopy_Skin: Basis, Deploy_Collapsed, Deploy_CenterOnly, Landed_Crumpled.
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

NUM_CELLS = 9
SPAN = 7.90
CHORD = 2.55
CROWN_Z = 4.65
ARCH_DROP = 0.92


def _airfoil_y_z(u_chord, max_thick=0.46):
    """Cambered ram-air parafoil profile. u_chord=0 trailing edge (-Y), u_chord=1 leading edge (+Y)."""
    # t = 0 at leading edge, 1 at trailing edge
    t = 1.0 - u_chord
    y = (u_chord - 0.5) * CHORD
    # Smooth thick NACA-like upper surface + flatter cambered lower surface
    half_t = max_thick * 0.5 * (1.65 * math.sqrt(max(0.0, t)) - 0.72 * t - 0.45 * (t ** 2))
    camber = 0.16 * math.sin(t * math.pi)
    z_top = camber + half_t
    z_bot = camber - half_t * 0.65
    return y, z_top, z_bot


def _arch_pos(s_norm):
    """Span arch coordinates for s_norm in [-1, 1]. Returns (x, z, tilt_angle)."""
    x = s_norm * (SPAN * 0.5)
    z = CROWN_Z - (s_norm * s_norm) * ARCH_DROP
    # Tangent derivative dz/dx -> roll angle around Y
    dz_dx = -2.0 * s_norm * ARCH_DROP / (SPAN * 0.5)
    tilt = math.atan(dz_dx)
    return x, z, tilt


def _add_line_seg(bm, p0, p1, radius=0.008, segs=5, mi=0):
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    if d.length < 1e-4:
        return
    d.normalize()
    ref = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()
    r0, r1 = [], []
    for i in range(segs):
        a = (i / segs) * 2.0 * math.pi
        off = (u * math.cos(a) + v * math.sin(a)) * radius
        r0.append(bm.verts.new(v0 + off))
        r1.append(bm.verts.new(v1 + off))
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        f.material_index = mi


def _build_canopy_skin(mat_fabric, mat_baffle, col):
    """Continuous 9-cell arched parafoil skin with pinched ribs, open nose intakes & Shape Keys."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    sub_per_cell = 14
    n_span = NUM_CELLS * sub_per_cell  # 126 high-res spanwise quads
    n_chord = 20  # 0=trailing edge, n_chord=leading edge

    top_grid = []
    bot_grid = []
    vert_meta = {}

    for iu in range(n_span + 1):
        tu = iu / n_span  # [0..1]
        s_norm = tu * 2.0 - 1.0
        # Slight planform taper toward wingtips (elliptical sports canopy)
        chord_scale = 1.0 - 0.18 * (s_norm * s_norm)
        thick_scale = 1.0 - 0.24 * (s_norm * s_norm)
        # Pillowy cell inflation between the 10 ribs
        cell_phase = (tu * NUM_CELLS) % 1.0
        if iu == n_span:
            cell_phase = 1.0
        cell_lobe = math.sin(cell_phase * math.pi)
        # Rib seam pinch
        rib_factor = 0.62 + 0.38 * cell_lobe

        ax, az, tilt = _arch_pos(s_norm)
        n_up = Vector((-math.sin(tilt), 0.0, math.cos(tilt)))
        x_dir = Vector((math.cos(tilt), 0.0, math.sin(tilt)))

        t_row, b_row = [], []
        for iv in range(n_chord + 1):
            tv = iv / n_chord  # 0 = trailing edge, 1 = leading edge nose intake
            y, z_top, z_bot = _airfoil_y_z(tv, max_thick=0.46 * thick_scale)
            y *= chord_scale
            # Open intake mouth at leading edge (tv=1.0), pinched shut at trailing edge (tv=0.0)
            if tv == 1.0:
                intake_open = 0.14 * (0.45 + 0.55 * cell_lobe) * thick_scale
                z_top = 0.06 + intake_open
                z_bot = 0.06 - intake_open * 0.85
            else:
                z_top *= rib_factor
                z_bot *= (0.76 + 0.24 * cell_lobe)

            # Extra pillow puff on top skin center of each cell + subtle radial load-line tension creases
            puff = 0.072 * cell_lobe * math.sin(tv * math.pi)
            rib_edge = abs(cell_phase - 0.5) * 2.0
            load_crease = 0.012 * (rib_edge ** 2.2) * math.sin(tv * 8.0 * math.pi) * math.sin(tv * math.pi)
            p_top = Vector((ax, y, az)) + n_up * (z_top + puff + load_crease)
            p_bot = Vector((ax, y, az)) + n_up * (z_bot - puff * 0.38 - load_crease * 0.7)

            vt = bm.verts.new(p_top)
            vb = bm.verts.new(p_bot)
            m = {"tu": tu, "tv": tv, "s": s_norm, "lobe": cell_lobe, "ax": ax, "az": az}
            vert_meta[vt] = {**m, "skin": "top"}
            vert_meta[vb] = {**m, "skin": "bot"}
            t_row.append(vt)
            b_row.append(vb)
        top_grid.append(t_row)
        bot_grid.append(b_row)

    # Top & bottom skin faces with exact continuous UV (U=span, V=chord)
    for iu in range(n_span):
        u0, u1 = iu / n_span, (iu + 1) / n_span
        for iv in range(n_chord):
            v0, v1 = iv / n_chord, (iv + 1) / n_chord
            ft = bm.faces.new((top_grid[iu][iv], top_grid[iu + 1][iv], top_grid[iu + 1][iv + 1], top_grid[iu][iv + 1]))
            ft.material_index = 0
            for loop, uv in zip(ft.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_layer].uv = uv

            fb = bm.faces.new((bot_grid[iu + 1][iv], bot_grid[iu][iv], bot_grid[iu][iv + 1], bot_grid[iu + 1][iv + 1]))
            fb.material_index = 0
            for loop, uv in zip(fb.loops, ((u1, v0), (u0, v0), (u0, v1), (u1, v1))):
                loop[uv_layer].uv = uv

    # Close trailing edge (tv = 0)
    for iu in range(n_span):
        u0, u1 = iu / n_span, (iu + 1) / n_span
        f = bm.faces.new((top_grid[iu][0], bot_grid[iu][0], bot_grid[iu + 1][0], top_grid[iu + 1][0]))
        f.material_index = 0
        for loop, uv in zip(f.loops, ((u0, 0.0), (u0, 0.02), (u1, 0.02), (u1, 0.0))):
            loop[uv_layer].uv = uv

    # Internal dark structural airfoil baffle ribs at each of the 10 rib stations (visible in open nose!)
    for r_idx in range(NUM_CELLS + 1):
        iu = r_idx * sub_per_cell
        for iv in range(n_chord):
            f = bm.faces.new((top_grid[iu][iv], top_grid[iu][iv + 1], bot_grid[iu][iv + 1], bot_grid[iu][iv]))
            f.material_index = 1
            for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                loop[uv_layer].uv = uv

    # Angled wingtip end-cell stabilizer fins
    for iu_end, side in ((0, -1), (n_span, 1)):
        fin_verts = []
        for iv in range(n_chord + 1):
            co = bot_grid[iu_end][iv].co + Vector((side * 0.04, 0.0, -0.34 * (0.4 + 0.6 * math.sin((iv / n_chord) * math.pi))))
            fv = bm.verts.new(co)
            vert_meta[fv] = {"tu": iu_end / n_span, "tv": iv / n_chord, "s": side, "lobe": 0.0, "skin": "fin"}
            fin_verts.append(fv)
        for iv in range(n_chord):
            f = bm.faces.new((bot_grid[iu_end][iv], bot_grid[iu_end][iv + 1], fin_verts[iv + 1], fin_verts[iv]))
            f.material_index = 0
            v0, v1 = iv / n_chord, (iv + 1) / n_chord
            for loop, uv in zip(f.loops, ((0.02 if side < 0 else 0.98, v0), (0.02 if side < 0 else 0.98, v1), (0.0 if side < 0 else 1.0, v1), (0.0 if side < 0 else 1.0, v0))):
                loop[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    meta_by_idx = {i: vert_meta[v] for i, v in enumerate(bm.verts) if v in vert_meta}

    me = bpy.data.meshes.new("Canopy_Skin")
    bm.to_mesh(me)
    bm.free()

    obj = bpy.data.objects.new("Canopy_Skin", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    obj.data.materials.append(mat_fabric)
    obj.data.materials.append(mat_baffle)

    # Shape Keys for realistic cell-by-cell opening (< 0.45 s), dynamic brake flare & ground crumple!
    sk_basis = obj.shape_key_add(name="Basis", from_mix=False)
    sk_col = obj.shape_key_add(name="Deploy_Collapsed", from_mix=False)
    sk_ctr = obj.shape_key_add(name="Deploy_CenterOnly", from_mix=False)
    sk_crump = obj.shape_key_add(name="Landed_Crumpled", from_mix=False)
    sk_flare = obj.shape_key_add(name="Brake_Flare", from_mix=False)

    for i, m in meta_by_idx.items():
        co = sk_basis.data[i].co.copy()
        s_abs = abs(m["s"])
        tv = m["tv"]
        tu = m["tu"]

        # 1. Deploy_Collapsed: tightly bundled directly above risers
        sk_col.data[i].co = Vector((co.x * 0.14, co.y * 0.24, 1.55 + (co.z - CROWN_Z) * 0.28))

        # 2. Deploy_CenterOnly: center 3 cells popped open, outer wingtips folded down & inward
        tip_fold = max(0.0, (s_abs - 0.30) / 0.70)
        tip_fold = tip_fold * tip_fold
        sk_ctr.data[i].co = Vector((
            co.x * (1.0 - 0.52 * tip_fold),
            co.y * (1.0 - 0.32 * tip_fold),
            co.z - tip_fold * 1.15,
        ))

        # 3. Landed_Crumpled: natural asymmetric gravity-draped silk heap on the grass behind pilot!
        wave1 = math.sin(tu * 17.0 + tv * 9.0) * 0.18
        wave2 = math.cos(tu * 29.0 - tv * 14.0) * 0.09
        wave3 = math.sin(m["s"] * 7.5 + 0.8) * 0.32
        cx = co.x * 0.62 + wave3
        cy = co.y * 0.68 - 2.6 + math.sin(tu * 11.0) * 0.55
        cz = max(0.02, 0.16 + abs(wave1) + wave2 * 0.8 + (0.14 if m["skin"] == "top" else 0.0) * (0.5 + 0.5 * m["lobe"]))
        sk_crump.data[i].co = Vector((cx, cy, cz))

        # 4. Brake_Flare: rear 35% of trailing edge curls smoothly downward (-0.55 m) deepening camber!
        aft_mask = max(0.0, (0.38 - tv) / 0.38)
        aft_curve = aft_mask * aft_mask
        flare_drop = -0.56 * aft_curve * (0.72 + 0.28 * (1.0 - s_abs * 0.4))
        flare_pitch = -0.14 * aft_curve
        sk_flare.data[i].co = Vector((co.x, co.y + flare_pitch, co.z + flare_drop))

    C.set_all_shape_keys_zero(obj)
    return obj


def _build_lines_and_risers(mat_line, mat_riser, mat_toggle, mat_brass, col):
    """Realistic branching cascade suspension lines + 4 webbing risers + deployment slider + 3-ring cutaway."""
    bm = bmesh.new()

    # 4 riser top attachment points above pilot shoulders
    riser_top_L_F = Vector((-0.24, 0.12, 0.88))
    riser_top_L_R = Vector((-0.24, -0.10, 0.88))
    riser_top_R_F = Vector((0.24, 0.12, 0.88))
    riser_top_R_R = Vector((0.24, -0.10, 0.88))

    # Main black webbing risers down to origin harness ring + brass 3-ring cutaway release hardware
    for side, x_bot in ((-1, -0.21), (1, 0.21)):
        for y_off, top_p in ((0.06, riser_top_L_F if side < 0 else riser_top_R_F), (-0.06, riser_top_L_R if side < 0 else riser_top_R_R)):
            _add_line_seg(bm, (x_bot, y_off, 0.06), top_p, radius=0.017, segs=6, mi=1)
        # 3-ring brass release rings at shoulder riser junction
        for ring_z, ring_r in ((0.11, 0.028), (0.155, 0.022), (0.195, 0.016)):
            ret_r = bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=(ring_r * 2.1, ring_r * 0.9, ring_r * 1.1), verts=ret_r["verts"])
            bmesh.ops.transform(bm, matrix=Matrix.Translation((x_bot, 0.0, ring_z)), verts=ret_r["verts"])
            for f in {f for v in ret_r["verts"] for f in v.link_faces}:
                f.material_index = 3

    # Parachute deployment slider cloth (0.72 x 0.44 m) with 4 brass grommets sitting at riser tops (Z=0.90)
    ret_sl = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.68, 0.42, 0.022), verts=ret_sl["verts"])
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0.0, 0.01, 0.91)), verts=ret_sl["verts"])
    for f in {f for v in ret_sl["verts"] for f in v.link_faces}:
        f.material_index = 1
    for gx, gy in ((-0.25, 0.12), (-0.25, -0.10), (0.25, 0.12), (0.25, -0.10)):
        _add_line_seg(bm, (gx, gy, 0.895), (gx, gy, 0.928), radius=0.030, segs=10, mi=3)

    # Cascade lines from each of the 10 ribs (A/B -> Front riser, C/D -> Rear riser)
    for r_idx in range(NUM_CELLS + 1):
        tu = r_idx / NUM_CELLS
        s_norm = tu * 2.0 - 1.0
        ax, az, tilt = _arch_pos(s_norm)
        chord_scale = 1.0 - 0.18 * (s_norm * s_norm)
        is_right = s_norm >= 0.0
        r_front = riser_top_R_F if is_right else riser_top_L_F
        r_rear = riser_top_R_R if is_right else riser_top_L_R

        # Cascade merge nodes ~62% of the way up from riser to canopy
        p_rib_A = Vector((ax, 0.40 * CHORD * chord_scale, az - 0.10))
        p_rib_B = Vector((ax, 0.12 * CHORD * chord_scale, az - 0.10))
        p_rib_C = Vector((ax, -0.16 * CHORD * chord_scale, az - 0.10))
        p_rib_D = Vector((ax, -0.44 * CHORD * chord_scale, az - 0.10))

        cas_F = r_front.lerp((p_rib_A + p_rib_B) * 0.5, 0.58)
        cas_R = r_rear.lerp((p_rib_C + p_rib_D) * 0.5, 0.58)

        _add_line_seg(bm, r_front, cas_F, radius=0.008, segs=5, mi=0)
        _add_line_seg(bm, cas_F, p_rib_A, radius=0.006, segs=5, mi=0)
        _add_line_seg(bm, cas_F, p_rib_B, radius=0.006, segs=5, mi=0)

        _add_line_seg(bm, r_rear, cas_R, radius=0.008, segs=5, mi=0)
        _add_line_seg(bm, cas_R, p_rib_C, radius=0.006, segs=5, mi=0)
        _add_line_seg(bm, cas_R, p_rib_D, radius=0.006, segs=5, mi=0)

    # Steering brake lines & yellow toggles positioned at comfortable hand reach
    t_L = Vector((-0.26, -0.12, 0.72))
    t_R = Vector((0.26, -0.12, 0.72))
    for side, tp in ((-1, t_L), (1, t_R)):
        # Brake line fan to outer trailing edge ribs
        for r_idx in (0, 2) if side < 0 else (7, 9):
            s_norm = (r_idx / NUM_CELLS) * 2.0 - 1.0
            ax, az, _ = _arch_pos(s_norm)
            cs = 1.0 - 0.18 * (s_norm * s_norm)
            _add_line_seg(bm, tp, (ax, -0.49 * CHORD * cs, az - 0.04), radius=0.006, segs=5, mi=0)
        # Yellow steering toggle handle
        ret = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(0.036, 0.036, 0.125), verts=ret["verts"])
        bmesh.ops.transform(bm, matrix=Matrix.Translation(tp), verts=ret["verts"])
        b_ret = bmesh.ops.bevel(bm, geom=list({e for v in ret["verts"] for e in v.link_edges}), offset=0.006, segments=2, affect="EDGES", clamp_overlap=True)
        for f in b_ret["faces"]:
            f.material_index = 2
        for v in b_ret["verts"]:
            if v.is_valid:
                for f in v.link_faces:
                    f.material_index = 2

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Canopy_Lines")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Canopy_Lines", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=2.0)
    obj.data.materials.append(mat_line)
    obj.data.materials.append(mat_riser)
    obj.data.materials.append(mat_toggle)
    obj.data.materials.append(mat_brass)
    return obj, t_L, t_R


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("Canopy")

    cab_a, cab_n, cab_orm = C.gen_canopy_livery(1024)
    mat_fabric = C.make_pbr_material(
        "CanopyFabric",
        cab_a, cab_n, cab_orm,
        sheen=0.22,
        normal_strength=0.45,
        double_sided=True,
    )
    # Subtle warm backlit glow hint matching PDF Pages 13 & 15 (lookup by node type!)
    bsdf = next((n for n in mat_fabric.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf and "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.25

    baf_a, baf_n, baf_orm = C.gen_ripstop_nylon((0.28, 0.14, 0.12), size=256, grid_freq=32, seed=44, rough_base=0.68)
    mat_baffle = C.make_pbr_material("CanopyBaffle", baf_a, baf_n, baf_orm, double_sided=True)

    mat_line = C.make_pbr_material("CanopyLine", base_color=(0.14, 0.15, 0.17, 1.0), roughness=0.72, metallic=0.05)
    mat_riser = C.make_pbr_material("CanopyRiser", base_color=(0.10, 0.11, 0.12, 1.0), roughness=0.82, metallic=0.05)
    mat_toggle = C.make_pbr_material("CanopyToggleYellow", base_color=(0.94, 0.72, 0.12, 1.0), roughness=0.52, metallic=0.02)
    mat_brass = C.make_pbr_material("CanopyBrassHardware", base_color=(0.78, 0.62, 0.26, 1.0), roughness=0.28, metallic=0.88)

    skin = _build_canopy_skin(mat_fabric, mat_baffle, col)
    lines, t_L, t_R = _build_lines_and_risers(mat_line, mat_riser, mat_toggle, mat_brass, col)
    e_L = C.add_empty("Toggle_L", t_L, size=0.10, col=col)
    e_R = C.add_empty("Toggle_R", t_R, size=0.10, col=col)

    export_objs = [skin, lines, e_L, e_R]
    blend_path = os.path.join(C.BLEND_DIR, "canopy.blend")
    glb_path = os.path.join(C.MODEL_DIR, "canopy.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(export_objs, glb_path, export_skins=False, export_morph=True, export_apply=False)

    # Preview 1: Inflated chase flight angle matching PDF Pages 13 & 15
    C.set_all_shape_keys_zero(skin)
    bpy.context.view_layer.update()
    C.render_preview(
        cam_pos=(4.6, -9.5, 2.8),
        target_pos=(0.0, 0.0, 2.8),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_canopy_flight.png"),
        lens=34,
        res=(960, 720),
        bg_color=(0.22, 0.40, 0.60),
        key_strength=1.8,
        fill_strength=0.9,
        rim_strength=2.2,
        world_strength=0.65,
    )

    # Preview 2: Crumpled ground state (Landed_Crumpled=1.0)
    skin.data.shape_keys.key_blocks["Landed_Crumpled"].value = 1.0
    lines.hide_render = True
    bpy.context.view_layer.update()
    C.render_preview(
        cam_pos=(4.0, -7.2, 2.5),
        target_pos=(0.0, -2.5, 0.35),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_canopy_crumpled.png"),
        lens=38,
        res=(960, 720),
        bg_color=(0.14, 0.22, 0.12),
        key_strength=1.8,
        fill_strength=0.9,
        rim_strength=1.6,
        world_strength=0.58,
    )
    C.set_all_shape_keys_zero(skin)
    lines.hide_render = False
    bpy.context.view_layer.update()

    stats = C.collect_mesh_stats(export_objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
