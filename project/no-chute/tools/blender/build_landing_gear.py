"""Dedicated Blender 3D Landing Gear & Safety Cushion Kit (landing_gear.glb).

Exports (ground pivot at Z=0 Blender -> Y=0 Three.js, ZERO pure red!):
  - Landing_Airbag      (24 W x 30 L x 3.8 H m, Shape Key: Cushion_Compressed)
  - Landing_CatchNet    (28 W x 28 L x 11.2 H m, Shape Key: Net_Sagged)
  - Landing_Windsock    (6.4 m tall mast + rotating hoop + amber/white cloth cone)
  - Landing_BeaconPod   (armored runway marker housing with wire cage & glowing amber dome)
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
        bm.faces.new(list(reversed(ring0))).material_index = mi
        bm.faces.new(ring1).material_index = mi


def _finalize_mesh(name, bm, mats, col, smooth=True, uv_scale=0.12):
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


def _build_airbag(mat_top, mat_side, mat_hazard, mat_dark, mat_amber_led, col):
    """Sculpted inflatable stunt airbag (24 W x 30 L x 3.8 H m) with Cushion_Compressed morph."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    hw, hl, h_top = 12.0, 15.0, 3.8
    nx, ny, nz = 24, 30, 5

    # Build closed subdivided mattress box with rounded shoulders & pillowed pneumatic chambers
    def _grid_vert(ix, iy, iz):
        u = ix / nx  # 0..1
        v = iy / ny  # 0..1
        w = iz / nz  # 0..1
        x = (u - 0.5) * 2.0 * hw
        y = (v - 0.5) * 2.0 * hl
        z = w * h_top
        # Taper softly near upper rim and round corners
        edge_x = abs(x) / hw
        edge_y = abs(y) / hl
        corner_r = math.sqrt(max(0.0, edge_x - 0.80) ** 2 + max(0.0, edge_y - 0.80) ** 2)
        if corner_r > 0.0:
            shrink = max(0.84, 1.0 - corner_r * 0.48)
            x *= shrink
            y *= shrink
        # Slight barrel bulge on inflatable skirt
        bulge = math.sin(w * math.pi) * 0.65
        if iz > 0 and iz < nz:
            if ix == 0:
                x -= bulge
            elif ix == nx:
                x += bulge
            if iy == 0:
                y -= bulge
            elif iy == ny:
                y += bulge
        # Pillowed 6x8 air chamber bumps on top surface
        if iz == nz:
            chamber = math.sin(u * 6.0 * math.pi) ** 2 * math.sin(v * 8.0 * math.pi) ** 2
            # Smoothly dip perimeter bevel into upper wall
            rim_t = max(edge_x, edge_y)
            shoulder = -max(0.0, (rim_t - 0.88) / 0.12) ** 2 * 0.55
            z += chamber * 0.24 + shoulder
        return bm.verts.new((x, y, z))

    # Top face grid
    top_v = [[_grid_vert(ix, iy, nz) for ix in range(nx + 1)] for iy in range(ny + 1)]
    for iy in range(ny):
        for ix in range(nx):
            f = bm.faces.new((top_v[iy][ix], top_v[iy][ix + 1], top_v[iy + 1][ix + 1], top_v[iy + 1][ix]))
            f.material_index = 0
            for loop in f.loops:
                u = (loop.vert.co.x / (hw * 2.0)) + 0.5
                v = (loop.vert.co.y / (hl * 2.0)) + 0.5
                loop[uv_layer].uv = (u, v)

    # Bottom ring & side walls
    bot_v = [[None for _ in range(nx + 1)] for _ in range(ny + 1)]
    for iy in range(ny + 1):
        for ix in range(nx + 1):
            if ix in (0, nx) or iy in (0, ny):
                bot_v[iy][ix] = _grid_vert(ix, iy, 0)

    def _side_strip(top_line, bot_line, reverse=False):
        rings = [bot_line]
        n = len(top_line) - 1
        for iz in range(1, nz):
            t = iz / nz
            row = []
            for k in range(n + 1):
                p0 = bot_line[k].co
                p1 = top_line[k].co
                out_dir = Vector((p0.x / hw, p0.y / hl, 0.0))
                if abs(out_dir.x) > abs(out_dir.y):
                    out_dir = Vector((math.copysign(1.0, p0.x), 0.0, 0.0))
                else:
                    out_dir = Vector((0.0, math.copysign(1.0, p0.y), 0.0))
                pos = p0.lerp(p1, t) + out_dir * (math.sin(t * math.pi) * 0.62)
                row.append(bm.verts.new(pos))
            rings.append(row)
        rings.append(top_line)
        for iz in range(nz):
            mi = 2 if iz == 1 else 1  # Hazard stripe band wrapping lower skirt!
            for k in range(n):
                a, b, c, d = rings[iz][k], rings[iz][k + 1], rings[iz + 1][k + 1], rings[iz + 1][k]
                f = bm.faces.new((b, a, d, c) if reverse else (a, b, c, d))
                f.material_index = mi
                for loop in f.loops:
                    ang_u = (loop.vert.co.x + loop.vert.co.y) * 0.08
                    loop[uv_layer].uv = (ang_u, loop.vert.co.z / h_top)

    _side_strip(top_v[0], bot_v[0], reverse=False)
    _side_strip(top_v[ny], bot_v[ny], reverse=True)
    _side_strip([top_v[iy][0] for iy in range(ny + 1)], [bot_v[iy][0] for iy in range(ny + 1)], reverse=True)
    _side_strip([top_v[iy][nx] for iy in range(ny + 1)], [bot_v[iy][nx] for iy in range(ny + 1)], reverse=False)

    # Close underside cleanly
    cb = bm.verts.new((0, 0, 0))
    border = (
        [bot_v[0][ix] for ix in range(nx)]
        + [bot_v[iy][nx] for iy in range(ny)]
        + [bot_v[ny][ix] for ix in range(nx, 0, -1)]
        + [bot_v[iy][0] for iy in range(ny, 0, -1)]
    )
    for k in range(len(border)):
        nk = (k + 1) % len(border)
        bm.faces.new((border[nk], border[k], cb)).material_index = 1

    # Glowing amber perimeter LED bumper tube around top edge
    led_pts = [
        (-hw + 1.0, -hl + 1.0, h_top + 0.12),
        (hw - 1.0, -hl + 1.0, h_top + 0.12),
        (hw - 1.0, hl - 1.0, h_top + 0.12),
        (-hw + 1.0, hl - 1.0, h_top + 0.12),
    ]
    for i in range(4):
        _add_cyl(bm, led_pts[i], led_pts[(i + 1) % 4], 0.14, segs=8, mi=4, cap=False)

    # 4 corner electric blower fan units with inflation ducts plugged into the airbag skirt
    for sx in (-1, 1):
        for sy in (-1, 1):
            fx = sx * (hw + 2.0)
            fy = sy * (hl - 3.6)
            _add_box(bm, (fx, fy, 0.72), (1.9, 1.9, 1.44), mi=3, bevel=0.14)
            _add_cyl(bm, (fx + sx * 0.8, fy, 0.76), (fx + sx * 1.15, fy, 0.76), 0.56, 0.56, segs=14, mi=3)
            # Fabric inflation duct hose entering deeply into the rounded inflatable skirt
            _add_cyl(bm, (fx - sx * 0.7, fy, 0.68), (sx * (hw - 2.4), fy, 0.72), 0.48, 0.54, segs=10, mi=1)
            # Safety beacon cap on top of blower unit
            _add_cyl(bm, (fx, fy, 1.44), (fx, fy, 1.72), 0.18, 0.14, segs=10, mi=4)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Landing_Airbag")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Landing_Airbag", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    for m in (mat_top, mat_side, mat_hazard, mat_dark, mat_amber_led):
        obj.data.materials.append(m)

    # Shape Key: Cushion_Compressed (depresses center bowl -1.75 m, bulges sides outward +0.48 m)
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_comp = obj.shape_key_add(name="Cushion_Compressed", from_mix=False)
    for i, v in enumerate(obj.data.vertices):
        co = v.co
        # Leave corner blower housings untouched
        if abs(co.x) > hw + 0.9:
            sk_comp.data[i].co = co.copy()
            continue
        nx_c = co.x / hw
        ny_c = co.y / hl
        r2 = nx_c * nx_c + ny_c * ny_c
        bowl = math.exp(-r2 * 1.9)
        h_frac = max(0.0, min(1.0, co.z / h_top))
        new_z = co.z
        if co.z > 0.35:
            new_z = max(0.25, co.z - bowl * 1.78 * h_frac)
        # Pneumatic outward wall bulge when compressed
        bulge_w = math.sin(h_frac * math.pi) * (1.0 - math.exp(-r2 * 2.2)) * 0.48
        rad_len = math.hypot(co.x, co.y)
        if rad_len > 1.0:
            new_x = co.x + (co.x / rad_len) * bulge_w
            new_y = co.y + (co.y / rad_len) * bulge_w
        else:
            new_x, new_y = co.x, co.y
        sk_comp.data[i].co = Vector((new_x, new_y, new_z))

    C.set_all_shape_keys_zero(obj)
    return obj


def _build_catch_net(mat_net, mat_steel, mat_concrete, mat_amber_led, col):
    """4-tower steel truss deceleration safety net (28 W x 28 L x 11.2 H m) with Net_Sagged morph."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()

    hw, hl = 14.0, 14.0
    tower_h = 11.2
    net_z = 6.0

    # 4 corner heavy-duty trussed A-frame towers with footplates, winches & guy wires
    for sx in (-1, 1):
        for sy in (-1, 1):
            tx, ty = sx * hw, sy * hl
            # Concrete anchor footing
            _add_box(bm, (tx, ty, 0.35), (2.2, 2.2, 0.7), mi=2, bevel=0.06)
            # 4 corner steel lattice legs converging slightly inward toward top
            offs = [(-0.62, -0.62), (0.62, -0.62), (0.62, 0.62), (-0.62, 0.62)]
            for k in range(4):
                ox, oy = offs[k]
                p0 = (tx + ox, ty + oy, 0.65)
                p1 = (tx + ox * 0.48, ty + oy * 0.48, tower_h)
                _add_cyl(bm, p0, p1, 0.14, 0.11, segs=6, mi=1)
            # Horizontal & diagonal X-bracing tiers
            for z_t in (2.8, 5.4, 8.0, 10.6):
                t = z_t / tower_h
                sc = 1.0 - 0.52 * t
                for k in range(4):
                    a = offs[k]
                    b = offs[(k + 1) % 4]
                    pa = (tx + a[0] * sc, ty + a[1] * sc, z_t)
                    pb = (tx + b[0] * sc, ty + b[1] * sc, z_t)
                    _add_cyl(bm, pa, pb, 0.08, segs=6, mi=1)
                    if z_t > 2.9:
                        tp = (z_t - 2.6) / tower_h
                        sp = 1.0 - 0.52 * tp
                        pp = (tx + a[0] * sp, ty + a[1] * sp, z_t - 2.6)
                        _add_cyl(bm, pp, pb, 0.055, segs=5, mi=1)
            # Hydraulic tension winch drum at base + beacon at top
            _add_cyl(bm, (tx - sx * 0.9, ty, 1.3), (tx + sx * 0.9, ty, 1.3), 0.36, segs=10, mi=1)
            _add_box(bm, (tx, ty, tower_h + 0.35), (0.65, 0.65, 0.7), mi=3, bevel=0.06)
            # Diagonal guy-wire cable down to outer ground stake
            gx, gy = tx + sx * 4.8, ty + sy * 4.8
            _add_cyl(bm, (tx, ty, tower_h - 1.2), (gx, gy, 0.25), 0.055, segs=5, mi=1)
            _add_box(bm, (gx, gy, 0.25), (0.6, 0.6, 0.5), mi=2)

    # Border tension cables running between tower pulley collars at net height
    corners = [(-hw + 0.4, -hl + 0.4, net_z + 0.35), (hw - 0.4, -hl + 0.4, net_z + 0.35), (hw - 0.4, hl - 0.4, net_z + 0.35), (-hw + 0.4, hl - 0.4, net_z + 0.35)]
    for i in range(4):
        _add_cyl(bm, corners[i], corners[(i + 1) % 4], 0.11, segs=6, mi=1)

    # Suspended 24x24 braided deceleration safety net with gentle natural catenary sag (0.38 m)
    ng = 24
    net_verts = []
    for iy in range(ng + 1):
        v = iy / ng
        row = []
        for ix in range(ng + 1):
            u = ix / ng
            x = (u - 0.5) * 2.0 * (hw - 0.45)
            y = (v - 0.5) * 2.0 * (hl - 0.45)
            sag = (1.0 - (2 * u - 1) ** 2) * (1.0 - (2 * v - 1) ** 2) * 0.42
            row.append(bm.verts.new((x, y, net_z + 0.32 - sag)))
        net_verts.append(row)

    for iy in range(ng):
        for ix in range(ng):
            f = bm.faces.new((net_verts[iy][ix], net_verts[iy][ix + 1], net_verts[iy + 1][ix + 1], net_verts[iy + 1][ix]))
            f.material_index = 0
            u0, u1 = ix / ng, (ix + 1) / ng
            v0, v1 = iy / ng, (iy + 1) / ng
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Landing_CatchNet")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Landing_CatchNet", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    for m in (mat_net, mat_steel, mat_concrete, mat_amber_led):
        obj.data.materials.append(m)

    # Shape Key: Net_Sagged (parabolic hammock sag -2.65 m when catching pilot!)
    obj.shape_key_add(name="Basis", from_mix=False)
    sk_sag = obj.shape_key_add(name="Net_Sagged", from_mix=False)
    for i, v in enumerate(obj.data.vertices):
        co = v.co
        # Only deform the inner suspended net sheet, keep steel corner towers rigid!
        if abs(co.x) < hw - 0.65 and abs(co.y) < hl - 0.65 and co.z > 4.0 and co.z < 7.0:
            ux = co.x / (hw - 0.45)
            uy = co.y / (hl - 0.45)
            bowl = (1.0 - ux * ux) * (1.0 - uy * uy)
            sk_sag.data[i].co = Vector((co.x, co.y, co.z - bowl * 2.65))
        else:
            sk_sag.data[i].co = co.copy()

    C.set_all_shape_keys_zero(obj)
    return obj


def _build_windsock(mat_steel, mat_amber, mat_white, col):
    """6.4 m flanged galvanized mast with rotating hoop & striped folded fabric windsock cone."""
    bm = bmesh.new()
    _add_cyl(bm, (0, 0, 0.0), (0, 0, 0.14), 0.36, 0.34, segs=12, mi=0)
    _add_cyl(bm, (0, 0, 0.14), (0, 0, 6.2), 0.095, 0.055, segs=10, mi=0)
    # Swivel hoop arm at top
    _add_cyl(bm, (0, 0, 6.08), (0.58, 0, 6.08), 0.032, segs=6, mi=0)
    # 5 striped segmented fabric rings tapering outward along +X with subtle droop
    for i in range(5):
        x0 = 0.56 + i * 0.58
        x1 = x0 + 0.58
        r0 = 0.42 - i * 0.052
        r1 = 0.42 - (i + 1) * 0.052
        z0 = 6.08 - (i * i) * 0.025
        z1 = 6.08 - ((i + 1) ** 2) * 0.025
        mi = 1 if i % 2 == 0 else 2
        _add_cyl(bm, (x0, 0, z0), (x1, 0, z1), r0, r1, segs=14, mi=mi, cap=False)
    return _finalize_mesh("Landing_Windsock", bm, [mat_steel, mat_amber, mat_white], col, smooth=True, uv_scale=0.5)


def _build_beacon_pod(mat_dark, mat_steel, mat_amber_led, col):
    """Armored metal runway beacon pod with protective wire cage & glowing amber dome lens."""
    bm = bmesh.new()
    _add_cyl(bm, (0, 0, 0.0), (0, 0, 0.24), 0.48, 0.38, segs=14, mi=0)
    ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.28)
    for v in ret["verts"]:
        if v.co.z < 0:
            v.co.z = 0
        v.co.z = v.co.z * 1.15 + 0.22
        for f in v.link_faces:
            f.material_index = 2
    for i in range(4):
        a = (i / 4) * math.pi
        ca, sa = math.cos(a), math.sin(a)
        _add_cyl(bm, (ca * 0.34, sa * 0.34, 0.22), (0, 0, 0.58), 0.022, segs=6, mi=1)
        _add_cyl(bm, (-ca * 0.34, -sa * 0.34, 0.22), (0, 0, 0.58), 0.022, segs=6, mi=1)
    return _finalize_mesh("Landing_BeaconPod", bm, [mat_dark, mat_steel, mat_amber_led], col, smooth=True, uv_scale=1.0)


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("LandingGear")

    ab_a, ab_n, ab_orm = C.gen_airbag_vinyl(1024, seed=481)
    mat_ab_top = C.make_pbr_material("AirbagTopTarget", ab_a, ab_n, ab_orm, normal_strength=1.1)

    side_a, side_n, side_orm = C.gen_cordura_fabric((0.12, 0.17, 0.23), size=512, weave_freq=48, seed=483, rough_base=0.52)
    mat_ab_side = C.make_pbr_material("AirbagSideVinyl", side_a, side_n, side_orm)

    hz_a, hz_n, hz_orm = C.gen_hazard_stripes(512, seed=485)
    mat_hazard = C.make_pbr_material("AirbagHazardTrim", hz_a, hz_n, hz_orm)

    net_a, net_n, net_orm = C.gen_catch_net_mesh(512, seed=489)
    mat_net = C.make_pbr_material(
        "CatchNetWebbing",
        net_a, net_n, net_orm,
        double_sided=True,
        alpha_blend=True,
        normal_strength=0.9,
    )

    st_a, st_n, st_orm = C.gen_weathered_steel((0.28, 0.32, 0.36), size=256, seed=491, rust_amount=0.14)
    mat_steel = C.make_pbr_material("LandingTrussSteel", st_a, st_n, st_orm)
    mat_dark = C.make_pbr_material("LandingDarkHousing", base_color=(0.10, 0.12, 0.14, 1.0), roughness=0.48, metallic=0.65)
    mat_concrete = C.make_pbr_material("LandingConcreteFoot", base_color=(0.44, 0.44, 0.42, 1.0), roughness=0.88)
    mat_amber_led = C.make_pbr_material(
        "LandingAmberLED",
        base_color=(1.0, 0.74, 0.20, 1.0),
        emission_color=(1.0, 0.70, 0.16, 1.0),
        emission_strength=3.8,
        roughness=0.18,
    )
    mat_sock_amber = C.make_pbr_material("WindsockAmber", base_color=(0.92, 0.56, 0.14, 1.0), roughness=0.72, double_sided=True)
    mat_sock_white = C.make_pbr_material("WindsockWhite", base_color=(0.93, 0.91, 0.86, 1.0), roughness=0.72, double_sided=True)

    airbag = _build_airbag(mat_ab_top, mat_ab_side, mat_hazard, mat_dark, mat_amber_led, col)
    catch_net = _build_catch_net(mat_net, mat_steel, mat_concrete, mat_amber_led, col)
    windsock = _build_windsock(mat_steel, mat_sock_amber, mat_sock_white, col)
    beacon = _build_beacon_pod(mat_dark, mat_steel, mat_amber_led, col)

    all_objs = [airbag, catch_net, windsock, beacon]

    # Side-by-side EEVEE showcase render
    airbag.location = (-18, 0, 0)
    catch_net.location = (18, 0, 0)
    windsock.location = (0, -14, 0)
    beacon.location = (0, -10, 0)
    bpy.context.view_layer.update()

    C.render_preview(
        cam_pos=(0, -56, 26),
        target_pos=(0, 0, 4.2),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_landing_gear.png"),
        lens=32,
        res=(1024, 680),
        bg_color=(0.24, 0.34, 0.44),
        key_strength=1.5,
        fill_strength=0.8,
        rim_strength=1.2,
        world_strength=0.72,
    )

    for o in all_objs:
        o.location = (0, 0, 0)
    bpy.context.view_layer.update()

    blend_path = os.path.join(C.BLEND_DIR, "landing_gear.blend")
    glb_path = os.path.join(C.MODEL_DIR, "landing_gear.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(all_objs, glb_path, export_skins=False, export_morph=True, export_apply=True)

    stats = C.collect_mesh_stats(all_objs)
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
