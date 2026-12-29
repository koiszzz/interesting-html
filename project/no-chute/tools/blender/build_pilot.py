"""Asset 2: Hero Rigged Wingsuit Pilot (pilot.glb) — V3 Seamless Anatomical Overhaul.

Upgrades from V2:
- Unified seamless athletic body (`Wingsuit_Suit`) built from anatomical musculature volumes
  merged via Blender REMESH (VOXEL) + SMOOTH + DECIMATE (zero protruding sphere seams!).
- Deterministic Front/Back Planar Atlas UVs on `Wingsuit_Suit` with crisp 1024x1024 NumPy PBR livery:
  deep navy ripstop suit, smooth curved off-white arm/shoulder panels, thin gold piping,
  stitched seam panels, chest zipper & knee/elbow pads (zero jagged polygon edges!).
- Integrated sculpted 3-wing ram-air membranes (`Wingsuit_Wings`) with 5 chordwise airfoil ribs,
  smooth 512x512 livery texture, and Shape Keys (`Wings_Inflated`, `Wings_Draped`, `Wings_FlutterA/B`)
  ALL defaulted to 0.0 (Blender 5.3 fix!).
- Smooth Subsurf aero helmet (`Pilot_Helmet`) with spherical-mapped 1024x1024 painted racing livery
  + large sweeping panoramic mirrored visor (`Pilot_Visor`) + sleek rubber gasket rim (`Pilot_VisorRim`).
- Surface-hugging empty skydiving harness (`Pilot_Harness`) using SHRINKWRAP + SOLIDIFY onto `Wingsuit_Suit`
  (zero poking waist bars!), unmistakable empty dorsal cradle, and swinging `Buckle_L/R` hardware.
- Remeshed organic hiking/skydiving boots (`Pilot_Boots`) with deep 3D Vibram lug treads & subtle tan accent.
- Articulated 5-finger tactical gloves (`Pilot_Gloves`) with knuckle armor & natural curl.
"""

import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

SCRIPT_DIR = r"e:/project/interesting-html/project/no-chute/tools/blender"
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common as C


def _dist_point_to_segment(p, a, b):
    ab = b - a
    denom = ab.dot(ab)
    if denom < 1e-8:
        return (p - a).length, 0.0
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length, t


def _frame_from_dir(d, hint=Vector((0, 1, 0))):
    d = d.normalized()
    if abs(d.dot(hint)) > 0.92:
        hint = Vector((1, 0, 0))
    u = hint.cross(d).normalized()
    v = d.cross(u).normalized()
    return u, v


def _joint_coords():
    pts = {
        "Root": Vector((0, 0, -0.94)),
        "Hips": Vector((0, 0, 0.0)),
        "Spine": Vector((0, 0.004, 0.115)),
        "Spine1": Vector((0, 0.006, 0.255)),
        "Spine2": Vector((0, 0.000, 0.415)),
        "Neck": Vector((0, 0.004, 0.520)),
        "Head": Vector((0, 0.010, 0.590)),
        "HeadTop": Vector((0, 0.008, 0.858)),
    }
    for s, tag in ((-1, "L"), (1, "R")):
        pts[f"Shoulder_{tag}"] = Vector((s * 0.095, 0.0, 0.440))
        pts[f"UpperArm_{tag}"] = Vector((s * 0.210, -0.005, 0.422))
        pts[f"LowerArm_{tag}"] = Vector((s * 0.490, -0.015, 0.340))
        pts[f"Hand_{tag}"] = Vector((s * 0.742, 0.010, 0.258))
        pts[f"UpperLeg_{tag}"] = Vector((s * 0.104, 0.0, -0.068))
        pts[f"LowerLeg_{tag}"] = Vector((s * 0.120, 0.008, -0.475))
        pts[f"Foot_{tag}"] = Vector((s * 0.130, -0.010, -0.845))
        pts[f"Toe_{tag}"] = Vector((s * 0.130, 0.145, -0.905))
        pts[f"Buckle_{tag}"] = Vector((s * 0.096, -0.156, 0.158))
        pts[f"BuckleEnd_{tag}"] = Vector((s * 0.099, -0.162, 0.072))
    return pts


def _add_ellipsoid(bm, center, radii, rot_euler=(0, 0, 0), u_seg=18, v_seg=12):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0)
    bmesh.ops.scale(bm, vec=radii, verts=ret["verts"])
    m = (
        Matrix.Translation(center)
        @ Matrix.Rotation(rot_euler[2], 4, "Z")
        @ Matrix.Rotation(rot_euler[1], 4, "Y")
        @ Matrix.Rotation(rot_euler[0], 4, "X")
    )
    bmesh.ops.transform(bm, matrix=m, verts=ret["verts"])
    return ret["verts"]


def _add_capsule(bm, p0, p1, r0, r1, segs=18):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-4:
        return
    u, v = _frame_from_dir(d)
    dn = d / length
    rings = []
    # Smooth capsule with hemispherical endcaps merged in
    prof = [
        (-r0 * 0.55, r0 * 0.48),
        (0.0, r0),
        (length * 0.35, r0 * 0.65 + r1 * 0.35),
        (length * 0.70, r0 * 0.30 + r1 * 0.70),
        (length, r1),
        (length + r1 * 0.55, r1 * 0.48),
    ]
    for along, rad in prof:
        c = v0 + dn * along
        ring = []
        for i in range(segs):
            a = (i / segs) * 2.0 * math.pi
            ring.append(bm.verts.new(c + (u * math.cos(a) + v * math.sin(a)) * rad))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]))
    c0 = bm.verts.new(v0 - dn * r0 * 0.75)
    c1 = bm.verts.new(v1 + dn * r1 * 0.75)
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((rings[0][j], rings[0][i], c0))
        bm.faces.new((rings[-1][i], rings[-1][j], c1))


# ---------------------------------------------------------------------------
# Crisp UV-Painted NumPy PBR Liveries (zero polygon stair-stepping!)
# ---------------------------------------------------------------------------

def _make_suit_atlas_texture(size=1024):
    """Front/Back planar atlas PBR livery for the remeshed seamless wingsuit.
    Front half (+Y): U in [0.00..0.50] maps X from [-0.80..+0.80].
    Back half  (-Y): U in [0.50..1.00] maps X from [-0.80..+0.80].
    V in [0.00..1.00] maps Z from [-0.90..+0.64].
    """
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]

    # Recover local (x, z) symmetrically on both front & back halves
    is_back = u >= 0.5
    u_local = np.where(is_back, (u - 0.5) * 2.0, u * 2.0)
    x = (u_local - 0.5) * 1.60  # -0.80 .. +0.80
    z = v * 1.54 - 0.90         # -0.90 .. +0.64
    ax = np.abs(x)

    navy = np.array([0.09, 0.20, 0.39], dtype=np.float32)
    navy_dark = np.array([0.055, 0.12, 0.24], dtype=np.float32)
    white = np.array([0.89, 0.87, 0.82], dtype=np.float32)
    gold = np.array([0.86, 0.58, 0.17], dtype=np.float32)
    charcoal = np.array([0.11, 0.13, 0.155], dtype=np.float32)
    seam_col = np.array([0.04, 0.08, 0.16], dtype=np.float32)

    rgb = np.broadcast_to(navy, (size, size, 3)).copy()

    # Smooth curved worn off-white sleeve panels (upper arm & forearm matching PDF Page 6!)
    sleeve_mask = (ax > 0.215) & (ax < 0.695) & (z > 0.18) & (z < 0.53)
    # Taper gold border neatly between shoulder blue and white sleeve
    gold_sleeve_in = (ax >= 0.202) & (ax <= 0.218) & (z > 0.22) & (z < 0.52)
    gold_cuff = (ax >= 0.695) & (ax <= 0.725) & (z > 0.18) & (z < 0.38)
    wrist_cuff = (ax > 0.725) & (z > 0.18) & (z < 0.38)

    # Outer thigh & calf speed stripe (sleek tapered curve)
    leg_white = (ax > 0.195) & (ax < 0.255) & (z > -0.78) & (z < -0.10)
    leg_gold = (ax > 0.185) & (ax <= 0.197) & (z > -0.78) & (z < -0.10)

    # Dark athletic side/core contour panels (makes torso look slim & sculpted!)
    side_panel = (ax > 0.115) & (ax < 0.205) & (z > -0.02) & (z < 0.34)
    # Knee reinforcement pads (front only — clean tailored silhouette!)
    knee_pad = (ax > 0.06) & (ax < 0.175) & (z > -0.54) & (z < -0.40) & (~is_back)
    # Collar dark gaiter
    collar = z > 0.525
    # Subtle chest seam & gold upper chest chevron piping
    chest_gold = (np.abs((z - (0.375 - ax * 0.16))) < 0.011) & (ax < 0.21)
    zipper = (ax < 0.008) & (z > 0.02) & (z < 0.53) & (~is_back)

    # Tailored vertical panel seams
    seam_torso = (np.abs(ax - 0.115) < 0.004) & (z > -0.05) & (z < 0.42)
    seam_belt = (np.abs(z - 0.07) < 0.006) & (ax < 0.20)
    seam_leg = (np.abs(ax - 0.108) < 0.004) & (z < -0.10) & (z > -0.82)
    seams = seam_torso | seam_belt | seam_leg

    rgb = np.where(side_panel[..., None], navy_dark, rgb)
    rgb = np.where(sleeve_mask[..., None], white, rgb)
    rgb = np.where(leg_white[..., None], white, rgb)
    rgb = np.where((gold_sleeve_in | gold_cuff | leg_gold | chest_gold)[..., None], gold, rgb)
    rgb = np.where((knee_pad | collar | wrist_cuff)[..., None], charcoal, rgb)
    rgb = np.where(zipper[..., None], np.array([0.24, 0.26, 0.28], dtype=np.float32), rgb)
    rgb = np.where(seams[..., None], seam_col, rgb)

    # Fine ripstop fabric weave + subtle cloth wrinkles
    gx = (np.abs(((u * 128.0) % 1.0) - 0.5) > 0.43).astype(np.float32)
    gy = (np.abs(((v * 128.0) % 1.0) - 0.5) > 0.43).astype(np.float32)
    rip = np.maximum(gx, gy)
    noise = C._tileable_fbm(size, size, seed=17, octaves=4, base_freq=8)
    wrinkle = np.sin((z * 42.0 + ax * 18.0) + noise * 2.5) * 0.5 + 0.5

    rgb *= (0.93 + 0.12 * noise)[..., None] * (0.96 + 0.06 * wrinkle)[..., None]
    height = rip * 0.36 + noise * 0.22 + wrinkle * 0.22
    height = np.where(seams, 0.06, height)
    height = np.where(zipper, 0.85, height)

    ao = np.where(seams, 0.58, 0.88 + 0.12 * wrinkle)
    rough = np.clip(0.56 - rip * 0.08 + (noise - 0.5) * 0.14 + np.where(knee_pad, 0.18, 0.0), 0.32, 0.90)
    metal = np.where(zipper, 0.65, 0.0).astype(np.float32)
    return C._pack_rgba(rgb), C.height_to_normal(height, 2.2), C._make_orm(ao, rough, metal)


def _make_wing_panel_texture(size=1024):
    """High-res 1024x1024 pressurized wingsuit wing membrane texture with ripstop weave,
    stitched baffle reinforcement tapes, diagonal tension creases & trailing-edge hem shading."""
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]

    navy = np.array([0.088, 0.195, 0.385], dtype=np.float32)
    white = np.array([0.895, 0.875, 0.825], dtype=np.float32)
    gold = np.array([0.86, 0.58, 0.17], dtype=np.float32)
    seam = np.array([0.035, 0.072, 0.155], dtype=np.float32)
    hem = np.array([0.06, 0.09, 0.16], dtype=np.float32)

    is_white = ((v > 0.10) & (v < 0.25) & (u > 0.14)) | ((u > 0.66) & (v < 0.58))
    is_gold = (v > 0.90) | ((v > 0.25) & (v < 0.28) & (u > 0.14))

    # 7 pressurized ram-air cells matching geometry n_ribs=7
    rib_u = (u * 7.0) % 1.0
    is_rib = (rib_u < 0.020) | (rib_u > 0.980)
    is_tape = ((rib_u < 0.042) | (rib_u > 0.958)) & (~is_rib)
    stitch_dash = is_tape & (np.sin(v * 210.0 * math.pi) > 0.15)
    rib_puff = 0.82 + 0.18 * np.sin(rib_u * math.pi)

    # Diagonal cloth tension creases radiating from wrist tip (u=1, v=0) & leading edge root (u=0, v=0)
    ang_tip = np.arctan2(v + 0.04, 1.04 - u)
    ang_root = np.arctan2(v + 0.04, u + 0.04)
    tension_tip = np.sin(ang_tip * 28.0) * 0.5 + 0.5
    tension_root = np.sin(ang_root * 22.0) * 0.5 + 0.5
    tension_mask = np.clip((v - 0.12) * 1.4, 0.0, 1.0) * (1.0 - v * 0.25)
    tension = (tension_tip * 0.6 + tension_root * 0.4) * tension_mask

    noise = C._tileable_fbm(size, size, seed=27, octaves=4, base_freq=10)
    gx = (np.abs(((u * 112.0) % 1.0) - 0.5) > 0.44).astype(np.float32)
    gy = (np.abs(((v * 112.0) % 1.0) - 0.5) > 0.44).astype(np.float32)
    rip = np.maximum(gx, gy)

    is_hem = v > 0.955
    rgb = np.where(is_white[..., None], white, navy)
    rgb = np.where(is_gold[..., None], gold, rgb)
    rgb = np.where(is_hem[..., None], hem, rgb)
    rgb = rgb * (0.91 + 0.14 * noise)[..., None] * rib_puff[..., None] * (0.93 + 0.12 * tension)[..., None]
    rgb = np.where(is_rib[..., None], seam * 0.82 + rgb * 0.18, rgb)
    rgb = np.where(stitch_dash[..., None], np.clip(rgb * 0.72 + 0.18, 0.0, 1.0), rgb)

    height = rip * 0.28 + noise * 0.16 + np.sin(rib_u * math.pi) * 0.38 + tension * 0.24
    height = np.where(is_rib, 0.06, height)
    height = np.where(stitch_dash, np.minimum(1.0, height + 0.20), height)
    ao = np.where(is_rib, 0.48, np.clip(0.80 + 0.16 * np.sin(rib_u * math.pi) + 0.08 * tension, 0.45, 1.0))
    rough = np.clip(0.56 - rip * 0.08 + (noise - 0.5) * 0.14 + np.where(is_tape, 0.12, 0.0), 0.30, 0.88)
    return C._pack_rgba(rgb), C.height_to_normal(height, 2.8), C._make_orm(ao, rough, 0.0)


def _make_helmet_livery(size=1024):
    """Crisp glossy aero helmet texture with razor-sharp crown stripe, gold pinstripes & matte chin vent.
    Spherical UV: U = atan2(x, -y) / (2pi) + 0.5 (so U=0.5 is rear -Y, U=0/1 is front +Y), V = asin(z/r)/pi + 0.5.
    """
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]

    # Angular distance from vertical centerline (front U=0/1, back U=0.5)
    du_back = np.abs(u - 0.5)
    du_front = np.minimum(u, 1.0 - u)
    du_center = np.minimum(du_back, du_front)

    navy = np.array([0.075, 0.165, 0.32], dtype=np.float32)
    white = np.array([0.92, 0.90, 0.85], dtype=np.float32)
    gold = np.array([0.86, 0.58, 0.17], dtype=np.float32)
    matte_dark = np.array([0.085, 0.095, 0.11], dtype=np.float32)

    rgb = np.broadcast_to(navy, (size, size, 3)).copy()
    # Fix back-center helmet stripe continuity + clean matte chinbar
    stripe_mask = (du_center < 0.026) & (v > 0.36) & (du_back < 0.10) | ((du_center < 0.026) & (v > 0.62))
    pin_mask = ((du_center >= 0.026) & (du_center < 0.036) & (v > 0.38) & (du_back < 0.10)) | ((du_center >= 0.026) & (du_center < 0.036) & (v > 0.62))
    # Subtle gold aero swoosh lines on helmet cheeks
    swoosh = (np.abs((v - (0.44 + (0.28 - np.abs(du_back - 0.25)) * 0.22))) < 0.008) & (du_back > 0.12) & (du_back < 0.42)
    # Matte chin intake vent grill & base rim
    chin_vent = (du_front < 0.10) & (v > 0.22) & (v < 0.35)
    vent_slats = chin_vent & (np.sin(v * 260.0) > 0.2)
    base_rim = v < 0.22

    rgb = np.where(stripe_mask[..., None], white, rgb)
    rgb = np.where((pin_mask | swoosh)[..., None], gold, rgb)
    rgb = np.where((chin_vent | base_rim)[..., None], matte_dark, rgb)
    rgb = np.where(vent_slats[..., None], matte_dark * 0.35, rgb)

    noise = C._tileable_fbm(size, size, seed=73, octaves=3, base_freq=16)
    rough = np.where(chin_vent | base_rim, 0.72, 0.18 + noise * 0.06).astype(np.float32)
    metal = np.where(chin_vent | base_rim, 0.15, 0.32).astype(np.float32)
    ao = np.where(vent_slats, 0.35, 0.96).astype(np.float32)
    height = np.where(vent_slats, 0.1, np.where(base_rim, 0.35, 0.55)).astype(np.float32)
    return C._pack_rgba(rgb), C.height_to_normal(height, 1.8), C._make_orm(ao, rough, metal)


# ---------------------------------------------------------------------------
# Mesh Builders
# ---------------------------------------------------------------------------

def _build_seamless_suit(pts, mat_suit, col):
    """Unified organic male athletic musculature via VOXEL REMESH + SMOOTH + DECIMATE."""
    bm = bmesh.new()

    # Athletic male proportions (broader V-taper shoulders, trim waist/hips — NO hourglass!)
    _add_ellipsoid(bm, (0, 0.004, 0.320), (0.218, 0.136, 0.190))       # Broad ribcage / lats
    _add_ellipsoid(bm, (0, 0.026, 0.345), (0.184, 0.116, 0.105))       # Pectorals
    _add_ellipsoid(bm, (0, -0.022, 0.345), (0.192, 0.116, 0.130))      # Upper back / scapulae
    _add_ellipsoid(bm, (0, 0.005, 0.155), (0.172, 0.118, 0.165))       # Athletic straight waist / core
    _add_ellipsoid(bm, (0, -0.008, -0.020), (0.168, 0.118, 0.128))     # Trim athletic pelvis / hips
    _add_capsule(bm, (0, 0.005, 0.435), (0, 0.010, 0.625), 0.108, 0.078)  # Neck column into helmet

    for s, tag in ((-1, "L"), (1, "R")):
        sh = pts[f"UpperArm_{tag}"]
        el = pts[f"LowerArm_{tag}"]
        wr = pts[f"Hand_{tag}"]
        hi = pts[f"UpperLeg_{tag}"]
        kn = pts[f"LowerLeg_{tag}"]
        an = pts[f"Foot_{tag}"]

        # Sloping trapezius muscle bridge (eliminates stepped shoulders!)
        _add_capsule(bm, (s * 0.065, 0.0, 0.505), sh + Vector((0, 0, 0.025)), 0.088, 0.086)
        # Deltoid cap
        _add_ellipsoid(bm, sh + Vector((-s * 0.010, 0.0, 0.005)), (0.095, 0.092, 0.092))
        # Upper arm & forearm
        _add_capsule(bm, sh, el, 0.079, 0.064)
        _add_capsule(bm, el, wr - (wr - el).normalized() * 0.012, 0.064, 0.045)
        # Glute bridge smoothly into athletic thigh & calf (zero boxy hip shelf!)
        _add_ellipsoid(bm, (s * 0.095, -0.045, -0.055), (0.105, 0.102, 0.105))
        _add_capsule(bm, hi + Vector((0, 0, 0.04)), kn, 0.108, 0.078)
        _add_capsule(bm, kn, an + Vector((0, 0, 0.05)), 0.076, 0.056)
        _add_ellipsoid(bm, kn.lerp(an, 0.30) + Vector((0, -0.018, 0)), (0.074, 0.078, 0.115))  # Calf muscle

    me = bpy.data.meshes.new("Wingsuit_Suit")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Wingsuit_Suit", me)
    C.link_to_collection(obj, col)

    # Fuse into one seamless high-resolution organic silhouette
    m_rem = obj.modifiers.new("Remesh", "REMESH")
    m_rem.mode = "VOXEL"
    m_rem.voxel_size = 0.011
    m_rem.use_smooth_shade = True

    m_sm = obj.modifiers.new("Smooth", "SMOOTH")
    m_sm.factor = 0.55
    m_sm.iterations = 14

    C.apply_modifiers(obj)

    # Decimate cleanly to ~16,000 tris for sculpted hero muscle/suit contours
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris > 16500:
        m_dec = obj.modifiers.new("Decimate", "DECIMATE")
        m_dec.ratio = 16000.0 / cur_tris
        C.apply_modifiers(obj)

    C.set_smooth(obj, True)

    # Deterministic Front/Back Planar Atlas UVs matching _make_suit_atlas_texture()
    bm_uv = bmesh.new()
    bm_uv.from_mesh(obj.data)
    uv_layer = bm_uv.loops.layers.uv.verify()
    for f in bm_uv.faces:
        # Use geometric centroid normal Y so legs stay consistently front/back mapped
        is_back = f.calc_center_median().y < 0.0
        for loop in f.loops:
            co = loop.vert.co
            u_norm = max(0.01, min(0.99, co.x / 1.60 + 0.5))
            u = 0.5 + u_norm * 0.5 if is_back else u_norm * 0.5
            v = max(0.01, min(0.99, (co.z + 0.90) / 1.54))
            loop[uv_layer].uv = (u, v)
    bm_uv.to_mesh(obj.data)
    bm_uv.free()
    obj.data.update()
    obj.data.materials.append(mat_suit)
    return obj


def _build_wings(pts, mat_wing, mat_suit_solid, mat_gold, col):
    """Separate sculpted double-sided 3-wing ram-air membranes with shape keys defaulted to 0.0."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    wing_meta = {}

    def _add_wing(name_tag, grid_u, grid_v, corner_fn, side_sign, n_ribs=5, thickness=0.032, dorsal_sign=-1.0):
        top_grid, bot_grid = [], []
        for iv in range(grid_v + 1):
            tv = iv / grid_v
            t_row, b_row = [], []
            for iu in range(grid_u + 1):
                tu = iu / grid_u
                co = corner_fn(tu, tv).copy()
                chord_prof = math.sin(min(1.0, tv ** 0.72) * math.pi) * (1.0 - 0.50 * tv)
                rib_lobe = abs(math.sin(tu * n_ribs * math.pi))
                scallop = (1.0 - rib_lobe) * 0.034 * (tv ** 2)
                if name_tag != "leg":
                    co.z += scallop * 0.65
                    co.x -= side_sign * scallop * 0.28
                else:
                    co.z += scallop * 0.75
                half_t = max(0.004, thickness * (0.35 + 0.65 * rib_lobe) * (0.45 + 0.55 * chord_prof) * 0.5)
                camber = dorsal_sign * 0.020 * math.sin(tv * math.pi) * (0.5 + 0.5 * rib_lobe)
                vt = bm.verts.new(co + Vector((0.0, camber + dorsal_sign * half_t, 0.0)))
                vb = bm.verts.new(co + Vector((0.0, camber - dorsal_sign * half_t, 0.0)))
                meta = {"type": name_tag, "tu": tu, "tv": tv, "side": side_sign, "rib": rib_lobe, "dorsal": dorsal_sign}
                wing_meta[vt] = {**meta, "layer": "top"}
                wing_meta[vb] = {**meta, "layer": "bot"}
                t_row.append(vt)
                b_row.append(vb)
            top_grid.append(t_row)
            bot_grid.append(b_row)

        def _uv(face, uvs):
            for loop, uv in zip(face.loops, uvs):
                loop[uv_layer].uv = uv

        mi = 0 if name_tag != "leg" else 1
        for iv in range(grid_v):
            v0, v1 = iv / grid_v, (iv + 1) / grid_v
            for iu in range(grid_u):
                u0, u1 = iu / grid_u, (iu + 1) / grid_u
                f1 = bm.faces.new((top_grid[iv][iu], top_grid[iv][iu + 1], top_grid[iv + 1][iu + 1], top_grid[iv + 1][iu]))
                f1.material_index = mi
                _uv(f1, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
                f2 = bm.faces.new((bot_grid[iv][iu + 1], bot_grid[iv][iu], bot_grid[iv + 1][iu], bot_grid[iv + 1][iu + 1]))
                f2.material_index = mi
                _uv(f2, ((u1, v0), (u0, v0), (u0, v1), (u1, v1)))

        for iu in range(grid_u):
            bm.faces.new((bot_grid[0][iu], bot_grid[0][iu + 1], top_grid[0][iu + 1], top_grid[0][iu])).material_index = 2
            bm.faces.new((top_grid[grid_v][iu], top_grid[grid_v][iu + 1], bot_grid[grid_v][iu + 1], bot_grid[grid_v][iu])).material_index = 2
        for iv in range(grid_v):
            bm.faces.new((top_grid[iv][0], bot_grid[iv][0], bot_grid[iv + 1][0], top_grid[iv + 1][0])).material_index = mi
            bm.faces.new((bot_grid[iv][grid_u], top_grid[iv][grid_u], top_grid[iv + 1][grid_u], bot_grid[iv + 1][grid_u])).material_index = 2

    for s, tag in ((-1, "L"), (1, "R")):
        sh = pts[f"UpperArm_{tag}"]
        el = pts[f"LowerArm_{tag}"]
        wr = pts[f"Hand_{tag}"]
        hip_side = Vector((s * 0.145, -0.022, -0.05))
        calf_side = Vector((s * 0.140, -0.018, -0.56))

        def _arm_co(tu, tv, _s=s, _sh=sh, _el=el, _wr=wr, _hip=hip_side, _calf=calf_side):
            le = _sh.lerp(_el, tu * 2.0) if tu < 0.5 else _el.lerp(_wr, (tu - 0.5) * 2.0)
            le = le + Vector((0.0, -0.010, -0.022))
            p_root = _hip.lerp(_calf, 0.72)
            p_mid = Vector((_s * 0.43, -0.050, -0.22))
            p_tip = _wr + Vector((-_s * 0.022, -0.018, -0.062))
            te = (1 - tu) ** 2 * p_root + 2 * (1 - tu) * tu * p_mid + tu ** 2 * p_tip
            co = le.lerp(te, tv)
            if tu < 0.20:
                body_edge = Vector((_s * 0.142, -0.015, le.z * (1 - tv) + _calf.z * tv))
                co = co.lerp(body_edge, (1.0 - tu / 0.20) ** 1.35)
            return co

        _add_wing(f"arm_{tag}", 36, 22, _arm_co, s, n_ribs=7, thickness=0.038, dorsal_sign=-1.0)

        # Sculpted 3D recessed leading-edge ram-air intake scoops under each arm wing
        for sc_i in range(2):
            tu_c = 0.30 + sc_i * 0.28
            sc_p = _arm_co(tu_c, 0.08) + Vector((0.0, 0.022, 0.0))
            ret_sc = bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=(0.075, 0.028, 0.032), verts=ret_sc["verts"])
            bmesh.ops.transform(bm, matrix=Matrix.Translation(sc_p) @ Matrix.Rotation(s * -0.25, 4, "Y"), verts=ret_sc["verts"])
            for f in {f for v in ret_sc["verts"] for f in v.link_faces}:
                f.material_index = 1
                for loop in f.loops:
                    loop[uv_layer].uv = (0.04, 0.04)

    crotch = Vector((0.0, -0.016, -0.115))
    l_ankle = Vector((-0.102, -0.018, -0.78))
    r_ankle = Vector((0.102, -0.018, -0.78))
    _add_wing("leg", 26, 16, lambda tu, tv: crotch.lerp(l_ankle, tv).lerp(crotch.lerp(r_ankle, tv), tu) - Vector((0, 0, math.sin(tu * math.pi) * 0.02 * tv)), 0.0, n_ribs=5, thickness=0.032, dorsal_sign=-1.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    meta_by_idx = {i: wing_meta[v] for i, v in enumerate(bm.verts) if v in wing_meta}

    me = bpy.data.meshes.new("Wingsuit_Wings")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Wingsuit_Wings", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    obj.data.materials.append(mat_wing)
    obj.data.materials.append(mat_suit_solid)
    obj.data.materials.append(mat_gold)

    sk_basis = obj.shape_key_add(name="Basis", from_mix=False)
    sk_inf = obj.shape_key_add(name="Wings_Inflated", from_mix=False)
    sk_drape = obj.shape_key_add(name="Wings_Draped", from_mix=False)
    sk_flut_a = obj.shape_key_add(name="Wings_FlutterA", from_mix=False)
    sk_flut_b = obj.shape_key_add(name="Wings_FlutterB", from_mix=False)

    for idx, meta in meta_by_idx.items():
        co = sk_basis.data[idx].co.copy()
        tu, tv, side, rib = meta["tu"], meta["tv"], meta["side"], meta["rib"]
        dorsal = meta["dorsal"]
        layer_sign = 1.0 if meta["layer"] == "top" else -1.0

        # Pronounced pressurized airfoil pillowing across all 7 ribs + scalloped TE tension
        puff = math.sin(tv * math.pi) * (0.30 + 0.70 * rib)
        te_snap = 0.014 * (1.0 - rib) * (tv ** 2)
        sk_inf.data[idx].co = co + Vector((0.0, dorsal * (0.032 * puff + 0.020 * puff * layer_sign), te_snap))

        # Authentic vertical multi-pleat gravity drapery when standing upright
        if meta["type"] != "leg":
            inward = Vector((side * 0.180, -0.048, co.z - 0.14 * tv))
            pleat = (math.sin(tu * 26.0 + side) * 0.020 + math.cos(tu * 13.0) * 0.010) * tv
            draped = co.lerp(inward, 0.76 * tv)
            draped.y += pleat
            draped.z -= 0.095 * tv
            sk_drape.data[idx].co = draped
        else:
            draped = co.copy()
            draped.y -= (0.028 * math.sin(tu * 22.0) + 0.010 * math.cos(tu * 9.0)) * tv
            draped.x *= 0.85
            sk_drape.data[idx].co = draped

        # Travelling cloth flutter waves concentrated smoothly across rear 45% of membrane
        rear_mask = max(0.0, (tv - 0.42) / 0.58)
        edge = rear_mask * rear_mask
        w_a = (math.sin(tu * 18.0 + tv * 9.0 + side * 0.8) * 0.62 + math.sin(tu * 34.0 - tv * 12.0) * 0.38) * 0.042 * edge
        w_b = (math.cos(tu * 23.0 - tv * 11.0 - side * 1.1) * 0.58 + math.sin(tu * 41.0 + tv * 14.0 + 1.3) * 0.42) * 0.042 * edge
        sk_flut_a.data[idx].co = co + Vector((0.0, w_a, w_a * 0.28))
        sk_flut_b.data[idx].co = co + Vector((0.0, w_b, -w_b * 0.28))

    C.set_all_shape_keys_zero(obj)
    return obj


def _build_helmet_and_visor(pts, mat_helmet, mat_visor, mat_rim, col):
    """Sleek Subsurf aero helmet with spherical-mapped crisp livery + panoramic mirror visor & gasket rim."""
    hc = pts["Head"] + Vector((0.0, 0.0, 0.116))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=28, radius=0.142)
    for v in bm.verts:
        v.co.x *= 0.90
        v.co.z *= 1.04
        if v.co.y < 0:
            v.co.y *= 1.24
            if 0.0 < v.co.z < 0.095:
                v.co.y -= (1.0 - min(1.0, abs(v.co.x) / 0.12)) * 0.036 * math.sin((v.co.z / 0.095) * math.pi)
        else:
            v.co.y *= 1.10
            if v.co.z < -0.02:
                v.co.y += 0.022 * (1.0 - min(1.0, abs(v.co.x) / 0.11))
                v.co.z -= 0.014
        if v.co.z < -0.115:
            v.co.z = -0.115 + (v.co.z + 0.115) * 0.30

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        # Handle UV seam wrapping cleanly for spherical projection
        raw_us = []
        for loop in f.loops:
            co = loop.vert.co
            r = max(1e-5, co.length)
            u = math.atan2(co.x, -co.y) / (2.0 * math.pi) + 0.5
            v = math.asin(max(-1.0, min(1.0, co.z / r))) / math.pi + 0.5
            raw_us.append((u, v))
        us = [p[0] for p in raw_us]
        fix_seam = (max(us) - min(us)) > 0.5
        for loop, (u, v) in zip(f.loops, raw_us):
            if fix_seam and u < 0.5:
                u += 1.0
            loop[uv_layer].uv = (u, v)

    me = bpy.data.meshes.new("Pilot_Helmet")
    bm.to_mesh(me)
    bm.free()
    helmet = bpy.data.objects.new("Pilot_Helmet", me)
    helmet.location = hc
    C.link_to_collection(helmet, col)
    C.set_smooth(helmet, True)
    helmet.data.materials.append(mat_helmet)

    # Large sweeping PANORAMIC mirror visor (matching PDF Page 6!)
    def _make_visor_shell(name, r_scale, phi_min, phi_max, theta_max, mat):
        bm_v = bmesh.new()
        n_u, n_v = 32, 16
        grid = []
        for iv in range(n_v + 1):
            tv = iv / n_v
            phi = phi_min + tv * (phi_max - phi_min)
            row = []
            for iu in range(n_u + 1):
                tu = iu / n_u
                theta = -theta_max + tu * (theta_max * 2.0)
                r = 0.145 * r_scale
                px = math.sin(theta) * math.cos(phi) * r * 0.905
                py = math.cos(theta) * math.cos(phi) * r * 1.13
                pz = math.sin(phi) * r * 1.01 + 0.014
                row.append(bm_v.verts.new((px, py, pz)))
            grid.append(row)
        for iv in range(n_v):
            for iu in range(n_u):
                bm_v.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))
        bmesh.ops.recalc_face_normals(bm_v, faces=bm_v.faces)
        me_v = bpy.data.meshes.new(name)
        bm_v.to_mesh(me_v)
        bm_v.free()
        obj_v = bpy.data.objects.new(name, me_v)
        obj_v.location = hc
        C.link_to_collection(obj_v, col)
        C.set_smooth(obj_v, True)
        C.smart_uv_box(obj_v, scale=3.0)
        obj_v.data.materials.append(mat)
        return obj_v

    visor_rim = _make_visor_shell("Pilot_VisorRim", 0.992, -0.44, 0.56, 1.38, mat_rim)
    visor = _make_visor_shell("Pilot_Visor", 1.012, -0.39, 0.51, 1.30, mat_visor)
    return helmet, visor_rim, visor


def _build_harness(suit_obj, mat_harness, mat_panel, mat_metal, mat_gold, col):
    """Surface-hugging shoulder/chest/waist straps via SHRINKWRAP + SOLIDIFY + crisp empty dorsal cradle."""
    # 1. Surface-wrapped straps (built as open flat ribbons, shrinkwrapped onto remeshed suit, then solidified!)
    bm_s = bmesh.new()

    def _add_strap_strip(points, width, normal_hint):
        half_w = width * 0.5
        rows = []
        for idx, p in enumerate(points):
            p = Vector(p)
            if idx == 0:
                t = (Vector(points[1]) - p).normalized()
            elif idx == len(points) - 1:
                t = (p - Vector(points[-2])).normalized()
            else:
                t = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()
            side = t.cross(Vector(normal_hint)).normalized()
            rows.append((bm_s.verts.new(p - side * half_w), bm_s.verts.new(p + side * half_w)))
        for i in range(len(rows) - 1):
            bm_s.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))

    for s in (-1, 1):
        # Continuous over-the-shoulder harness strap looping from chest up over trapezius down the back
        loop_pts = [
            (s * 0.100, 0.165, 0.100),
            (s * 0.102, 0.185, 0.255),
            (s * 0.102, 0.165, 0.405),
            (s * 0.100, 0.040, 0.495),
            (s * 0.100, -0.100, 0.460),
            (s * 0.100, -0.175, 0.340),
            (s * 0.100, -0.175, 0.185),
            (s * 0.100, -0.165, 0.085),
        ]
        _add_strap_strip(loop_pts, 0.048, (1, 0, 0))

    # Waist belt wrapping horizontally around torso (shrinkwraps tightly to waist!)
    belt_pts = []
    for i in range(25):
        a = (i / 24) * 2.0 * math.pi
        belt_pts.append((math.sin(a) * 0.23, math.cos(a) * 0.18, 0.115))
    _add_strap_strip(belt_pts, 0.044, (0, 0, 1))

    # Front chest cross strap
    _add_strap_strip([(-0.115, 0.185, 0.295), (0.0, 0.200, 0.295), (0.115, 0.185, 0.295)], 0.038, (0, 0, 1))

    me_s = bpy.data.meshes.new("_HarnessStraps")
    bm_s.to_mesh(me_s)
    bm_s.free()
    straps = bpy.data.objects.new("_HarnessStraps", me_s)
    C.link_to_collection(straps, col)

    m_sw = straps.modifiers.new("Shrinkwrap", "SHRINKWRAP")
    m_sw.target = suit_obj
    m_sw.wrap_method = "NEAREST_SURFACEPOINT"
    m_sw.offset = 0.008
    m_sol = straps.modifiers.new("Solidify", "SOLIDIFY")
    m_sol.thickness = 0.012
    m_sol.offset = 1.0
    C.apply_modifiers(straps)
    C.smart_uv_box(straps, scale=3.5)
    straps.data.materials.append(mat_harness)

    # 2. Dorsal Empty Cradle + hardware buckles (rigid precision pieces joined cleanly onto harness)
    bm = bmesh.new()

    def _add_box(size, loc, rot=(0, 0, 0), mi=0, bev=0.004):
        m = Matrix.Translation(loc) @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[2], 4, "Z")
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        bmesh.ops.scale(bm, vec=size, verts=verts)
        bmesh.ops.transform(bm, matrix=m, verts=verts)
        edges = list({e for v in verts for e in v.link_edges})
        b_ret = bmesh.ops.bevel(bm, geom=edges, offset=bev, segments=2, affect="EDGES", clamp_overlap=True)
        for f in b_ret["faces"]:
            f.material_index = mi
        for v in b_ret["verts"]:
            if v.is_valid:
                for f in v.link_faces:
                    f.material_index = mi

    # Chest quick-release buckle & shoulder riser rings
    _add_box((0.056, 0.024, 0.046), (0, 0.145, 0.295), (0, 0, 0), 2, 0.004)
    for s in (-1, 1):
        _add_box((0.044, 0.024, 0.040), (s * 0.102, 0.136, 0.370), (0, 0, 0), 2, 0.004)
        _add_box((0.026, 0.022, 0.050), (s * 0.102, -0.152, 0.365), (0, 0, 0), 3, 0.003)

    # Empty dorsal container cradle frame (high contrast off-white outline reads instantly in 1s!)
    _add_box((0.238, 0.020, 0.335), (0, -0.142, 0.258), (0, 0, 0), 0, 0.006)
    _add_box((0.250, 0.016, 0.020), (0, -0.152, 0.420), (0, 0, 0), 1, 0.003)
    _add_box((0.250, 0.016, 0.020), (0, -0.152, 0.095), (0, 0, 0), 1, 0.003)
    _add_box((0.020, 0.016, 0.338), (-0.116, -0.152, 0.258), (0, 0, 0), 1, 0.003)
    _add_box((0.020, 0.016, 0.338), (0.116, -0.152, 0.258), (0, 0, 0), 1, 0.003)
    _add_box((0.024, 0.012, 0.355), (0, -0.150, 0.258), (0, 0.58, 0), 0, 0.002)
    _add_box((0.024, 0.012, 0.355), (0, -0.150, 0.258), (0, -0.58, 0), 0, 0.002)
    _add_box((0.042, 0.016, 0.042), (0, -0.154, 0.258), (0, 0, 0), 2, 0.004)

    # Two loose swinging metal buckles hanging below dorsal cradle (weighted to Buckle_L / Buckle_R)
    for s in (-1, 1):
        _add_box((0.030, 0.014, 0.064), (s * 0.096, -0.158, 0.125), (0.12, 0, s * 0.06), 0, 0.003)
        _add_box((0.046, 0.018, 0.058), (s * 0.098, -0.164, 0.075), (0.18, 0, s * 0.08), 2, 0.005)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me_h = bpy.data.meshes.new("Pilot_Harness")
    bm.to_mesh(me_h)
    bm.free()
    cradle = bpy.data.objects.new("Pilot_Harness", me_h)
    C.link_to_collection(cradle, col)
    C.smart_uv_box(cradle, scale=3.5)
    for m in (mat_harness, mat_panel, mat_metal, mat_gold):
        cradle.data.materials.append(m)

    # Join straps into Pilot_Harness cleanly
    bpy.ops.object.select_all(action="DESELECT")
    straps.select_set(True)
    cradle.select_set(True)
    bpy.context.view_layer.objects.active = cradle
    bpy.ops.object.join()
    C.set_smooth(cradle, True)

    buckle_indices = {"L": set(), "R": set()}
    for i, v in enumerate(cradle.data.vertices):
        if v.co.y < -0.152 and v.co.z < 0.158:
            if v.co.x < -0.055:
                buckle_indices["L"].add(i)
            elif v.co.x > 0.055:
                buckle_indices["R"].add(i)
    return cradle, buckle_indices


def _build_gloves(pts, mat_glove, mat_metal, col):
    bm = bmesh.new()
    finger_specs = [
        ("Thumb", (-0.042, 0.022, -0.014), 0.042, 0.032, 0.012, 0.55),
        ("Index", (-0.032, 0.068, 0.002), 0.042, 0.032, 0.010, 0.10),
        ("Middle", (-0.011, 0.072, 0.004), 0.046, 0.035, 0.0105, 0.02),
        ("Ring", (0.012, 0.068, 0.002), 0.042, 0.032, 0.010, -0.06),
        ("Pinky", (0.032, 0.060, -0.002), 0.034, 0.026, 0.0088, -0.14),
    ]
    finger_bone_info = []

    for s, tag in ((-1, "L"), (1, "R")):
        wr = pts[f"Hand_{tag}"]
        el = pts[f"LowerArm_{tag}"]
        dir_arm = (wr - el).normalized()
        u_vec, v_vec = _frame_from_dir(dir_arm, Vector((0, 1, 0)))

        palm_c = wr + dir_arm * 0.046
        ret = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(0.034, 0.086, 0.084), verts=ret["verts"])
        b_ret = bmesh.ops.bevel(bm, geom=list({e for v in ret["verts"] for e in v.link_edges}), offset=0.010, segments=2, affect="EDGES", clamp_overlap=True)
        palm_verts = list({v for f in b_ret["faces"] for v in f.verts} | {v for v in b_ret["verts"] if v.is_valid})
        rot_m = Matrix((
            (u_vec.x, v_vec.x, dir_arm.x, palm_c.x),
            (u_vec.y, v_vec.y, dir_arm.y, palm_c.y),
            (u_vec.z, v_vec.z, dir_arm.z, palm_c.z),
            (0, 0, 0, 1),
        ))
        bmesh.ops.transform(bm, matrix=rot_m, verts=palm_verts)
        for f in b_ret["faces"]:
            f.material_index = 0

        kn_c = wr + dir_arm * 0.072 + u_vec * (0.018 * s)
        r_kn = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(0.014, 0.074, 0.024), verts=r_kn["verts"])
        rot_kn = Matrix((
            (u_vec.x, v_vec.x, dir_arm.x, kn_c.x),
            (u_vec.y, v_vec.y, dir_arm.y, kn_c.y),
            (u_vec.z, v_vec.z, dir_arm.z, kn_c.z),
            (0, 0, 0, 1),
        ))
        bmesh.ops.transform(bm, matrix=rot_kn, verts=r_kn["verts"])
        for v in r_kn["verts"]:
            for f in v.link_faces:
                f.material_index = 1

        for fname, (fy, fz, fx), l1, l2, rad, spread in finger_specs:
            base = wr + dir_arm * fz + v_vec * (fy * -1.0 if s < 0 else fy) + u_vec * (fx * s)
            fdir = (dir_arm + v_vec * (spread * (-1.0 if s < 0 else 1.0) * 0.35)).normalized()
            if fname == "Thumb":
                fdir = (dir_arm * 0.65 + v_vec * (0.75 * (1.0 if s > 0 else -1.0))).normalized()
            mid = base + fdir * l1
            tip = mid + (fdir + Vector((0, 0, -0.22))).normalized() * l2
            finger_bone_info.append((f"{fname}1_{tag}", f"{fname}2_{tag}", f"Hand_{tag}", base, mid, tip))
            _add_capsule(bm, base, mid, rad, rad * 0.90, segs=10)
            _add_capsule(bm, mid, tip, rad * 0.90, rad * 0.72, segs=10)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Pilot_Gloves")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Pilot_Gloves", me)
    C.link_to_collection(obj, col)
    C.set_smooth(obj, True)
    C.smart_uv_box(obj, scale=5.0)
    obj.data.materials.append(mat_glove)
    obj.data.materials.append(mat_metal)
    return obj, finger_bone_info


def _build_boots(pts, mat_boot, mat_sole, mat_gold, col):
    """Organic remeshed hiking boot upper + dark charcoal rubber sole & deep 3D Vibram lugs."""
    bm_up = bmesh.new()
    for s, tag in ((-1, "L"), (1, "R")):
        a = pts[f"Foot_{tag}"]
        cx = a.x
        _add_capsule(bm_up, (cx, a.y - 0.008, a.z + 0.01), (cx, a.y - 0.006, a.z + 0.132), 0.062, 0.060, segs=16)
        _add_ellipsoid(bm_up, (cx, a.y + 0.065, a.z - 0.025), (0.060, 0.128, 0.056))
        _add_ellipsoid(bm_up, (cx, a.y - 0.032, a.z - 0.012), (0.058, 0.064, 0.060))

    me_up = bpy.data.meshes.new("_BootUpper")
    bm_up.to_mesh(me_up)
    bm_up.free()
    up = bpy.data.objects.new("_BootUpper", me_up)
    C.link_to_collection(up, col)
    m_rem = up.modifiers.new("Remesh", "REMESH")
    m_rem.mode = "VOXEL"
    m_rem.voxel_size = 0.010
    m_rem.use_smooth_shade = True
    m_sm = up.modifiers.new("Smooth", "SMOOTH")
    m_sm.factor = 0.5
    m_sm.iterations = 8
    C.apply_modifiers(up)
    m_dec = up.modifiers.new("Decimate", "DECIMATE")
    cur_t = sum(len(p.vertices) - 2 for p in up.data.polygons)
    if cur_t > 2200:
        m_dec.ratio = 2000.0 / cur_t
        C.apply_modifiers(up)
    C.smart_uv_box(up, scale=4.5)
    up.data.materials.append(mat_boot)

    # Sole base + crisp deep Vibram tread lugs + subtle heel accent
    bm = bmesh.new()

    def _add_lug(size, loc, mi=1, bev=0.004):
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        bmesh.ops.scale(bm, vec=size, verts=verts)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc), verts=verts)
        b_ret = bmesh.ops.bevel(bm, geom=list({e for v in verts for e in v.link_edges}), offset=bev, segments=2, affect="EDGES", clamp_overlap=True)
        for f in b_ret["faces"]:
            f.material_index = mi
        for v in b_ret["verts"]:
            if v.is_valid:
                for f in v.link_faces:
                    f.material_index = mi

    for s, tag in ((-1, "L"), (1, "R")):
        a = pts[f"Foot_{tag}"]
        cx = a.x
        _add_lug((0.118, 0.258, 0.022), (cx, a.y + 0.056, a.z - 0.074), 1, 0.006)
        _add_lug((0.036, 0.014, 0.036), (cx, a.y - 0.074, a.z + 0.092), 2, 0.003)  # Subtle pull tab
        _add_lug((0.119, 0.260, 0.007), (cx, a.y + 0.056, a.z - 0.062), 2, 0.002)  # Thin tan welt line
        for row_idx in range(6):
            ly = a.y - 0.052 + row_idx * 0.042
            if row_idx == 2:
                continue
            for sl in (-1, 1):
                _add_lug((0.042, 0.026, 0.015), (cx + sl * 0.029, ly, a.z - 0.087), 1, 0.003)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me_s = bpy.data.meshes.new("Pilot_Boots")
    bm.to_mesh(me_s)
    bm.free()
    sole = bpy.data.objects.new("Pilot_Boots", me_s)
    C.link_to_collection(sole, col)
    C.smart_uv_box(sole, scale=5.0)
    for m in (mat_boot, mat_sole, mat_gold):
        sole.data.materials.append(m)

    bpy.ops.object.select_all(action="DESELECT")
    up.select_set(True)
    sole.select_set(True)
    bpy.context.view_layer.objects.active = sole
    bpy.ops.object.join()
    C.set_smooth(sole, True)
    return sole


def _build_armature(pts, finger_info, col):
    arm_data = bpy.data.armatures.new("PilotArmature")
    arm_obj = bpy.data.objects.new("PilotArmature", arm_data)
    C.link_to_collection(arm_obj, col)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def _bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    _bone("Root", pts["Root"], pts["Root"] + Vector((0, 0, 0.18)))
    _bone("Hips", pts["Hips"], pts["Spine"], "Root")
    _bone("Spine", pts["Spine"], pts["Spine1"], "Hips", True)
    _bone("Spine1", pts["Spine1"], pts["Spine2"], "Spine", True)
    _bone("Spine2", pts["Spine2"], pts["Neck"], "Spine1", True)
    _bone("Neck", pts["Neck"], pts["Head"], "Spine2", True)
    _bone("Head", pts["Head"], pts["HeadTop"], "Neck", True)

    for s, tag in ((-1, "L"), (1, "R")):
        _bone(f"Shoulder_{tag}", pts[f"Shoulder_{tag}"], pts[f"UpperArm_{tag}"], "Spine2")
        _bone(f"UpperArm_{tag}", pts[f"UpperArm_{tag}"], pts[f"LowerArm_{tag}"], f"Shoulder_{tag}", True)
        _bone(f"LowerArm_{tag}", pts[f"LowerArm_{tag}"], pts[f"Hand_{tag}"], f"UpperArm_{tag}", True)
        h_dir = (pts[f"Hand_{tag}"] - pts[f"LowerArm_{tag}"]).normalized()
        _bone(f"Hand_{tag}", pts[f"Hand_{tag}"], pts[f"Hand_{tag}"] + h_dir * 0.085, f"LowerArm_{tag}", True)
        _bone(f"Buckle_{tag}", pts[f"Buckle_{tag}"], pts[f"BuckleEnd_{tag}"], "Spine2")
        _bone(f"UpperLeg_{tag}", pts[f"UpperLeg_{tag}"], pts[f"LowerLeg_{tag}"], "Hips")
        _bone(f"LowerLeg_{tag}", pts[f"LowerLeg_{tag}"], pts[f"Foot_{tag}"], f"UpperLeg_{tag}", True)
        _bone(f"Foot_{tag}", pts[f"Foot_{tag}"], pts[f"Toe_{tag}"], f"LowerLeg_{tag}", True)
        _bone(f"Toe_{tag}", pts[f"Toe_{tag}"], pts[f"Toe_{tag}"] + Vector((0, 0.06, 0)), f"Foot_{tag}", True)

    for b1, b2, parent_hand, base, mid, tip in finger_info:
        _bone(b1, base, mid, parent_hand)
        _bone(b2, mid, tip, b1, True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def _bind_weights_analytical(mesh_obj, arm_obj, bone_segments, fixed_bone=None, special_override=None):
    vg_map = {bname: mesh_obj.vertex_groups.new(name=bname) for bname in arm_obj.data.bones.keys()}
    verts = mesh_obj.data.vertices
    if fixed_bone is not None:
        vg_map[fixed_bone].add(list(range(len(verts))), 1.0, "REPLACE")
    else:
        for i, v in enumerate(verts):
            if special_override and i in special_override:
                vg_map[special_override[i]].add([i], 1.0, "REPLACE")
                continue
            p = mesh_obj.matrix_world @ v.co
            scores = []
            for bname, a, b, falloff in bone_segments:
                d, _ = _dist_point_to_segment(p, a, b)
                scores.append((1.0 / ((d / falloff) ** 3.2 + 0.015), bname))
            scores.sort(key=lambda x: x[0], reverse=True)
            top = scores[:4]
            total = sum(w for w, _ in top)
            for w, bname in top:
                nw = w / total
                if nw > 0.015:
                    vg_map[bname].add([i], nw, "REPLACE")

    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True


def build():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("Pilot")

    suit_a, suit_n, suit_orm = _make_suit_atlas_texture(1024)
    mat_suit = C.make_pbr_material("PilotSuitBlue", suit_a, suit_n, suit_orm, sheen=0.26, normal_strength=0.52)

    ss_a, ss_n, ss_orm = C.gen_ripstop_nylon((0.09, 0.20, 0.39), size=512, grid_freq=60, seed=19, rough_base=0.58)
    mat_suit_solid = C.make_pbr_material("PilotSuitSolid", ss_a, ss_n, ss_orm, sheen=0.25, normal_strength=0.45, double_sided=True)

    pan_a, pan_n, pan_orm = C.gen_ripstop_nylon((0.89, 0.87, 0.82), size=512, grid_freq=60, seed=23, rough_base=0.56)
    mat_panel = C.make_pbr_material("PilotPanelWhite", pan_a, pan_n, pan_orm, sheen=0.22, normal_strength=0.38)

    trim_a, trim_n, trim_orm = C.gen_cordura_fabric((0.86, 0.58, 0.17), size=256, weave_freq=64, seed=31, rough_base=0.48)
    mat_trim = C.make_pbr_material("PilotTrimGold", trim_a, trim_n, trim_orm, normal_strength=0.30)

    wing_a, wing_n, wing_orm = _make_wing_panel_texture(1024)
    mat_wing = C.make_pbr_material("PilotWingPanel", wing_a, wing_n, wing_orm, sheen=0.25, normal_strength=0.48, double_sided=True)

    har_a, har_n, har_orm = C.gen_cordura_fabric((0.12, 0.14, 0.165), size=512, weave_freq=96, seed=41, rough_base=0.76)
    mat_harness = C.make_pbr_material("PilotHarness", har_a, har_n, har_orm, normal_strength=0.50)

    met_a, met_n, met_orm = C.gen_aircraft_hull((0.72, 0.76, 0.80), size=256, panel_cols=2, panel_rows=2, grime=0.10, metal_base=0.94, rough_base=0.22, seed=47)
    mat_metal = C.make_pbr_material("PilotBuckleMetal", met_a, met_n, met_orm, normal_strength=0.22)

    glv_a, glv_n, glv_orm = C.gen_leather_tread((0.14, 0.16, 0.185), size=512, seed=53, rough_base=0.68)
    mat_glove = C.make_pbr_material("PilotGlove", glv_a, glv_n, glv_orm, normal_strength=0.58)

    bt_a, bt_n, bt_orm = C.gen_leather_tread((0.15, 0.16, 0.175), size=512, seed=59, rough_base=0.80)
    mat_boot = C.make_pbr_material("PilotBoot", bt_a, bt_n, bt_orm, normal_strength=0.68)

    sl_a, sl_n, sl_orm = C.gen_leather_tread((0.20, 0.19, 0.18), size=256, seed=61, rough_base=0.88)
    mat_sole = C.make_pbr_material("PilotSole", sl_a, sl_n, sl_orm, normal_strength=0.78)

    hel_a, hel_n, hel_orm = _make_helmet_livery(1024)
    mat_helmet = C.make_pbr_material("PilotHelmet", hel_a, hel_n, hel_orm, coat=0.90, coat_roughness=0.06, normal_strength=0.35)

    mat_rim = C.make_pbr_material("PilotVisorRim", base_color=(0.06, 0.07, 0.08, 1.0), roughness=0.62, metallic=0.12)
    mat_visor = C.make_pbr_material(
        "PilotVisor",
        base_color=(0.34, 0.66, 0.94, 1.0),
        roughness=0.03,
        metallic=0.97,
        coat=1.0,
        coat_roughness=0.015,
    )

    pts = _joint_coords()
    suit = _build_seamless_suit(pts, mat_suit, col)
    wings = _build_wings(pts, mat_wing, mat_suit_solid, mat_trim, col)
    helmet, visor_rim, visor = _build_helmet_and_visor(pts, mat_helmet, mat_visor, mat_rim, col)
    harness, buckle_indices = _build_harness(suit, mat_harness, mat_panel, mat_metal, mat_trim, col)
    gloves, finger_info = _build_gloves(pts, mat_glove, mat_metal, col)
    boots = _build_boots(pts, mat_boot, mat_sole, mat_trim, col)
    arm_obj = _build_armature(pts, finger_info, col)

    def _seg(name, a, b, falloff=0.14):
        return (name, pts[a], pts[b], falloff)

    body_segs = [
        _seg("Hips", "Hips", "Spine", 0.16),
        _seg("Spine", "Spine", "Spine1", 0.16),
        _seg("Spine1", "Spine1", "Spine2", 0.18),
        _seg("Spine2", "Spine2", "Neck", 0.18),
        _seg("Neck", "Neck", "Head", 0.10),
        _seg("Shoulder_L", "Shoulder_L", "UpperArm_L", 0.13),
        _seg("UpperArm_L", "UpperArm_L", "LowerArm_L", 0.13),
        _seg("LowerArm_L", "LowerArm_L", "Hand_L", 0.13),
        _seg("Shoulder_R", "Shoulder_R", "UpperArm_R", 0.13),
        _seg("UpperArm_R", "UpperArm_R", "LowerArm_R", 0.13),
        _seg("LowerArm_R", "LowerArm_R", "Hand_R", 0.13),
        _seg("UpperLeg_L", "UpperLeg_L", "LowerLeg_L", 0.15),
        _seg("LowerLeg_L", "LowerLeg_L", "Foot_L", 0.14),
        _seg("UpperLeg_R", "UpperLeg_R", "LowerLeg_R", 0.15),
        _seg("LowerLeg_R", "LowerLeg_R", "Foot_R", 0.14),
    ]
    _bind_weights_analytical(suit, arm_obj, body_segs)
    _bind_weights_analytical(wings, arm_obj, body_segs)
    _bind_weights_analytical(helmet, arm_obj, [], fixed_bone="Head")
    _bind_weights_analytical(visor_rim, arm_obj, [], fixed_bone="Head")
    _bind_weights_analytical(visor, arm_obj, [], fixed_bone="Head")

    harness_override = {vi: "Buckle_L" for vi in buckle_indices["L"]}
    harness_override.update({vi: "Buckle_R" for vi in buckle_indices["R"]})
    _bind_weights_analytical(harness, arm_obj, [
        _seg("Hips", "Hips", "Spine", 0.18),
        _seg("Spine", "Spine", "Spine1", 0.18),
        _seg("Spine1", "Spine1", "Spine2", 0.18),
        _seg("Spine2", "Spine2", "Neck", 0.18),
    ], special_override=harness_override)

    glove_segs = [
        ("Hand_L", pts["Hand_L"], pts["Hand_L"] + (pts["Hand_L"] - pts["LowerArm_L"]).normalized() * 0.06, 0.055),
        ("Hand_R", pts["Hand_R"], pts["Hand_R"] + (pts["Hand_R"] - pts["LowerArm_R"]).normalized() * 0.06, 0.055),
    ]
    for b1, b2, _, base, mid, tip in finger_info:
        glove_segs.append((b1, base, mid, 0.025))
        glove_segs.append((b2, mid, tip, 0.025))
    _bind_weights_analytical(gloves, arm_obj, glove_segs)
    _bind_weights_analytical(boots, arm_obj, [], special_override={i: ("Foot_L" if v.co.x < 0 else "Foot_R") for i, v in enumerate(boots.data.vertices)})

    bp_mount = C.add_empty("BackPackMount", (0.0, -0.175, 0.258), size=0.10, col=col)
    bp_mount.parent = arm_obj
    bp_mount.parent_type = "BONE"
    bp_mount.parent_bone = "Spine2"
    bpy.context.view_layer.update()
    bp_mount.location = Vector((0.0, -0.175, 0.258)) - (arm_obj.matrix_world @ arm_obj.data.bones["Spine2"].tail_local)

    C.set_all_shape_keys_zero(wings)
    meshes = [suit, wings, helmet, visor_rim, visor, harness, gloves, boots]
    export_objs = [arm_obj] + meshes + [bp_mount]

    blend_path = os.path.join(C.BLEND_DIR, "pilot.blend")
    glb_path = os.path.join(C.MODEL_DIR, "pilot.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(export_objs, glb_path, export_skins=True, export_morph=True, export_apply=False)

    # Preview 1: Neutral glide back-3/4 chase camera angle
    C.render_preview((1.15, -2.55, 0.40), (0.0, 0.0, -0.02), os.path.join(C.SCRATCH_DIR, "preview_pilot_back.png"), lens=46, res=(920, 760), bg_color=(0.09, 0.13, 0.18), key_strength=1.8, fill_strength=0.9, rim_strength=2.2, world_strength=0.52)

    # Preview 2: Front-3/4 close-up (panoramic visor, helmet livery, shoulders, harness, gloves)
    C.render_preview((1.05, 2.25, 0.45), (0.0, 0.02, 0.24), os.path.join(C.SCRATCH_DIR, "preview_pilot_front.png"), lens=50, res=(920, 760), bg_color=(0.09, 0.13, 0.18), key_strength=1.8, fill_strength=0.9, rim_strength=2.2, world_strength=0.52)

    # Preview 3: Door-stance pose test (Wings_Draped=1.0 + lowered left arm + reaching right arm)
    wings.data.shape_keys.key_blocks["Wings_Draped"].value = 1.0
    pb = arm_obj.pose.bones
    pb["UpperArm_L"].rotation_mode = "XYZ"
    pb["UpperArm_L"].rotation_euler = (-0.20, 0.0, -0.62)
    pb["UpperArm_R"].rotation_mode = "XYZ"
    pb["UpperArm_R"].rotation_euler = (0.55, 0.20, 0.35)
    pb["LowerArm_R"].rotation_mode = "XYZ"
    pb["LowerArm_R"].rotation_euler = (0.35, 0.0, 0.15)
    pb["Head"].rotation_mode = "XYZ"
    pb["Head"].rotation_euler = (0.0, 0.0, -0.22)
    bpy.context.view_layer.update()
    C.render_preview((1.25, -2.50, 0.35), (0.0, 0.0, 0.02), os.path.join(C.SCRATCH_DIR, "preview_pilot_draped.png"), lens=46, res=(920, 760), bg_color=(0.09, 0.13, 0.18), key_strength=1.8, fill_strength=0.9, rim_strength=2.2, world_strength=0.52)

    C.set_all_shape_keys_zero(wings)
    for b in pb:
        b.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()

    stats = C.collect_mesh_stats(export_objs)
    stats["unweighted_verts"] = {m.name: sum(1 for v in m.data.vertices if len(v.groups) == 0) for m in meshes if any(len(v.groups) == 0 for v in m.data.vertices)}
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


if __name__ == "__main__":
    print(build())
