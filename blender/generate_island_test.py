import bpy
import math
import random
import os

# Limpiar escena inicial
bpy.ops.wm.read_factory_settings(use_empty=True)

scene = bpy.context.scene
random.seed(42)

# Materiales por tipo de ciudad
COLORS = {
    "ocean": (0.02, 0.08, 0.18, 1.0),
    "agrarias": (0.12, 0.55, 0.24, 1.0),
    "industriales": (0.75, 0.42, 0.08, 1.0),
    "urbanas": (0.16, 0.40, 0.85, 1.0),
    "tecnologicas": (0.52, 0.22, 0.88, 1.0),
    "petroleras": (0.22, 0.26, 0.32, 1.0),
    "building": (0.88, 0.90, 0.94, 1.0),
    "accent": (0.98, 0.78, 0.15, 1.0),
}

mats = {}
for name, rgba in COLORS.items():
    m = bpy.data.materials.new(name=f"Mat_{name}")
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.55 if name != "ocean" else 0.15
    mats[name] = m

# Océano base
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.15))
ocean = bpy.context.active_object
ocean.name = "Ocean"
ocean.data.materials.append(mats["ocean"])

# Cupos exactos de 25 ciudades
types_list = (
    ["agrarias"] * 10
    + ["industriales"] * 5
    + ["urbanas"] * 5
    + ["tecnologicas"] * 3
    + ["petroleras"] * 2
)
random.shuffle(types_list)

# 25 hexágonos en cuadrícula 5x5 con ligero relieve de isla
hex_radius = 1.05
dx = hex_radius * 1.82
dy = hex_radius * 1.58

idx = 0
for r in range(5):
    for c in range(5):
        city_type = types_list[idx]
        x = (c - 2) * dx + (dx * 0.5 if r % 2 else 0.0)
        y = (r - 2) * dy
        dist = math.hypot(x, y)
        height = max(0.35, 1.15 - dist * 0.12 + random.uniform(-0.1, 0.15))

        # Celda hexagonal
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=6,
            radius=hex_radius * 0.96,
            depth=height,
            location=(x, y, height / 2 - 0.15),
        )
        tile = bpy.context.active_object
        tile.name = f"Zona_{idx + 1:02d}_{city_type}"
        tile.data.materials.append(mats[city_type])

        # Mini-edificio 3D según tipo
        top_z = height - 0.15
        if city_type == "urbanas":
            for ox, oy, bh in [(-0.2, -0.1, 0.7), (0.2, 0.15, 0.95), (0.0, -0.25, 0.55)]:
                bpy.ops.mesh.primitive_cube_add(size=0.25, location=(x + ox, y + oy, top_z + bh / 2))
                b = bpy.context.active_object
                b.scale = (1.0, 1.0, bh / 0.25)
                b.data.materials.append(mats["building"])
        elif city_type == "industriales":
            bpy.ops.mesh.primitive_cube_add(size=0.5, location=(x - 0.1, y, top_z + 0.18))
            b = bpy.context.active_object
            b.scale = (1.1, 0.8, 0.7)
            b.data.materials.append(mats["building"])
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.08, depth=0.75, location=(x + 0.22, y + 0.1, top_z + 0.37))
            ch = bpy.context.active_object
            ch.data.materials.append(mats["accent"])
        elif city_type == "tecnologicas":
            bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.28, radius2=0.04, depth=0.95, location=(x, y, top_z + 0.47))
            t = bpy.context.active_object
            t.data.materials.append(mats["accent"])
        elif city_type == "petroleras":
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.28, depth=0.35, location=(x, y, top_z + 0.17))
            p = bpy.context.active_object
            p.data.materials.append(mats["building"])
        else:  # agrarias
            bpy.ops.mesh.primitive_cube_add(size=0.32, location=(x, y, top_z + 0.16))
            a = bpy.context.active_object
            a.data.materials.append(mats["building"])

        idx += 1

# Iluminación
bpy.ops.object.light_add(type="SUN", location=(8, -8, 14))
sun = bpy.context.active_object
sun.data.energy = 3.5
sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(35))

# Cámara isométrica
bpy.ops.object.camera_add(location=(11.5, -11.5, 10.5))
cam = bpy.context.active_object
cam.rotation_euler = (math.radians(54), 0, math.radians(45))
scene.camera = cam

# Rutas de salida
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out_blend = os.path.join(root, "blender", "isla_demo.blend")
out_png = os.path.join(root, "blender", "isla_demo_preview.png")
out_glb_dir = os.path.join(root, "public", "models")
os.makedirs(out_glb_dir, exist_ok=True)
out_glb = os.path.join(out_glb_dir, "isla_demo.glb")

# Guardar .blend y exportar .glb
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB")

# Renderizar preview PNG rápido con Cycles CPU (16 muestras)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.filepath = out_png
bpy.ops.render.render(write_still=True)

print("OK_BLENDER_DEMO:", out_blend, out_glb, out_png)
