"""Batch 2B: Fjord Hero Props (fjord_portaledge.glb & fjord_fishing_boat.glb).

1. fjord_portaledge.glb (PDF Page 5 row 02 & Page 7 bottom left):
   - Alpine amber-gold & charcoal hanging portaledge tent (~4.2m H x 3.2m W x 2.2m D).
   - Pyramidal rainfly canopy with rib seams, aluminum cot frame, warm-lit open flap interior,
     2 hanging haul bags, master carabiner + 4 suspension straps + twin +14m climbing ropes.
   - Origin at back cliff-contact center (0, 0, 0); protrudes toward +X off left cliff wall.

2. fjord_fishing_boat.glb (PDF Page 7 top shoreline):
   - Nordic white/navy coastal fishing trawler (~8.8m long, pointing +Y Blender -> -Z Three.js, Z=0 waterline).
   - Curved lofted flared hull, dark anti-fouling lower hull, navy boot stripe, timber plank deck,
     gunwale rail, rubber fenders, enclosed wheelhouse with dark windows, mast + radar + amber life buoy,
     aft fish crates & coiled rope.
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


def _make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bev=0.015, segs=2, mat=None, col=None, uv_scale=1.2):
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


def _make_cyl(name, r1, r2, depth, segs, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, col=None, uv_scale=1.5):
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


def _make_rope(name, p0, p1, radius, segs, mat, col):
    v0, v1 = Vector(p0), Vector(p1)
    d = (v1 - v0)
    rot = d.normalized().to_track_quat("Z", "X").to_euler()
    return _make_cyl(name, radius, radius, d.length, segs, (v0 + v1) * 0.5, rot, mat, col, uv_scale=2.0)


def build_portaledge():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordPortaledge")

    fly_a, fly_n, fly_orm = C.gen_ripstop_nylon((0.90, 0.58, 0.10), size=512, grid_freq=48, seed=401, rough_base=0.56)
    mat_fly = C.make_pbr_material("PortaledgeAmber", fly_a, fly_n, fly_orm, sheen=0.20, normal_strength=0.55, double_sided=True)

    dk_a, dk_n, dk_orm = C.gen_cordura_fabric((0.14, 0.16, 0.19), size=256, weave_freq=72, seed=407, rough_base=0.76)
    mat_dark = C.make_pbr_material("PortaledgeCharcoal", dk_a, dk_n, dk_orm, normal_strength=0.5)

    bag_a, bag_n, bag_orm = C.gen_cordura_fabric((0.20, 0.34, 0.42), size=256, weave_freq=64, seed=413, rough_base=0.70)
    mat_bag = C.make_pbr_material("PortaledgeHaulBag", bag_a, bag_n, bag_orm, normal_strength=0.5)

    mat_metal = C.make_pbr_material("PortaledgeAluminum", base_color=(0.74, 0.77, 0.80, 1.0), roughness=0.26, metallic=0.92)
    mat_rope = C.make_pbr_material("PortaledgeRope", base_color=(0.82, 0.78, 0.70, 1.0), roughness=0.86, metallic=0.0)
    mat_glow = C.make_pbr_material(
        "PortaledgeLanternWarm",
        base_color=(1.0, 0.84, 0.52, 1.0),
        roughness=0.25,
        emission_color=(1.0, 0.72, 0.32, 1.0),
        emission_strength=4.8,
    )

    objs = []

    # Tent sits protruding toward +X off cliff wall (X=0 back face, tent center X=1.25)
    cx, cy = 1.25, 0.0
    hw_x, hw_y = 1.15, 1.65  # 2.3m deep x 3.3m wide cot platform

    # 1. Aluminum perimeter cot platform frame & reinforced dark canvas floor
    objs.append(_make_box("Ledge_Floor", (hw_x * 2, hw_y * 2, 0.14), (cx, cy, 0.0), bev=0.03, mat=mat_dark, col=col))
    for s in (-1, 1):
        objs.append(_make_cyl(f"Ledge_RailY_{s}", 0.055, 0.055, hw_y * 2 + 0.12, 10, (cx + s * hw_x, cy, 0.0), (math.pi * 0.5, 0, 0), mat_metal, col))
        objs.append(_make_cyl(f"Ledge_RailX_{s}", 0.055, 0.055, hw_x * 2 + 0.12, 10, (cx, cy + s * hw_y, 0.0), (0, math.pi * 0.5, 0), mat_metal, col))

    # 2. Sculpted pyramidal taut pitched rainfly canopy (ridge apex at Z=2.35!)
    apex = Vector((cx - 0.12, cy, 2.38))
    c_bl = Vector((cx - hw_x, cy - hw_y, 0.06))
    c_br = Vector((cx + hw_x, cy - hw_y, 0.06))
    c_fr = Vector((cx + hw_x, cy + hw_y, 0.06))
    c_fl = Vector((cx - hw_x, cy + hw_y, 0.06))

    bm_t = bmesh.new()
    # Slight mid-height flare for realistic taut rainfly tent walls
    def _add_tent_face(p0, p1, p_top, mat_idx=0, inward_curve=-0.06):
        n_u, n_v = 5, 5
        grid = []
        for iv in range(n_v + 1):
            tv = iv / n_v
            row = []
            for iu in range(n_u + 1):
                tu = iu / n_u
                base = p0.lerp(p1, tu)
                co = base.lerp(p_top, tv)
                # Subtle taut wind-pressed concavity on fabric walls
                sag = math.sin(tu * math.pi) * math.sin(tv * math.pi) * inward_curve
                n_out = (p1 - p0).cross(p_top - p0).normalized()
                row.append(bm_t.verts.new(co + n_out * sag))
            grid.append(row)
        for iv in range(n_v):
            for iu in range(n_u):
                f = bm_t.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))
                f.material_index = mat_idx

    _add_tent_face(c_bl, c_br, apex, 0, -0.05)
    _add_tent_face(c_br, c_fr, apex, 0, -0.06)
    _add_tent_face(c_fr, c_fl, apex, 0, -0.05)
    _add_tent_face(c_fl, c_bl, apex, 0, -0.03)
    bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces)
    me_t = bpy.data.meshes.new("Ledge_Rainfly")
    bm_t.to_mesh(me_t)
    bm_t.free()
    rainfly = bpy.data.objects.new("Ledge_Rainfly", me_t)
    C.link_to_collection(rainfly, col)
    C.set_smooth(rainfly, True)
    C.smart_uv_box(rainfly, scale=0.8)
    rainfly.data.materials.append(mat_fly)
    objs.append(rainfly)

    # Dark reinforced corner rib seams & cozy warm-lit window flap facing viewer (+X)
    for corner, cname in ((c_bl, "BL"), (c_br, "BR"), (c_fr, "FR"), (c_fl, "FL")):
        objs.append(_make_rope(f"Ledge_Seam_{cname}", corner, apex, 0.036, 8, mat_dark, col))
        objs.append(_make_rope(f"Ledge_Strap_{cname}", corner + Vector((0, 0, 0.04)), apex + Vector((0, 0, 0.42)), 0.025, 6, mat_dark, col))

    # Warm glowing tent window seated tightly flush against pyramidal sloped face!
    # Slope angle of +X face: dx = 1.27m over dz = 2.32m -> tilt around Y = atan2(-1.27, 2.32) ≈ -0.50 rad
    objs.append(_make_box("Ledge_WindowFrame", (0.08, 1.08, 0.68), (cx + 0.62, cy, 0.90), (0, -0.50, 0), bev=0.02, mat=mat_dark, col=col))
    objs.append(_make_box("Ledge_WindowGlow", (0.05, 0.92, 0.52), (cx + 0.66, cy, 0.90), (0, -0.50, 0), bev=0.01, mat=mat_glow, col=col))

    # 3. Master-point carabiner anchor & twin climbing ropes running +14m upward to cliff bolts
    master_p = apex + Vector((0, 0, 0.45))
    objs.append(_make_cyl("Ledge_MasterRing", 0.14, 0.14, 0.07, 16, master_p, (math.pi * 0.5, 0, 0), mat_metal, col))
    objs.append(_make_rope("Ledge_RopeA", master_p, (-0.15, -0.9, 14.5), 0.038, 8, mat_rope, col))
    objs.append(_make_rope("Ledge_RopeB", master_p, (-0.15, 0.9, 14.5), 0.038, 8, mat_rope, col))

    # 4. Two hanging haul bags dangling cleanly beneath the cot platform
    for idx, (hy, drop) in enumerate(((-0.78, -1.75), (0.55, -1.45))):
        objs.append(_make_rope(f"Ledge_BagStrap_{idx}", (cx - 0.15, hy, -0.04), (cx - 0.15, hy, drop + 0.55), 0.022, 6, mat_dark, col))
        objs.append(_make_cyl(f"Ledge_HaulBag_{idx}", 0.28, 0.34, 1.25, 14, (cx - 0.15, hy, drop), (0.05, 0.08 * (1 if idx == 0 else -1), 0), mat_bag, col))
        objs.append(_make_cyl(f"Ledge_HaulCap_{idx}", 0.35, 0.32, 0.14, 14, (cx - 0.15, hy, drop + 0.62), (0.05, 0.08 * (1 if idx == 0 else -1), 0), mat_dark, col))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_portaledge.blend")
    glb_path = os.path.join(C.MODEL_DIR, "fjord_portaledge.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    C.render_preview(
        cam_pos=(7.8, -6.2, 2.2),
        target_pos=(1.1, 0.0, 0.9),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_portaledge.png"),
        lens=36,
        res=(960, 720),
        bg_color=(0.30, 0.42, 0.56),
        key_strength=2.0,
        fill_strength=0.95,
        rim_strength=1.8,
        world_strength=0.62,
    )

    stats = C.collect_mesh_stats(objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_fishing_boat():
    C.ensure_dirs()
    C.reset_scene()
    col = C.get_or_create_collection("FjordFishingBoat")

    wht_a, wht_n, wht_orm = C.gen_timber_planks((0.88, 0.86, 0.80), size=512, plank_count=12, vertical=False, seed=421)
    mat_white = C.make_pbr_material("BoatWhiteHull", wht_a, wht_n, wht_orm, coat=0.22, coat_roughness=0.28, normal_strength=0.45)

    nav_a, nav_n, nav_orm = C.gen_timber_planks((0.12, 0.24, 0.36), size=512, plank_count=12, vertical=False, seed=427)
    mat_navy = C.make_pbr_material("BoatNavyTrim", nav_a, nav_n, nav_orm, coat=0.28, coat_roughness=0.25, normal_strength=0.40)

    dk_a, dk_n, dk_orm = C.gen_timber_planks((0.42, 0.30, 0.19), size=512, plank_count=10, vertical=True, seed=433)
    mat_deck = C.make_pbr_material("BoatTeakDeck", dk_a, dk_n, dk_orm, normal_strength=0.62)

    mat_glass = C.make_pbr_material("BoatGlass", base_color=(0.06, 0.13, 0.19, 1.0), roughness=0.06, metallic=0.88, coat=1.0, coat_roughness=0.02)
    mat_dark = C.make_pbr_material("BoatDarkRubber", base_color=(0.12, 0.13, 0.15, 1.0), roughness=0.85, metallic=0.05)
    mat_amber = C.make_pbr_material("BoatBuoyAmber", base_color=(0.90, 0.56, 0.12, 1.0), roughness=0.48, metallic=0.05)
    mat_metal = C.make_pbr_material("BoatSteel", base_color=(0.68, 0.72, 0.76, 1.0), roughness=0.28, metallic=0.88)

    objs = []

    # 1. Curved lofted coastal trawler hull (~8.8m long pointing +Y -> -Z Three.js, waterline Z=0)
    stations = [
        (-4.2, 1.15, -0.35, 1.10),  # Transom stern
        (-2.8, 1.38, -0.58, 1.12),
        (-1.0, 1.50, -0.68, 1.18),
        ( 1.0, 1.44, -0.66, 1.28),
        ( 2.6, 1.12, -0.55, 1.44),
        ( 3.8, 0.55, -0.40, 1.62),
        ( 4.5, 0.08, -0.22, 1.76),  # Sharp flared bow stem
    ]
    bm_h = bmesh.new()
    rings = []
    n_u = 14
    for y, beam, z_keel, z_sheer in stations:
        ring = []
        # Cross section U from port sheer -> keel -> starboard sheer
        for i in range(n_u + 1):
            t = (i / n_u) * 2.0 - 1.0  # -1..1
            x = math.sin(t * math.pi * 0.5) * beam
            z = z_keel + (abs(t) ** 1.75) * (z_sheer - z_keel)
            ring.append(bm_h.verts.new((x, y, z)))
        rings.append(ring)

    # Hull band coloring: crisp white topsides + navy waterline (NO chunky amber face patch on bow!)
    for r in range(len(rings) - 1):
        for i in range(n_u):
            f = bm_h.faces.new((rings[r][i], rings[r][i + 1], rings[r + 1][i + 1], rings[r + 1][i]))
            cz = f.calc_center_median().z
            f.material_index = 1 if cz < 0.28 else 0
    # Transom stern close
    bm_h.faces.new(reversed(rings[0])).material_index = 0
    # Flat deck close slightly below sheer for recessed gunwale wall + crisp teak caprail
    deck_ring_l = [bm_h.verts.new((rings[r][0].co.x * 0.94, rings[r][0].co.y, rings[r][0].co.z - 0.34)) for r in range(len(stations))]
    deck_ring_r = [bm_h.verts.new((rings[r][-1].co.x * 0.94, rings[r][-1].co.y, rings[r][-1].co.z - 0.34)) for r in range(len(stations))]
    for r in range(len(stations) - 1):
        bm_h.faces.new((deck_ring_l[r], deck_ring_r[r], deck_ring_r[r + 1], deck_ring_l[r + 1])).material_index = 3
        bm_h.faces.new((rings[r][0], deck_ring_l[r], deck_ring_l[r + 1], rings[r + 1][0])).material_index = 0
        bm_h.faces.new((deck_ring_r[r], rings[r][-1], rings[r + 1][-1], deck_ring_r[r + 1])).material_index = 0
    # Thin timber gunwale caprail tracing port & starboard sheer lines
    for side_idx in (0, -1):
        for r in range(len(stations) - 1):
            p0 = rings[r][side_idx].co
            p1 = rings[r + 1][side_idx].co
            objs.append(_make_rope(f"Boat_Caprail_{side_idx}_{r}", p0, p1, 0.055, 8, mat_deck, col))

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    me_h = bpy.data.meshes.new("Boat_Hull")
    bm_h.to_mesh(me_h)
    bm_h.free()
    hull = bpy.data.objects.new("Boat_Hull", me_h)
    C.link_to_collection(hull, col)
    C.set_smooth(hull, True)
    C.smart_uv_box(hull, scale=0.35)
    for m in (mat_white, mat_navy, mat_amber, mat_deck):
        hull.data.materials.append(m)
    objs.append(hull)

    # Rubber side dock fenders
    for s in (-1, 1):
        for fy in (-2.2, -0.4, 1.4):
            objs.append(_make_cyl(f"Boat_Fender_{s}_{fy:.1f}", 0.14, 0.14, 0.56, 12, (s * 1.48, fy, 0.62), (0, 0, 0), mat_dark, col))

    # 2. Forward enclosed wheelhouse cabin + dark reflective angled windows + roof overhang
    objs.append(_make_box("Boat_Cabin", (1.85, 2.35, 1.85), (0.0, 0.55, 1.78), bev=0.06, mat=mat_white, col=col))
    objs.append(_make_box("Boat_CabinRoof", (2.05, 2.65, 0.16), (0.0, 0.52, 2.75), bev=0.04, mat=mat_navy, col=col))
    objs.append(_make_box("Boat_Windshield", (1.62, 0.12, 0.64), (0.0, 1.72, 2.15), (-0.12, 0, 0), bev=0.02, mat=mat_glass, col=col))
    for s in (-1, 1):
        objs.append(_make_box(f"Boat_SideWin_{s}", (0.10, 1.45, 0.56), (s * 0.92, 0.68, 2.15), bev=0.02, mat=mat_glass, col=col))

    # 3. Roof navigation mast, radar scanner bar & amber-white life buoy
    objs.append(_make_cyl("Boat_Mast", 0.055, 0.04, 1.95, 10, (0.0, 0.35, 3.72), (-0.10, 0, 0), mat_metal, col))
    objs.append(_make_box("Boat_RadarBar", (0.85, 0.16, 0.10), (0.0, 0.52, 4.18), bev=0.02, mat=mat_white, col=col))
    objs.append(_make_cyl("Boat_RadarBase", 0.12, 0.12, 0.16, 12, (0.0, 0.52, 4.06), (0, 0, 0), mat_metal, col))

    # Life buoy ring mounted on wheelhouse side (amber — NO pure red!)
    bm_b = bmesh.new()
    sm, sn = 16, 8
    for i in range(sm):
        a = i / sm * 2 * math.pi
        for j in range(sn):
            b = j / sn * 2 * math.pi
            bm_b.verts.new((0.06 * math.sin(b), (0.28 + 0.06 * math.cos(b)) * math.cos(a), (0.28 + 0.06 * math.cos(b)) * math.sin(a)))
    bm_b.verts.ensure_lookup_table()
    for i in range(sm):
        ni = (i + 1) % sm
        for j in range(sn):
            nj = (j + 1) % sn
            bm_b.faces.new((bm_b.verts[i * sn + j], bm_b.verts[ni * sn + j], bm_b.verts[ni * sn + nj], bm_b.verts[i * sn + nj]))
    me_b = bpy.data.meshes.new("Boat_LifeBuoy")
    bm_b.to_mesh(me_b)
    bm_b.free()
    buoy = bpy.data.objects.new("Boat_LifeBuoy", me_b)
    buoy.location = Vector((0.98, 0.18, 1.55))
    C.link_to_collection(buoy, col)
    C.set_smooth(buoy, True)
    C.smart_uv_box(buoy, scale=3.0)
    buoy.data.materials.append(mat_amber)
    objs.append(buoy)

    # 4. Aft deck wooden fish crates & stern mooring bollard
    objs.append(_make_box("Boat_CrateA", (0.72, 0.56, 0.42), (-0.42, -2.15, 1.04), (0, 0, 0.12), bev=0.02, mat=mat_deck, col=col))
    objs.append(_make_box("Boat_CrateB", (0.68, 0.52, 0.38), (0.38, -2.45, 1.02), (0, 0, -0.22), bev=0.02, mat=mat_deck, col=col))
    objs.append(_make_cyl("Boat_SternMast", 0.045, 0.035, 1.45, 10, (0.0, -3.55, 1.48), (0.14, 0, 0), mat_metal, col))

    blend_path = os.path.join(C.BLEND_DIR, "fjord_fishing_boat.blend")
    glb_path = os.path.join(C.MODEL_DIR, "fjord_fishing_boat.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    C.export_glb(objs, glb_path, export_skins=False, export_morph=False, export_apply=True)

    C.render_preview(
        cam_pos=(7.8, 7.6, 3.6),
        target_pos=(0.0, 0.0, 1.0),
        out_path=os.path.join(C.SCRATCH_DIR, "preview_fjord_fishing_boat.png"),
        lens=38,
        res=(960, 680),
        bg_color=(0.14, 0.36, 0.44),
        key_strength=2.0,
        fill_strength=0.95,
        rim_strength=1.7,
        world_strength=0.68,
    )

    stats = C.collect_mesh_stats(objs)
    stats["blend_path"] = blend_path
    stats["glb_path"] = glb_path
    stats["glb_kb"] = round(os.path.getsize(glb_path) / 1024, 1)
    return stats


def build_both():
    return {
        "fjord_portaledge": build_portaledge(),
        "fjord_fishing_boat": build_fishing_boat(),
    }


if __name__ == "__main__":
    print(build_both())
