"""Shared Blender 5.3.1 utilities & procedural NumPy PBR texture generators for NO CHUTE.

Coordinate convention (exported with export_yup=True):
  Blender +X (right)   -> Three.js +X (right)
  Blender +Z (up)      -> Three.js +Y (up)
  Blender +Y (forward) -> Three.js -Z (forward)
  Blender -Y (back)    -> Three.js +Z (back)
Units: metric (1.0 = 1 meter).
"""

import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

PROJECT_ROOT = r"e:/project/interesting-html/project/no-chute"
BLEND_DIR = os.path.join(PROJECT_ROOT, "assets", "blend")
MODEL_DIR = os.path.join(PROJECT_ROOT, "assets", "models")
SCRATCH_DIR = r"C:/Users/hsysa/.gemini/antigravity/brain/951e1fcc-3c22-42c7-bebd-b9195301f481/scratch"


def ensure_dirs():
    for d in (BLEND_DIR, MODEL_DIR, SCRATCH_DIR):
        os.makedirs(d, exist_ok=True)


def reset_scene():
    """Safely clear all scene objects & datablocks WITHOUT calling read_factory_settings()."""
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    root_col = bpy.context.scene.collection
    for col in list(bpy.data.collections):
        if col != root_col:
            bpy.data.collections.remove(col)

    for block_name in (
        "meshes",
        "armatures",
        "curves",
        "materials",
        "images",
        "cameras",
        "lights",
        "actions",
        "node_groups",
    ):
        coll = getattr(bpy.data, block_name, None)
        if coll is None:
            continue
        for item in list(coll):
            if item.users == 0:
                coll.remove(item)
            else:
                try:
                    coll.remove(item, do_unlink=True)
                except Exception:
                    pass

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.engine = "BLENDER_EEVEE"


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def link_to_collection(obj, col=None):
    target = col or bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    for c in list(obj.users_collection):
        if c != target:
            c.objects.unlink(obj)


def set_smooth(mesh_obj, smooth=True):
    mesh = mesh_obj.data
    if not hasattr(mesh, "polygons") or len(mesh.polygons) == 0:
        return
    vals = [smooth] * len(mesh.polygons)
    mesh.polygons.foreach_set("use_smooth", vals)
    mesh.update()


def apply_modifiers(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def apply_transforms(objs, loc=False, rot=True, scale=True):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.transform_apply(location=loc, rotation=rot, scale=scale)


def set_all_shape_keys_zero(obj):
    """Ensure all non-Basis shape keys default to 0.0 (Blender 5.3 adds them at 1.0!)."""
    sk = getattr(obj.data, "shape_keys", None)
    if sk is None:
        return
    for idx, kb in enumerate(sk.key_blocks):
        if idx > 0:
            kb.value = 0.0
    obj.active_shape_key_index = 0


def smart_uv_box(obj, scale=1.0):
    """Assign deterministic triplanar/box UV coordinates via bmesh so no UI context is needed."""
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def ensure_uv_layer(obj, scale=1.0):
    if len(obj.data.uv_layers) == 0:
        smart_uv_box(obj, scale=scale)


def add_empty(name, location=(0, 0, 0), rotation=(0, 0, 0), size=0.12, parent=None, col=None):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = size
    empty.location = Vector(location)
    empty.rotation_euler = rotation
    link_to_collection(empty, col)
    if parent is not None:
        empty.parent = parent
    return empty


# ---------------------------------------------------------------------------
# NumPy Procedural PBR Texture Generators
# ---------------------------------------------------------------------------

def _tileable_fbm(h, w, seed=42, octaves=4, base_freq=4):
    """Fast tileable periodic multi-octave noise in [0, 1] using pure NumPy."""
    rng = np.random.default_rng(seed)
    yy = np.linspace(0, 1, h, endpoint=False, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, endpoint=False, dtype=np.float32)[None, :]
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        freq = base_freq * (2 ** o)
        grid = rng.random((freq, freq), dtype=np.float32)
        gy = yy * freq
        gx = xx * freq
        y0 = np.floor(gy).astype(np.int32) % freq
        x0 = np.floor(gx).astype(np.int32) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        fy = gy - np.floor(gy)
        fx = gx - np.floor(gx)
        sy = fy * fy * (3.0 - 2.0 * fy)
        sx = fx * fx * (3.0 - 2.0 * fx)
        v00 = grid[y0, x0]
        v10 = grid[y0, x1]
        v01 = grid[y1, x0]
        v11 = grid[y1, x1]
        val = (v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy
        acc += val * amp
        norm += amp
        amp *= 0.5
    return np.clip(acc / max(norm, 1e-6), 0.0, 1.0)


def height_to_normal(height_2d, strength=2.5):
    """Convert periodic heightfield (H, W) in [0,1] into OpenGL (+Y up) tangent-space normal RGBA."""
    h = height_2d.astype(np.float32)
    dh_dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    dh_dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx = -dh_dx
    ny = -dh_dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((h.shape[0], h.shape[1], 4), dtype=np.float32)
    out[..., 0] = nx * inv_len * 0.5 + 0.5
    out[..., 1] = ny * inv_len * 0.5 + 0.5
    out[..., 2] = nz * inv_len * 0.5 + 0.5
    out[..., 3] = 1.0
    return np.clip(out, 0.0, 1.0)


def _pack_rgba(rgb, alpha=1.0):
    h, w, _ = rgb.shape
    out = np.empty((h, w, 4), dtype=np.float32)
    out[..., :3] = np.clip(rgb, 0.0, 1.0)
    out[..., 3] = alpha
    return out


def _make_orm(ao, rough, metal):
    h, w = rough.shape
    orm = np.empty((h, w, 4), dtype=np.float32)
    orm[..., 0] = np.clip(np.broadcast_to(ao, (h, w)), 0.0, 1.0)
    orm[..., 1] = np.clip(np.broadcast_to(rough, (h, w)), 0.0, 1.0)
    orm[..., 2] = np.clip(np.broadcast_to(metal, (h, w)), 0.0, 1.0)
    orm[..., 3] = 1.0
    return orm


def make_numpy_image(name, rgba_float32, colorspace="sRGB"):
    h, w = rgba_float32.shape[:2]
    existing = bpy.data.images.get(name)
    if existing is not None:
        bpy.data.images.remove(existing)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    # Flip vertically so row 0 of NumPy array corresponds to top of image (UV v=1)
    flipped = np.ascontiguousarray(np.flipud(np.clip(rgba_float32, 0.0, 1.0)), dtype=np.float32)
    img.pixels.foreach_set(flipped.ravel())
    img.pack()
    return img


def make_pbr_material(
    name,
    albedo_arr=None,
    normal_arr=None,
    orm_arr=None,
    base_color=(0.8, 0.8, 0.8, 1.0),
    roughness=0.5,
    metallic=0.0,
    coat=0.0,
    coat_roughness=0.05,
    sheen=0.0,
    emission_color=None,
    emission_strength=0.0,
    emission_arr=None,
    normal_strength=1.0,
    double_sided=False,
    alpha_blend=False,
    alpha_arr=None,
    uv_scale=(1.0, 1.0),
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen

    uv_node = None
    if uv_scale != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        tc.location = (-780, 0)
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.location = (-580, 0)
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        uv_node = mp.outputs["Vector"]

    if albedo_arr is not None:
        img = make_numpy_image(f"{name}_Albedo", albedo_arr, "sRGB")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, 260)
        tex.image = img
        if uv_node:
            nt.links.new(uv_node, tex.inputs["Vector"])
        if orm_arr is not None:
            # Subtle crevice AO bake into albedo so glTF preview & Three.js look grounded
            ao_rgb = albedo_arr[..., :3] * (0.68 + 0.32 * orm_arr[..., 0:1])
            ao_img = make_numpy_image(f"{name}_AlbedoAO", _pack_rgba(ao_rgb, albedo_arr[..., 3]), "sRGB")
            tex.image = ao_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_blend and alpha_arr is None:
            nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])

    if orm_arr is not None:
        orm_img = make_numpy_image(f"{name}_ORM", orm_arr, "Non-Color")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, -20)
        tex.image = orm_img
        if uv_node:
            nt.links.new(uv_node, tex.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.location = (-40, -20)
        nt.links.new(tex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    if normal_arr is not None:
        n_img = make_numpy_image(f"{name}_Normal", normal_arr, "Non-Color")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, -300)
        tex.image = n_img
        if uv_node:
            nt.links.new(uv_node, tex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-40, -300)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_arr is not None:
        e_img = make_numpy_image(f"{name}_Emission", emission_arr, "sRGB")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, -560)
        tex.image = e_img
        if uv_node:
            nt.links.new(uv_node, tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if alpha_blend:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if alpha_arr is not None:
            a_img = make_numpy_image(f"{name}_Alpha", alpha_arr, "Non-Color")
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.location = (-320, 520)
            tex.image = a_img
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Alpha"])

    return mat


def gen_cordura_fabric(base_rgb, size=512, weave_freq=64, seam_grid=False, seed=11, rough_base=0.72, metal=0.0):
    """Ballistic Cordura nylon weave with micro-variation, subtle scuffs & optional stitch seams."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    sx = np.sin(x * weave_freq * 2 * math.pi)
    sy = np.sin(y * weave_freq * 2 * math.pi)
    checker = ((np.floor(x * weave_freq * 2) + np.floor(y * weave_freq * 2)) % 2)
    weave = np.where(checker > 0.5, sx, sy) * 0.5 + 0.5
    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    micro = _tileable_fbm(size, size, seed=seed + 7, octaves=3, base_freq=16)

    height = weave * 0.55 + noise * 0.30 + micro * 0.15
    ao = 0.78 + weave * 0.14 + noise * 0.08
    if seam_grid:
        edge_x = np.minimum(x % 0.5, 0.5 - (x % 0.5))
        edge_y = np.minimum(y % 0.5, 0.5 - (y % 0.5))
        seam = (edge_x < 0.006) | (edge_y < 0.006)
        stitch_x = (np.abs((x % 0.5) - 0.015) < 0.0025) & (np.sin(y * 120 * math.pi) > 0.1)
        stitch_y = (np.abs((y % 0.5) - 0.015) < 0.0025) & (np.sin(x * 120 * math.pi) > 0.1)
        height = np.where(seam, height * 0.35, height)
        ao = np.where(seam, ao * 0.55, ao)
        height = np.where(stitch_x | stitch_y, np.minimum(1.0, height + 0.35), height)

    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    var = (0.90 + 0.18 * noise)[..., None] * (0.94 + 0.09 * weave)[..., None]
    rgb = base * var
    if seam_grid:
        rgb = np.where((stitch_x | stitch_y)[..., None], rgb * 0.72 + 0.16, rgb)
    rough = np.clip(rough_base - (weave - 0.5) * 0.12 + (micro - 0.5) * 0.14, 0.38, 0.96)
    metal_arr = np.full((size, size), metal, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.2), _make_orm(ao, rough, metal_arr)


def gen_ripstop_nylon(base_rgb, size=512, grid_freq=48, seed=23, rough_base=0.52):
    """Lightweight parachute / wingsuit ripstop nylon with crisp reinforcement grid."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    gx = (np.abs(((x * grid_freq) % 1.0) - 0.5) > 0.43).astype(np.float32)
    gy = (np.abs(((y * grid_freq) % 1.0) - 0.5) > 0.43).astype(np.float32)
    rip = np.maximum(gx, gy)
    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    crinkle = _tileable_fbm(size, size, seed=seed + 13, octaves=3, base_freq=12)

    height = rip * 0.48 + crinkle * 0.36 + noise * 0.16
    ao = 0.88 + noise * 0.12 - rip * 0.08
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rgb = base * (0.93 + 0.13 * noise)[..., None] * (1.0 - rip * 0.05)[..., None]
    rough = np.clip(rough_base - rip * 0.10 + (noise - 0.5) * 0.16, 0.28, 0.86)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 2.2), _make_orm(ao, rough, metal)


def gen_canopy_livery(size=1024):
    """9-cell red & white racing canopy ripstop texture mapped across U=span [0..1], V=chord [0..1]."""
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]

    # Red & white bands matching PDF Pages 13 & 15:
    # 9 cells along U; cells 1,2 and 6,7 get crisp diagonal/twin white stripes
    cell_u = u * 9.0
    cell_idx = np.floor(cell_u).astype(np.int32)
    local_u = cell_u - cell_idx
    rib_seam = (local_u < 0.032) | (local_u > 0.968)

    red = np.array([0.84, 0.10, 0.06], dtype=np.float32)
    white = np.array([0.93, 0.90, 0.84], dtype=np.float32)
    seam_col = np.array([0.28, 0.06, 0.05], dtype=np.float32)

    # Outer cells & center cell red with white twin chordwise stripe band near center
    band_main = (cell_idx == 1) | (cell_idx == 2) | (cell_idx == 6) | (cell_idx == 7)
    cross_band = ((v > 0.34) & (v < 0.44)) | ((v > 0.52) & (v < 0.62))
    is_white = band_main | (cross_band & (cell_idx >= 1) & (cell_idx <= 7))

    # Ripstop micro-grid + soft sunlit cell puff shading
    gx = (np.abs(((u * 96.0) % 1.0) - 0.5) > 0.44).astype(np.float32)
    gy = (np.abs(((v * 48.0) % 1.0) - 0.5) > 0.44).astype(np.float32)
    rip = np.maximum(gx, gy)
    noise = _tileable_fbm(size, size, seed=31, octaves=4, base_freq=8)
    rib_shade = 0.84 + 0.16 * np.sin(local_u * math.pi)

    rgb = np.where(is_white[..., None], white, red)
    rgb = rgb * (0.93 + 0.12 * noise)[..., None] * rib_shade[..., None]
    rgb = np.where(rib_seam[..., None], seam_col, rgb)
    # Dark edge trim along trailing edge
    trail = v < 0.03
    rgb = np.where(trail[..., None], rgb * 0.62, rgb)

    height = rip * 0.35 + noise * 0.25 + np.sin(local_u * math.pi) * 0.4
    height = np.where(rib_seam, 0.05, height)
    ao = np.where(rib_seam, 0.45, 0.82 + 0.18 * np.sin(local_u * math.pi))
    rough = np.clip(0.56 - rip * 0.08 + (noise - 0.5) * 0.14, 0.32, 0.84)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 2.6), _make_orm(ao, rough, metal)


def gen_leather_tread(base_rgb, size=512, seed=41, rough_base=0.78):
    """Grained leather/rubber surface with subtle scuffs for boots & tactical gloves."""
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=16)
    n2 = _tileable_fbm(size, size, seed=seed + 19, octaves=3, base_freq=32)
    scuffs = _tileable_fbm(size, size, seed=seed + 37, octaves=3, base_freq=6)
    height = n1 * 0.55 + n2 * 0.45
    ao = 0.72 + height * 0.28
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    scuff_mask = np.clip((scuffs - 0.62) * 3.0, 0.0, 1.0)[..., None]
    rgb = base * (0.86 + 0.22 * n1)[..., None] + scuff_mask * 0.10
    rough = np.clip(rough_base + (n2 - 0.5) * 0.20 - scuff_mask[..., 0] * 0.18, 0.38, 0.96)
    metal = np.full((size, size), 0.04, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.0), _make_orm(ao, rough, metal)


def gen_aircraft_hull(base_rgb, size=512, panel_cols=4, panel_rows=4, grime=0.25, metal_base=0.45, rough_base=0.46, seed=53):
    """Riveted aircraft aluminum panels with subtle panel tint shifts, seams & grime streaks."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    pu = (x * panel_cols) % 1.0
    pv = (y * panel_rows) % 1.0
    pid_x = np.floor(x * panel_cols).astype(np.int32)
    pid_y = np.floor(y * panel_rows).astype(np.int32)

    seam = (pu < 0.015) | (pu > 0.985) | (pv < 0.015) | (pv > 0.985)
    # Rivet dots near seams
    rx = np.abs(pu - 0.045) < 0.012
    ry = np.abs(pv - 0.045) < 0.012
    rivet_v = (np.abs(((y * panel_rows * 10) % 1.0) - 0.5) < 0.16) & rx
    rivet_h = (np.abs(((x * panel_cols * 10) % 1.0) - 0.5) < 0.16) & ry
    rivets = rivet_v | rivet_h

    panel_hash = ((pid_x * 37 + pid_y * 73) % 17).astype(np.float32) / 17.0
    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    streaks = _tileable_fbm(size, size, seed=seed + 11, octaves=3, base_freq=16)

    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    tint = (0.93 + 0.12 * panel_hash)[..., None] * (0.94 + 0.12 * noise)[..., None]
    rgb = base * tint
    # Subtle grime around panel edges
    edge_dist = np.minimum(np.minimum(pu, 1.0 - pu), np.minimum(pv, 1.0 - pv))
    edge_grime = np.clip((0.12 - edge_dist) / 0.12, 0.0, 1.0) * grime * (0.5 + streaks)
    rgb = rgb * (1.0 - edge_grime[..., None] * 0.65)
    rgb = np.where(seam[..., None], rgb * 0.35, rgb)
    rgb = np.where(rivets[..., None], np.minimum(1.0, rgb * 1.18 + 0.04), rgb)

    height = np.full((size, size), 0.55, dtype=np.float32) + (noise - 0.5) * 0.12
    height = np.where(seam, 0.12, height)
    height = np.where(rivets, 0.90, height)
    ao = np.clip(1.0 - edge_grime * 0.45 - seam.astype(np.float32) * 0.55, 0.25, 1.0)
    rough = np.clip(rough_base + edge_grime * 0.35 + (noise - 0.5) * 0.18, 0.24, 0.92)
    metal = np.clip(metal_base - edge_grime * 0.28, 0.05, 0.95)
    return _pack_rgba(rgb), height_to_normal(height, 2.8), _make_orm(ao, rough, metal)


def gen_hazard_stripes(size=512, seed=67):
    """Crisp scuffed yellow-black diagonal hazard threshold strip."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    stripe = ((x * 10.0 + y * 2.2) % 1.0) < 0.5
    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    scuff = np.clip((noise - 0.56) * 2.6, 0.0, 1.0)

    yellow = np.array([0.88, 0.62, 0.12], dtype=np.float32)
    black = np.array([0.08, 0.09, 0.10], dtype=np.float32)
    steel = np.array([0.36, 0.38, 0.40], dtype=np.float32)
    rgb = np.where(stripe[..., None], yellow, black)
    rgb = rgb * (1.0 - scuff[..., None] * 0.55) + steel * (scuff[..., None] * 0.45)

    border = (y < 0.06) | (y > 0.94)
    rgb = np.where(border[..., None], steel * 0.72, rgb)
    height = 0.55 - scuff * 0.25 + np.where(border, -0.15, 0.0)
    ao = 0.85 - scuff * 0.15
    rough = np.clip(0.56 + scuff * 0.18, 0.32, 0.88)
    metal = np.clip(0.18 + scuff * 0.52, 0.05, 0.85)
    return _pack_rgba(rgb), height_to_normal(height, 2.2), _make_orm(ao, rough, metal)


def gen_diamond_plate(base_rgb=(0.18, 0.19, 0.20), size=512, seed=79):
    """Industrial ribbed cargo ramp deck diamond-plate texture."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    fx = (x * 16.0) % 1.0 - 0.5
    fy = (y * 16.0) % 1.0 - 0.5
    d1 = np.abs(fx * 0.8 + fy * 0.6) < 0.09
    d2 = np.abs(fx * 0.6 - fy * 0.8) < 0.09
    cell = ((np.floor(x * 16.0) + np.floor(y * 16.0)) % 2) > 0.5
    bump = np.where(cell, d1 & (np.abs(fx * 0.6 - fy * 0.8) < 0.28), d2 & (np.abs(fx * 0.8 + fy * 0.6) < 0.28)).astype(np.float32)

    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    height = 0.25 + bump * 0.65 + (noise - 0.5) * 0.10
    ao = 0.62 + bump * 0.32 + noise * 0.06
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rgb = base * (0.85 + 0.35 * bump + 0.15 * noise)[..., None]
    rough = np.clip(0.58 - bump * 0.24 + (noise - 0.5) * 0.15, 0.22, 0.85)
    metal = np.clip(0.52 + bump * 0.35, 0.25, 0.92)
    return _pack_rgba(rgb), height_to_normal(height, 4.0), _make_orm(ao, rough, metal)


def gen_prop_blur(size=256):
    """Translucent motion-blurred propeller disc texture with subtle tip warning stripes."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = (xx + 0.5) / size * 2.0 - 1.0
    cy = (yy + 0.5) / size * 2.0 - 1.0
    r = np.sqrt(cx * cx + cy * cy)
    ang = np.arctan2(cy, cx)
    blade = (np.cos(ang * 3.0) * 0.5 + 0.5) ** 2.6
    disc = np.clip(1.0 - np.abs(r - 0.94) * 18.0, 0.0, 1.0)
    mask = np.where((r > 0.12) & (r < 0.98), np.clip(blade * 0.45 + 0.10, 0.0, 0.65), 0.0)
    # Soft fade near edge
    mask *= np.clip((0.99 - r) / 0.06, 0.0, 1.0)
    rgb = np.full((size, size, 3), 0.08, dtype=np.float32)
    tip = (r > 0.86) & (r < 0.96)
    rgb = np.where(tip[..., None], np.array([0.92, 0.72, 0.22], dtype=np.float32), rgb)
    mask = np.where(tip, np.maximum(mask, disc * 0.55), mask)
    return _pack_rgba(rgb, mask)


# ---------------------------------------------------------------------------
# Batch 2: Route 01 Fjord Environment NumPy PBR Texture Generators
# ---------------------------------------------------------------------------

def gen_nordic_rock(size=1024, moss_amount=0.35, seed=301):
    """Stratified coastal Nordic gneiss/granite with geological bands, fissures, lichen & moss."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    n_macro = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=4)
    n_mid = _tileable_fbm(size, size, seed=seed + 13, octaves=4, base_freq=10)
    n_fine = _tileable_fbm(size, size, seed=seed + 29, octaves=3, base_freq=24)

    # Diagonal warped geological strata bands
    strata_arg = (y * 7.5 + x * 1.8 + n_macro * 2.2) * 2.0 * math.pi
    strata = np.sin(strata_arg) * 0.5 + 0.5
    strata_sharp = np.clip((np.sin(strata_arg * 2.0) * 0.5 + 0.5) ** 1.8, 0.0, 1.0)

    # Broken irregular fracture cracks (multi-scale noise mask so NO continuous vertical worm lines!)
    n_crack = _tileable_fbm(size, size, seed=seed + 41, octaves=4, base_freq=6)
    ridge = np.abs(n_mid * 2.0 - 1.0)
    cracks = np.clip((0.11 - ridge) / 0.11, 0.0, 1.0) * np.clip((n_crack - 0.35) * 1.8, 0.0, 1.0)

    # Richer dark Nordic gneiss/slate tones (matching PDF Page 7 dramatic wet granite!)
    dark_rock = np.array([0.11, 0.115, 0.11], dtype=np.float32)
    mid_rock = np.array([0.26, 0.25, 0.22], dtype=np.float32)
    warm_rock = np.array([0.36, 0.30, 0.23], dtype=np.float32)
    moss_col = np.array([0.18, 0.25, 0.11], dtype=np.float32)
    lichen_col = np.array([0.42, 0.44, 0.33], dtype=np.float32)

    rgb = mid_rock[None, None, :] * (0.72 + 0.56 * n_mid)[..., None]
    rgb = rgb * (1.0 - strata_sharp[..., None] * 0.42) + warm_rock * (strata_sharp[..., None] * 0.42)
    rgb = rgb * (1.0 - cracks[..., None] * 0.72) + dark_rock * (cracks[..., None] * 0.72)

    # Subtle pale coastal lichen dots
    lichen = np.clip((n_fine - 0.72) * 3.8, 0.0, 1.0) * (1.0 - cracks)
    rgb = rgb * (1.0 - lichen[..., None] * 0.35) + lichen_col * (lichen[..., None] * 0.35)

    # Moss patches
    moss_mask = np.clip((n_macro * 0.65 + n_mid * 0.35 - (0.72 - moss_amount * 0.48)) * 3.2, 0.0, 1.0) * moss_amount
    rgb = rgb * (1.0 - moss_mask[..., None]) + moss_col * moss_mask[..., None]

    height = np.clip(0.50 + (strata - 0.5) * 0.26 + (n_mid - 0.5) * 0.30 + (n_fine - 0.5) * 0.14 - cracks * 0.45, 0.0, 1.0)
    ao = np.clip(0.92 - cracks * 0.58 - (1.0 - n_mid) * 0.18 + moss_mask * 0.06, 0.25, 1.0)
    rough = np.clip(0.84 + (n_fine - 0.5) * 0.16 + moss_mask * 0.10 - strata_sharp * 0.06, 0.68, 0.98)
    metal = np.full((size, size), 0.02, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 4.2), _make_orm(ao, rough, metal)


def gen_timber_planks(base_rgb, size=512, plank_count=10, vertical=True, seed=311):
    """Nordic painted/weathered clapboard timber planks with woodgrain & deep groove seams."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    coord = x if vertical else y
    along = y if vertical else x
    p_pos = (coord * plank_count) % 1.0
    pid = np.floor(coord * plank_count).astype(np.int32)
    groove = (p_pos < 0.045) | (p_pos > 0.955)

    p_hash = (((pid * 47 + 13) % 19).astype(np.float32) / 19.0) - 0.5
    grain_n = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    grain = np.sin((coord * plank_count * 18.0 + grain_n * 4.5 + p_hash * 3.0) * math.pi) * 0.5 + 0.5
    weather = _tileable_fbm(size, size, seed=seed + 17, octaves=3, base_freq=6)

    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rgb = base * (1.0 + p_hash * 0.14)[..., None] * (0.90 + 0.18 * grain)[..., None] * (0.90 + 0.18 * weather)[..., None]
    rgb = np.where(groove[..., None], rgb * 0.34, rgb)

    bevel = np.clip(np.minimum(p_pos, 1.0 - p_pos) / 0.08, 0.0, 1.0)
    height = np.where(groove, 0.08, 0.45 + bevel * 0.25 + grain * 0.18 + (weather - 0.5) * 0.12)
    ao = np.where(groove, 0.35, 0.80 + 0.20 * bevel)
    rough = np.clip(0.76 + (weather - 0.5) * 0.20 - grain * 0.08, 0.52, 0.95)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.6), _make_orm(ao, rough, metal)


def gen_slate_roof(size=512, seed=321):
    """Overlapping Nordic blue-slate shingle courses with stepped shadow lips & subtle moss."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    rows, cols = 12, 8
    row_id = np.floor(y * rows).astype(np.int32)
    ry = (y * rows) % 1.0
    x_shift = (x * cols + (row_id % 2) * 0.5)
    col_id = np.floor(x_shift).astype(np.int32)
    rx = x_shift % 1.0

    gap_h = ry < 0.08
    gap_v = (rx < 0.04) | (rx > 0.96)
    gap = gap_h | gap_v
    tile_h = (((row_id * 31 + col_id * 59) % 23).astype(np.float32) / 23.0) - 0.5
    noise = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)

    base = np.array([0.16, 0.19, 0.23], dtype=np.float32)[None, None, :]
    rgb = base * (1.0 + tile_h * 0.26)[..., None] * (0.88 + 0.24 * noise)[..., None]
    # Subtle lichen dust near lower edge of shingle
    moss = np.clip((noise - 0.68) * 3.0, 0.0, 1.0) * np.clip(1.0 - ry * 1.4, 0.0, 1.0) * 0.45
    rgb = rgb * (1.0 - moss[..., None]) + np.array([0.24, 0.30, 0.18], dtype=np.float32) * moss[..., None]
    rgb = np.where(gap[..., None], rgb * 0.32, rgb)

    height = np.where(gap, 0.08, 0.35 + ry * 0.50 + (noise - 0.5) * 0.14)
    ao = np.where(gap, 0.32, 0.72 + ry * 0.28)
    rough = np.clip(0.68 + (noise - 0.5) * 0.20 + moss * 0.22, 0.45, 0.94)
    metal = np.full((size, size), 0.08, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 4.0), _make_orm(ao, rough, metal)


def gen_pine_bark(size=512, seed=331):
    """Deep vertically furrowed Nordic pine/spruce bark."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    n2 = _tileable_fbm(size, size, seed=seed + 11, octaves=3, base_freq=16)
    furrow = np.sin((x * 16.0 + n1 * 1.8) * 2.0 * math.pi) * 0.5 + 0.5
    plates = np.sin((y * 6.0 + n2 * 1.4) * 2.0 * math.pi) * 0.5 + 0.5

    dark = np.array([0.11, 0.075, 0.05], dtype=np.float32)
    mid = np.array([0.27, 0.18, 0.11], dtype=np.float32)
    height = np.clip(furrow * 0.62 + plates * 0.18 + n2 * 0.20, 0.0, 1.0)
    rgb = dark * (1.0 - height[..., None]) + mid * height[..., None]
    ao = 0.42 + height * 0.58
    rough = np.clip(0.90 + (n2 - 0.5) * 0.10, 0.78, 0.98)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 4.5), _make_orm(ao, rough, metal)


def gen_evergreen_bough(base_rgb=(0.11, 0.24, 0.115), size=512, seed=341):
    """Layered conifer needle texture with warm sunlit outer tips & deep dark under-boughs."""
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    n2 = _tileable_fbm(size, size, seed=seed + 19, octaves=4, base_freq=20)
    n3 = _tileable_fbm(size, size, seed=seed + 37, octaves=3, base_freq=40)
    height = np.clip(n1 * 0.35 + n2 * 0.35 + n3 * 0.30, 0.0, 1.0)
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    tip = base * np.array([1.55, 1.65, 1.15], dtype=np.float32)
    rgb = base * (0.58 + 0.52 * n1)[..., None] + tip * (np.clip((n2 * 0.6 + n3 * 0.4 - 0.45) * 2.1, 0.0, 1.0)[..., None] * 0.55)
    ao = 0.48 + height * 0.52
    rough = np.clip(0.84 - n3 * 0.14, 0.62, 0.96)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.8), _make_orm(ao, rough, metal)


def gen_wool_fleece(size=256, seed=351):
    """Soft curly off-white Nordic sheep wool fleece with bumpy matte normal."""
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=10)
    n2 = _tileable_fbm(size, size, seed=seed + 23, octaves=3, base_freq=24)
    curl = np.abs(np.sin((n1 * 6.0 + n2 * 3.0) * math.pi))
    height = curl * 0.58 + n2 * 0.42
    base = np.array([0.87, 0.84, 0.77], dtype=np.float32)[None, None, :]
    rgb = base * (0.86 + 0.22 * height)[..., None]
    ao = 0.66 + height * 0.34
    rough = np.clip(0.94 + (n2 - 0.5) * 0.08, 0.85, 0.99)
    metal = np.zeros((size, size), dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.2), _make_orm(ao, rough, metal)


# ---------------------------------------------------------------------------
# Batch 3 Procedural PBR Texture Generators (Routes 02-06)
# ---------------------------------------------------------------------------

def gen_sandstone_strata(size=512, seed=401):
    """Broad Navajo terracotta & ochre sedimentary sandstone strata (subtle natural banding, zero pure red)."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    n_macro = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=3)
    n_mid = _tileable_fbm(size, size, seed=seed + 13, octaves=4, base_freq=8)
    n_fine = _tileable_fbm(size, size, seed=seed + 29, octaves=3, base_freq=20)

    warp = y * 3.0 + (n_macro - 0.5) * 0.55 + (n_mid - 0.5) * 0.16
    band_a = np.sin(warp * 2.0 * math.pi) * 0.5 + 0.5
    band_b = np.sin((warp * 2.0 + 0.4) * 2.0 * math.pi) * 0.5 + 0.5
    strata = np.clip(band_a * 0.65 + band_b * 0.35, 0.0, 1.0)

    # Muted warm sandstone palette (low-contrast layering + macro weathering)
    dark = np.array([0.48, 0.27, 0.16], dtype=np.float32)
    mid = np.array([0.66, 0.40, 0.24], dtype=np.float32)
    light = np.array([0.78, 0.54, 0.35], dtype=np.float32)
    rgb = dark * (1.0 - strata[..., None] * 0.65) + mid * (strata[..., None] * 0.65)
    hi_mask = np.clip((n_macro * 0.55 + strata * 0.45 - 0.56) * 2.0, 0.0, 1.0)
    rgb = rgb * (1.0 - hi_mask[..., None] * 0.42) + light * (hi_mask[..., None] * 0.42)
    rgb *= (0.90 + 0.20 * n_mid)[..., None]

    # Subtle vertical desert fracture cracks
    crack_n = _tileable_fbm(size, size, seed=seed + 51, octaves=4, base_freq=7)
    cracks = np.clip(1.0 - np.abs(crack_n - 0.5) * 28.0, 0.0, 1.0) * np.clip(n_macro * 1.2 - 0.15, 0.0, 1.0) * 0.55
    rgb = rgb * (1.0 - cracks[..., None] * 0.40)

    height = np.clip(strata * 0.36 + n_mid * 0.42 + n_fine * 0.22 - cracks * 0.36, 0.0, 1.0)
    ao = np.clip(0.90 - cracks * 0.42 + (strata - 0.5) * 0.14, 0.36, 1.0)
    rough = np.clip(0.86 + (n_fine - 0.5) * 0.14, 0.74, 0.98)
    metal = np.full((size, size), 0.01, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.8), _make_orm(ao, rough, metal)


def gen_weathered_steel(base_rgb=(0.30, 0.38, 0.42), size=512, seed=411, corrugated=False, rust_amount=0.22):
    """Painted industrial plate/corrugated steel with rivets, seams & subtle ochre rust streaks."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=6)
    n2 = _tileable_fbm(size, size, seed=seed + 19, octaves=4, base_freq=16)

    if corrugated:
        rib = np.sin(x * 28.0 * 2.0 * math.pi) * 0.5 + 0.5
        seam_h = ((y * 4.0) % 1.0) < 0.025
        height = np.where(seam_h, 0.15, 0.25 + rib * 0.58 + (n2 - 0.5) * 0.12)
        ao = np.where(seam_h, 0.40, 0.74 + rib * 0.26)
    else:
        px = (x * 4.0) % 1.0
        py = (y * 4.0) % 1.0
        seam = (px < 0.02) | (py < 0.02)
        rib = np.zeros_like(n1)
        height = np.where(seam, 0.12, 0.55 + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.10)
        ao = np.where(seam, 0.42, 0.88 + (n1 - 0.5) * 0.10)

    # Vertical rust drip variation
    rust_streak = _tileable_fbm(size, size, seed=seed + 37, octaves=3, base_freq=8)
    rust = np.clip((rust_streak * 0.65 + n1 * 0.35 - (0.76 - rust_amount * 0.65)) * 3.8, 0.0, 1.0) * rust_amount
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rust_col = np.array([0.42, 0.21, 0.10], dtype=np.float32)[None, None, :]
    rgb = base * (0.86 + 0.24 * n1)[..., None] * (0.92 + 0.14 * n2)[..., None]
    rgb = rgb * (1.0 - rust[..., None]) + rust_col * rust[..., None]
    if corrugated:
        rgb = rgb * (0.82 + 0.28 * rib)[..., None]

    rough = np.clip(0.56 + (n2 - 0.5) * 0.20 + rust * 0.32, 0.34, 0.94)
    metal = np.clip(0.52 - rust * 0.42, 0.08, 0.78)
    return _pack_rgba(rgb), height_to_normal(height, 3.6), _make_orm(ao, rough, metal)


def gen_glacial_ice(size=512, seed=421):
    """Deep cerulean crystalline glacial ice with crisp diagonal fractures & glossy sheen."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=4)
    n2 = _tileable_fbm(size, size, seed=seed + 17, octaves=4, base_freq=10)
    n3 = _tileable_fbm(size, size, seed=seed + 31, octaves=3, base_freq=24)

    # Broad angular strata planes & sparse sharp crystalline cracks (2*pi periodic for ZERO tiling seams!)
    plane = np.sin((x * 1.0 + y * 2.0 + (n1 - 0.5) * 0.9) * 2.0 * math.pi) * 0.5 + 0.5
    crack = np.clip(1.0 - np.abs(n2 - 0.5) * 32.0, 0.0, 1.0) * np.clip(n1 * 1.5 - 0.2, 0.0, 1.0)

    deep = np.array([0.07, 0.34, 0.56], dtype=np.float32)
    mid = np.array([0.22, 0.64, 0.86], dtype=np.float32)
    frost = np.array([0.82, 0.94, 0.99], dtype=np.float32)

    rgb = deep * (1.0 - plane[..., None] * 0.72) + mid * (plane[..., None] * 0.72)
    rgb *= (0.86 + 0.26 * n1)[..., None]
    rgb = rgb * (1.0 - crack[..., None] * 0.75) + frost * (crack[..., None] * 0.75)
    snow = np.clip((n3 - 0.68) * 3.0, 0.0, 1.0) * 0.22
    rgb = rgb * (1.0 - snow[..., None]) + frost * snow[..., None]

    height = np.clip(plane * 0.55 + n2 * 0.30 + n3 * 0.15 - crack * 0.38, 0.0, 1.0)
    ao = np.clip(0.80 + plane * 0.20 - crack * 0.18, 0.45, 1.0)
    rough = np.clip(0.16 + snow * 0.52 + crack * 0.24, 0.10, 0.48)
    metal = np.full((size, size), 0.10, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 4.2), _make_orm(ao, rough, metal)


def gen_curtain_wall(tint_warm=True, size=512, seed=431, cols=16, rows=32):
    """Rain-slick night skyscraper glass curtain wall with spandrel bands, fine mullions & realistic lit offices."""
    rng = np.random.default_rng(seed)
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]

    cid = np.floor(x * cols).astype(np.int32)
    rid = np.floor(y * rows).astype(np.int32)
    fx = (x * cols) % 1.0
    fy = (y * rows) % 1.0

    # Architectural floor spandrels (horizontal slab bands) + crisp vertical mullions
    mullion_v = (fx < 0.11) | (fx > 0.89)
    spandrel_h = (fy < 0.24) | (fy > 0.90)
    frame = mullion_v | spandrel_h

    # Clustered office-floor occupancy (some entire floors lit, others quiet)
    floor_occ = rng.random((rows, 1))
    lit_grid = rng.random((rows, cols))
    tone_grid = rng.random((rows, cols))
    is_lit = ((lit_grid[rid, cid] + floor_occ[rid, 0] * 0.35) > 0.78) & (~frame)
    tone = tone_grid[rid, cid]

    # Subtle interior ceiling/blind gradient
    room_grad = np.clip(0.38 + 0.62 * (1.0 - fy), 0.25, 1.0)
    noise = _tileable_fbm(size, size, seed=seed + 17, octaves=3, base_freq=8)

    glass_dark = np.array([0.06, 0.10, 0.16], dtype=np.float32) if tint_warm else np.array([0.04, 0.09, 0.18], dtype=np.float32)
    spandrel_col = np.array([0.09, 0.11, 0.14], dtype=np.float32)
    if tint_warm:
        win_a = np.array([1.0, 0.78, 0.44], dtype=np.float32)
        win_b = np.array([0.76, 0.86, 1.0], dtype=np.float32)
    else:
        win_a = np.array([0.58, 0.82, 1.0], dtype=np.float32)
        win_b = np.array([1.0, 0.84, 0.58], dtype=np.float32)

    lit_col = (win_a * (tone[..., None]) + win_b * (1.0 - tone[..., None])) * room_grad[..., None]
    rgb = np.where(frame[..., None], spandrel_col, glass_dark * (0.85 + 0.35 * noise[..., None]))
    rgb = np.where(is_lit[..., None], lit_col * 0.82, rgb)

    emission = np.where(is_lit[..., None], lit_col * 0.86, np.zeros_like(rgb))
    height = np.where(frame, 0.82, 0.26 + (noise - 0.5) * 0.05)
    ao = np.where(frame, 0.78, 0.94)
    rough = np.where(frame, 0.46, np.clip(0.12 + (noise - 0.5) * 0.07, 0.06, 0.22))
    metal = np.where(frame, 0.68, 0.42)
    return _pack_rgba(rgb), height_to_normal(height, 3.0), _make_orm(ao, rough, metal), _pack_rgba(emission)


def gen_carrier_deck(size=1024, seed=441):
    """High-res non-skid aircraft carrier flight deck with catapult tracks, angled landing box, foul lines & tire skids."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    n1 = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=8)
    n2 = _tileable_fbm(size, size, seed=seed + 21, octaves=4, base_freq=24)

    base = np.array([0.13, 0.15, 0.17], dtype=np.float32)[None, None, :]
    rgb = base * (0.78 + 0.40 * n1)[..., None] * (0.88 + 0.22 * n2)[..., None]

    # Subtle steel deck plate expansion grid
    gx = ((x * 16.0) % 1.0) < 0.015
    gy = ((y * 32.0) % 1.0) < 0.015
    rgb = np.where((gx | gy)[..., None], rgb * 0.78, rgb)

    # Deck edge white lines & amber foul lines
    edge_white = (np.abs(x - 0.07) < 0.008) | (np.abs(x - 0.93) < 0.008)
    foul_amber = ((np.abs(x - 0.26) < 0.006) | (np.abs(x - 0.74) < 0.006)) & (y > 0.06) & (y < 0.94)
    # Landing lane amber border & white dashed centerline
    lane_amber = (np.abs(x - 0.34) < 0.006) | (np.abs(x - 0.66) < 0.006)
    center_dash = (np.abs(x - 0.50) < 0.007) & (((y * 16.0) % 1.0) < 0.52)
    # Aft touchdown threshold hash bars + bow catapult track grooves
    bars = ((np.abs(y - 0.18) < 0.009) | (np.abs(y - 0.21) < 0.009) | (np.abs(y - 0.24) < 0.009)) & (np.abs(x - 0.50) < 0.13)
    bow_bars = ((np.abs(y - 0.80) < 0.008) | (np.abs(y - 0.83) < 0.008)) & (np.abs(x - 0.50) < 0.14)
    cat_slot = ((np.abs(x - 0.42) < 0.004) | (np.abs(x - 0.58) < 0.004)) & (y > 0.56) & (y < 0.95)
    # Subtle helipad circle painted mid-aft
    r_pad = np.sqrt(((x - 0.50) * 1.0) ** 2 + ((y - 0.38) * 2.5) ** 2)
    pad_ring = (np.abs(r_pad - 0.095) < 0.005)

    # Dark rubber tire skid streaks down landing zone
    skid = np.exp(-((x - 0.50) / 0.072) ** 2) * np.clip(n1 * 1.35 - 0.22, 0.0, 1.0) * 0.48
    rgb = rgb * (1.0 - skid[..., None])
    rgb = np.where(cat_slot[..., None], np.array([0.05, 0.06, 0.07], dtype=np.float32), rgb)

    white_col = np.array([0.86, 0.86, 0.82], dtype=np.float32)
    amber_col = np.array([0.90, 0.66, 0.18], dtype=np.float32)
    rgb = np.where((edge_white | center_dash | bars | bow_bars | pad_ring)[..., None], white_col * (0.80 + 0.20 * n2)[..., None], rgb)
    rgb = np.where((lane_amber | foul_amber)[..., None], amber_col * (0.82 + 0.18 * n2)[..., None], rgb)

    height = np.clip(0.45 + (n2 - 0.5) * 0.42 + (n1 - 0.5) * 0.18 - cat_slot.astype(np.float32) * 0.35, 0.0, 1.0)
    ao = np.clip(0.84 + (n1 - 0.5) * 0.16 - skid * 0.25 - (gx | gy).astype(np.float32) * 0.12, 0.48, 1.0)
    rough = np.clip(0.84 - skid * 0.22 + (n2 - 0.5) * 0.12, 0.46, 0.96)
    metal = np.full((size, size), 0.20, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.2), _make_orm(ao, rough, metal)


# ---------------------------------------------------------------------------
# Phase A High-Craftsmanship Facade & Cushioned Landing PBR Generators
# ---------------------------------------------------------------------------

def gen_skyscraper_facade(style="modern_warm", size=1024, seed=431):
    """Architectural skyscraper curtain-wall glass facade with contiguous lit office suites.

    Returns (albedo, normal, orm, emission) RGBA float32 arrays. Zero noisy checkerboard!
    ZERO pure red anywhere (warm champagne, cream, amber, ice-cyan, slate & bronze only).
    """
    rng = np.random.default_rng(seed)
    cols, rows = 12, 28
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]

    cid = np.floor(x * cols).astype(np.int32)
    rid = np.floor(y * rows).astype(np.int32)
    fx = (x * cols) % 1.0
    fy = (y * rows) % 1.0

    # Sleek anodized aluminum mullions & deep architectural floor slab spandrels
    if style == "artdeco":
        mullion_v = (fx < 0.14) | (fx > 0.86)
        spandrel_h = (fy < 0.26) | (fy > 0.90)
    elif style == "cantilever":
        mullion_v = (fx < 0.08) | (fx > 0.92)
        spandrel_h = (fy < 0.20) | (fy > 0.92)
    else:
        mullion_v = (fx < 0.095) | (fx > 0.905)
        spandrel_h = (fy < 0.23) | (fy > 0.91)
    frame = mullion_v | spandrel_h

    # Louvered dark mechanical equipment floors (row % 14 == 0)
    mech_floor = (rid % 14) == 0
    louvers = np.sin(fy * 12.0 * math.pi) * 0.5 + 0.5

    # Realistic contiguous multi-bay office suites (only ~20-24% lit, NO random pixel noise!)
    suite_map = np.zeros((rows, cols), dtype=np.float32)
    suite_tone = np.zeros((rows, cols), dtype=np.float32)
    for r in range(rows):
        if (r % 14) == 0:
            continue
        if rng.random() < 0.58:
            # Place 1 or 2 contiguous horizontal suites of 3..8 bays
            n_suites = 2 if rng.random() < 0.32 else 1
            for _ in range(n_suites):
                span = int(rng.integers(3, 9))
                start = int(rng.integers(0, cols))
                intensity = float(rng.uniform(0.55, 1.0))
                tone = float(rng.random())
                for k in range(span):
                    cc = (start + k) % cols
                    suite_map[r, cc] = max(suite_map[r, cc], intensity)
                    suite_tone[r, cc] = tone
        elif rng.random() < 0.22:
            # Single quiet late-night office bay
            cc = int(rng.integers(0, cols))
            suite_map[r, cc] = float(rng.uniform(0.45, 0.72))
            suite_tone[r, cc] = float(rng.random())

    lit_strength = suite_map[rid, cid]
    is_lit = (lit_strength > 0.05) & (~frame) & (~mech_floor)
    tone = suite_tone[rid, cid]

    # Subtle ceiling light fixture gradient + half-drawn Venetian blinds on some floors
    ceil_grad = np.clip(0.32 + 0.68 * np.power(np.clip(1.0 - fy, 0.0, 1.0), 0.75), 0.22, 1.0)
    has_blind = (rng.random((rows, cols)) > 0.62)[rid, cid]
    blind_mask = has_blind & (fy < 0.48)
    blind_stripe = np.where(blind_mask, 0.55 + 0.25 * np.sin(fy * 64.0 * math.pi), 1.0)
    # Subtle glass rain streaks & sky reflection tint
    noise = _tileable_fbm(size, size, seed=seed + 17, octaves=4, base_freq=8)
    streak = _tileable_fbm(size, size, seed=seed + 29, octaves=3, base_freq=16)
    sky_refl = np.clip(0.28 + 0.72 * (1.0 - y), 0.18, 1.0) * (0.78 + 0.35 * noise)

    if style == "modern_warm":
        glass_base = np.array([0.045, 0.075, 0.125], dtype=np.float32)
        refl_col = np.array([0.14, 0.22, 0.34], dtype=np.float32)
        frame_col = np.array([0.10, 0.12, 0.15], dtype=np.float32)
        win_a = np.array([1.0, 0.84, 0.58], dtype=np.float32)   # champagne warm
        win_b = np.array([0.94, 0.90, 0.82], dtype=np.float32)  # soft cream
        rough_glass = 0.10
        metal_frame = 0.78
    elif style == "modern_cool":
        glass_base = np.array([0.035, 0.085, 0.165], dtype=np.float32)
        refl_col = np.array([0.16, 0.30, 0.48], dtype=np.float32)
        frame_col = np.array([0.12, 0.15, 0.20], dtype=np.float32)
        win_a = np.array([0.74, 0.88, 1.0], dtype=np.float32)   # crisp daylight cyan-white
        win_b = np.array([0.98, 0.87, 0.66], dtype=np.float32)  # soft warm cream
        rough_glass = 0.09
        metal_frame = 0.82
    elif style == "artdeco":
        glass_base = np.array([0.055, 0.068, 0.095], dtype=np.float32)
        refl_col = np.array([0.16, 0.18, 0.24], dtype=np.float32)
        frame_col = np.array([0.20, 0.17, 0.13], dtype=np.float32)  # dark bronze limestone
        win_a = np.array([1.0, 0.78, 0.42], dtype=np.float32)   # warm architectural amber
        win_b = np.array([0.92, 0.82, 0.64], dtype=np.float32)
        rough_glass = 0.13
        metal_frame = 0.45
    else:  # cantilever
        glass_base = np.array([0.04, 0.065, 0.12], dtype=np.float32)
        refl_col = np.array([0.18, 0.24, 0.36], dtype=np.float32)
        frame_col = np.array([0.08, 0.095, 0.12], dtype=np.float32)
        win_a = np.array([0.98, 0.86, 0.64], dtype=np.float32)
        win_b = np.array([0.78, 0.89, 1.0], dtype=np.float32)
        rough_glass = 0.08
        metal_frame = 0.85

    glass_rgb = glass_base * (1.0 - sky_refl[..., None] * 0.45) + refl_col * (sky_refl[..., None] * 0.45)
    # Darken glass softly on mechanical floors with louver ribs
    glass_rgb = np.where(
        mech_floor[..., None],
        frame_col * (0.48 + 0.32 * louvers[..., None]),
        glass_rgb,
    )

    lit_col = (win_a * tone[..., None] + win_b * (1.0 - tone[..., None])) * (ceil_grad * blind_stripe * lit_strength)[..., None]
    rgb = np.where(frame[..., None], frame_col * (0.88 + 0.22 * noise[..., None]), glass_rgb)
    rgb = np.where(is_lit[..., None], np.clip(lit_col * 0.88, 0.0, 1.0), rgb)
    emission = np.where(is_lit[..., None], np.clip(lit_col * 0.78, 0.0, 1.0), np.zeros_like(rgb))

    height = np.where(frame, 0.86, np.where(mech_floor, 0.42 + louvers * 0.24, 0.22 + (streak - 0.5) * 0.04))
    ao = np.where(frame, 0.80, np.where(mech_floor, 0.58 + louvers * 0.22, 0.94))
    rough = np.where(
        frame,
        0.48 if style == "artdeco" else 0.38,
        np.where(mech_floor, 0.62, np.clip(rough_glass + (streak - 0.5) * 0.06, 0.06, 0.20)),
    )
    metal = np.where(frame, metal_frame, np.where(mech_floor, 0.55, 0.45))
    return _pack_rgba(rgb), height_to_normal(height, 3.0), _make_orm(ao, rough, metal), _pack_rgba(emission)


def gen_airbag_vinyl(size=1024, seed=481):
    """Heavy-duty quilted stunt airbag tarpaulin with concentric amber/white target (ZERO pure red)."""
    y = np.linspace(-1.0, 1.0, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(-1.0, 1.0, size, endpoint=False, dtype=np.float32)[None, :]
    u = x * 0.5 + 0.5
    v = y * 0.5 + 0.5

    n_fine = _tileable_fbm(size, size, seed=seed, octaves=4, base_freq=10)
    n_micro = _tileable_fbm(size, size, seed=seed + 19, octaves=3, base_freq=28)

    # Quilted 6x8 inflatable pneumatic chamber baffles
    bu = (u * 6.0) % 1.0
    bv = (v * 8.0) % 1.0
    puff = np.sin(bu * math.pi) * np.sin(bv * math.pi)
    seam = (bu < 0.04) | (bu > 0.96) | (bv < 0.04) | (bv > 0.96)

    navy = np.array([0.11, 0.16, 0.22], dtype=np.float32)
    slate = np.array([0.17, 0.24, 0.32], dtype=np.float32)
    amber = np.array([0.92, 0.66, 0.16], dtype=np.float32)
    white = np.array([0.93, 0.91, 0.87], dtype=np.float32)

    rgb = navy * (1.0 - puff[..., None] * 0.45) + slate * (puff[..., None] * 0.45)

    # Concentric oval stunt target bullseye + crosshairs + perimeter safety stripe
    r = np.sqrt((x / 0.72) ** 2 + (y / 0.68) ** 2)
    ring_outer = (r > 0.62) & (r < 0.72)
    ring_mid = (r > 0.36) & (r < 0.46)
    center_dot = r < 0.14
    cross_h = (np.abs(y) < 0.028) & (np.abs(x) < 0.66) & (np.abs(x) > 0.17)
    cross_v = (np.abs(x) < 0.028) & (np.abs(y) < 0.62) & (np.abs(y) > 0.17)
    border = (np.abs(x) > 0.90) | (np.abs(y) > 0.91)
    h_left = (np.abs(x + 0.16) < 0.032) & (np.abs(y) < 0.22)
    h_right = (np.abs(x - 0.16) < 0.032) & (np.abs(y) < 0.22)
    h_bar = (np.abs(y) < 0.032) & (np.abs(x) < 0.18)

    rgb = np.where(border[..., None], amber, rgb)
    rgb = np.where(ring_outer[..., None], amber, rgb)
    rgb = np.where((ring_mid | cross_h | cross_v | h_left | h_right | h_bar)[..., None], white, rgb)
    rgb = np.where(center_dot[..., None], amber, rgb)
    rgb = rgb * (0.88 + 0.18 * n_fine)[..., None] * (0.86 + 0.18 * puff)[..., None]
    rgb = np.where(seam[..., None], rgb * 0.48, rgb)

    height = np.clip(0.35 + puff * 0.55 + (n_micro - 0.5) * 0.08 - seam.astype(np.float32) * 0.32, 0.0, 1.0)
    ao = np.clip(0.76 + puff * 0.24 - seam.astype(np.float32) * 0.42, 0.28, 1.0)
    rough = np.clip(0.46 + (n_fine - 0.5) * 0.16 + seam.astype(np.float32) * 0.22, 0.28, 0.82)
    metal = np.full((size, size), 0.04, dtype=np.float32)
    return _pack_rgba(rgb), height_to_normal(height, 3.8), _make_orm(ao, rough, metal)


def gen_catch_net_mesh(size=512, seed=489):
    """Braided high-strength deceleration net with alpha-cutout squares & amber/white target crosshair."""
    y = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]

    cells = 22.0
    fu = (x * cells) % 1.0
    fv = (y * cells) % 1.0
    rope_u = (fu < 0.12) | (fu > 0.88)
    rope_v = (fv < 0.12) | (fv > 0.88)
    border = (x < 0.055) | (x > 0.945) | (y < 0.055) | (y > 0.945)
    rope = rope_u | rope_v | border

    cx = x - 0.5
    cy = y - 0.5
    dist = np.sqrt(cx * cx + cy * cy)
    is_target = (np.abs(dist - 0.18) < 0.032) | (dist < 0.055)
    is_cross = ((np.abs(cx) < 0.018) & (np.abs(cy) < 0.24)) | ((np.abs(cy) < 0.018) & (np.abs(cx) < 0.24))

    twist = np.sin((x * 96.0 + y * 96.0) * math.pi) * 0.5 + 0.5
    n_micro = _tileable_fbm(size, size, seed=seed, octaves=3, base_freq=12)

    rope_dark = np.array([0.16, 0.22, 0.28], dtype=np.float32)
    amber = np.array([0.92, 0.65, 0.16], dtype=np.float32)
    white = np.array([0.92, 0.90, 0.84], dtype=np.float32)

    rgb = rope_dark * (0.82 + 0.36 * twist)[..., None]
    rgb = np.where((is_target | border)[..., None], amber, rgb)
    rgb = np.where(is_cross[..., None], white, rgb)
    rgb *= (0.90 + 0.18 * n_micro)[..., None]

    # Open square mesh alpha cutout (solid border, solid braided cords, transparent holes)
    alpha = np.where(rope, 1.0, 0.0).astype(np.float32)
    height = np.where(rope, 0.55 + twist * 0.35, 0.0).astype(np.float32)
    ao = np.where(rope, 0.72 + twist * 0.28, 0.4).astype(np.float32)
    rough = np.full((size, size), 0.78, dtype=np.float32)
    metal = np.full((size, size), 0.05, dtype=np.float32)
    return _pack_rgba(rgb, alpha), height_to_normal(height, 3.0), _make_orm(ao, rough, metal)


# ---------------------------------------------------------------------------
# EEVEE Verification Rendering & GLB Export
# ---------------------------------------------------------------------------

def render_preview(
    cam_pos,
    target_pos,
    out_path,
    lens=48,
    res=(960, 720),
    bg_color=(0.07, 0.10, 0.15),
    key_strength=4.5,
    fill_strength=2.2,
    rim_strength=5.5,
    world_strength=0.65,
    extra_lights=None,
    clip_end=500.0,
):
    """Render an isolated EEVEE verification frame with temporary 3-point lights (removed afterward)."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_path
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.0

    # Temporary world background (lookup by node type for locale-independence!)
    prev_world = scene.world
    tmp_world = bpy.data.worlds.new("_TmpPreviewWorld")
    tmp_world.use_nodes = True
    bg = next((n for n in tmp_world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (*bg_color, 1.0)
        bg.inputs["Strength"].default_value = world_strength
    scene.world = tmp_world

    tmp_objs = []
    cam_loc = Vector(cam_pos)
    tgt = Vector(target_pos)
    fwd = (tgt - cam_loc).normalized()
    dist = max(0.5, (tgt - cam_loc).length)

    # Camera
    cam_data = bpy.data.cameras.new("_TmpCam")
    cam_data.lens = lens
    cam_data.clip_start = 0.05
    cam_data.clip_end = clip_end
    cam_obj = bpy.data.objects.new("_TmpCam", cam_data)
    cam_obj.location = cam_loc
    cam_obj.rotation_euler = fwd.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    prev_cam = scene.camera
    scene.camera = cam_obj
    tmp_objs.append(cam_obj)

    def _add_area(name, loc, energy, color, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy * (dist ** 2) * 14.0
        ld.color = color
        ld.size = size * max(0.45, dist * 0.65)
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = (tgt - Vector(loc)).normalized().to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        tmp_objs.append(lo)

    right = fwd.cross(Vector((0, 0, 1)))
    if right.length < 1e-4:
        right = Vector((1, 0, 0))
    else:
        right.normalize()
    up = right.cross(fwd).normalized()

    if not extra_lights:
        _add_area("_TmpKey", cam_loc + right * dist * 0.75 + up * dist * 0.65, key_strength, (1.0, 0.94, 0.85), 1.4)
        _add_area("_TmpFill", cam_loc - right * dist * 0.85 + up * dist * 0.25, fill_strength, (0.72, 0.85, 1.0), 2.2)
        _add_area("_TmpRim", tgt + fwd * dist * 0.75 + up * dist * 0.85 - right * dist * 0.35, rim_strength, (0.86, 0.94, 1.0), 1.8)
    else:
        for spec in extra_lights:
            _add_area(*spec)

    bpy.ops.render.render(write_still=True)

    # Clean up temporary preview rig so nothing leaks into .blend / .glb exports
    scene.camera = prev_cam
    scene.world = prev_world
    for o in tmp_objs:
        otype = o.type
        data = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if data and data.users == 0:
            if otype == "CAMERA":
                bpy.data.cameras.remove(data)
            elif otype == "LIGHT":
                bpy.data.lights.remove(data)
    bpy.data.worlds.remove(tmp_world)


def export_glb(objs, out_path, export_skins=False, export_morph=False, export_apply=True):
    """Export strictly selected objects to GLB (Three.js Y-up, WEBP packed PBR textures)."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    # Triangulate ngons/caps cleanly when no shape keys prevent it so tangents always export
    for o in objs:
        if o.type == "MESH" and not o.data.shape_keys:
            has_ngon = any(len(p.vertices) > 4 for p in o.data.polygons)
            if has_ngon:
                bm = bmesh.new()
                bm.from_mesh(o.data)
                bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
                bm.to_mesh(o.data)
                bm.free()
                o.data.update()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=export_apply,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_skins=export_skins,
        export_morph=export_morph,
        export_morph_normal=export_morph,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_vertex_color="MATERIAL",
        export_all_vertex_colors=True,
    )


def collect_mesh_stats(objs):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tri_count = 0
    vert_count = 0
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    mats = set()
    imgs = set()
    bones = []
    shape_keys = {}
    empties = []

    for o in objs:
        if o.type == "EMPTY":
            empties.append(o.name)
            continue
        if o.type == "ARMATURE":
            bones.extend([b.name for b in o.data.bones])
            continue
        if o.type != "MESH":
            continue
        eval_obj = o.evaluated_get(depsgraph)
        me = eval_obj.to_mesh()
        me.calc_loop_triangles()
        tri_count += len(me.loop_triangles)
        vert_count += len(me.vertices)
        for v in me.vertices:
            wv = o.matrix_world @ v.co
            for i in range(3):
                bmin[i] = min(bmin[i], wv[i])
                bmax[i] = max(bmax[i], wv[i])
        eval_obj.to_mesh_clear()
        for m in o.data.materials:
            if m:
                mats.add(m.name)
                if m.use_nodes:
                    for n in m.node_tree.nodes:
                        if n.type == "TEX_IMAGE" and n.image:
                            imgs.add(n.image.name)
        if o.data.shape_keys:
            shape_keys[o.name] = [k.name for k in o.data.shape_keys.key_blocks]

    # Convert Blender Z-up bbox to Three.js Y-up: (x, y, z)_B -> (x, z, -y)_T
    three_min = [round(bmin.x, 3), round(bmin.z, 3), round(-bmax.y, 3)]
    three_max = [round(bmax.x, 3), round(bmax.z, 3), round(-bmin.y, 3)]
    return {
        "tri_count": tri_count,
        "vert_count": vert_count,
        "bbox_blender_min": [round(bmin.x, 3), round(bmin.y, 3), round(bmin.z, 3)],
        "bbox_blender_max": [round(bmax.x, 3), round(bmax.y, 3), round(bmax.z, 3)],
        "bbox_three_min": three_min,
        "bbox_three_max": three_max,
        "materials": sorted(mats),
        "images": sorted(imgs),
        "bone_count": len(bones),
        "bones": bones,
        "shape_keys": shape_keys,
        "empties": sorted(empties),
    }
