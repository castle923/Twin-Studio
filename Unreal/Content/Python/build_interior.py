"""Executed only inside a full UE Editor session via -ExecutePythonScript."""
import hashlib
import json
import os
from pathlib import Path
import sys
import traceback

import unreal as ue

ROOT = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir()))
sys.path.insert(0, str(ROOT / "Content" / "Python"))
from layout import Interior

assets = ue.EditorAssetLibrary
materials = ue.MaterialEditingLibrary
tools = ue.AssetToolsHelpers.get_asset_tools()
levels = ue.get_editor_subsystem(ue.LevelEditorSubsystem)
actors = ue.get_editor_subsystem(ue.EditorActorSubsystem)
FINISH_PATH = "/Game/DigitalTwin/Finishes_v1"


def demand(ok, message):
    if not ok:
        raise RuntimeError(message)
    return ok


def srgb(hex_code, multiplier=1.):
    def linear(byte):
        x = int(byte, 16) / 255
        return (x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) * multiplier
    return ue.LinearColor(*(linear(hex_code[k:k+2]) for k in (0, 2, 4)), 1.0)


def master_material():
    path = FINISH_PATH + "/M_Interior"
    if assets.does_asset_exist(path):
        return demand(assets.load_asset(path), "Unable to load " + path)
    assets.make_directory(FINISH_PATH)
    mat = demand(tools.create_asset("M_Interior", FINISH_PATH, ue.Material,
                                    ue.MaterialFactoryNew()), "Cannot create M_Interior")
    for name, slot, node, default, y in [
        ("Albedo", ue.MaterialProperty.MP_BASE_COLOR,
         ue.MaterialExpressionVectorParameter, srgb("F2EADD"), 0),
        ("Roughness", ue.MaterialProperty.MP_ROUGHNESS,
         ue.MaterialExpressionScalarParameter, .5, 240),
        ("Metallic", ue.MaterialProperty.MP_METALLIC,
         ue.MaterialExpressionScalarParameter, 0., 430),
        ("Glow", ue.MaterialProperty.MP_EMISSIVE_COLOR,
         ue.MaterialExpressionVectorParameter, srgb("000000"), 630),
    ]:
        p = demand(materials.create_material_expression(mat, node, -360, y), name)
        p.set_editor_property("parameter_name", name)
        p.set_editor_property("default_value", default)
        demand(materials.connect_material_property(p, "", slot), "Connect failed: " + name)
    materials.recompile_material(mat)
    demand(assets.save_loaded_asset(mat, False), "Saving M_Interior failed")
    return mat


def instance(master, key, recipe):
    color, roughness, metallic, glow = recipe
    suffix = hashlib.sha256(repr(recipe).encode("ascii")).hexdigest()[:8]
    name = "MI_" + key + "_" + suffix
    path = FINISH_PATH + "/" + name
    if assets.does_asset_exist(path):
        return demand(assets.load_asset(path), "Unable to load " + path)
    mi = demand(tools.create_asset(name, FINISH_PATH, ue.MaterialInstanceConstant,
                                    ue.MaterialInstanceConstantFactoryNew()), name)
    materials.set_material_instance_parent(mi, master)
    # A false return can also mean an unchanged parameter. Verify by saving the instance.
    materials.set_material_instance_vector_parameter_value(mi, "Albedo", srgb(color))
    materials.set_material_instance_scalar_parameter_value(mi, "Roughness", roughness)
    materials.set_material_instance_scalar_parameter_value(mi, "Metallic", metallic)
    materials.set_material_instance_vector_parameter_value(mi, "Glow", srgb(color, glow))
    materials.update_material_instance(mi)
    demand(assets.save_loaded_asset(mi, False), "Saving " + name + " failed")
    return mi


def spawn(cls, xyz, yaw, group, label, pitch=0, roll=0):
    loc = ue.Vector(*xyz)
    rot = ue.Rotator(roll=roll, pitch=pitch, yaw=yaw)
    actor = demand(actors.spawn_actor_from_class(cls, loc, rot), "Spawn failed: " + label)
    actor.set_actor_location_and_rotation(loc, rot, False, True)
    actor.set_actor_label(label)
    actor.set_folder_path(group)
    return actor


def lighting(scene):
    for n, lamp in enumerate(scene.lamps):
        a = spawn(ue.PointLight, lamp.xyz, 0, lamp.group, f"Fill_{n+1}")
        c = a.get_component_by_class(ue.PointLightComponent)
        c.set_mobility(ue.ComponentMobility.MOVABLE)
        c.set_editor_property("intensity_units", ue.LightUnits.LUMENS)
        c.set_editor_property("use_temperature", True)
        c.set_editor_property("temperature", float(lamp.kelvin))
        c.set_editor_property("cast_shadows", lamp.shadows)
        c.set_editor_property("source_radius", 4.)
        c.set_editor_property("attenuation_radius", float(lamp.radius))
        c.set_intensity(float(lamp.lumens))
    direction = 156
    for obj in scene.objects:
        if obj["type"] == "window":
            direction = obj.get("rot", 0) + 66
            break
    sun = spawn(ue.DirectionalLight, (scene.w/2, scene.d/2, scene.h+140),
                direction, "Lighting", "Window daylight", -24)
    c = sun.get_component_by_class(ue.DirectionalLightComponent)
    c.set_mobility(ue.ComponentMobility.MOVABLE)
    c.set_editor_property("use_temperature", True)
    c.set_editor_property("temperature", 5800. if scene.kelvin > 4000 else 4500.)
    c.set_intensity((12000. if scene.outdoor else 1500.) * scene.brightness)
    if scene.outdoor or scene.industrial:
        c.set_editor_property("atmosphere_sun_light", True)
        spawn(ue.SkyAtmosphere, (0,0,0), 0, "Lighting", "Atmosphere")
    sky = spawn(ue.SkyLight, (scene.w/2, scene.d/2, scene.h+240), 0, "Lighting", "Sky fill")
    sky_c = sky.get_component_by_class(ue.SkyLightComponent)
    sky_c.set_mobility(ue.ComponentMobility.MOVABLE)
    sky_c.set_intensity(.4*scene.brightness)
    sky_c.recapture_sky()


def build():
    path = Path(os.environ.get("TWIN_INPUT", ROOT.parent / "scenes" / "kitchen.json"))
    payload = path.read_bytes()
    scene = Interior(json.loads(payload.decode("utf-8-sig")))
    sha = hashlib.sha256(payload).hexdigest()
    # Always use a new map. Running Build again never replaces an artist's edited map.
    folder = "/Game/DigitalTwin"
    assets.make_directory(folder)
    base = folder + "/Room_" + sha[:12]
    target = base
    serial = 1
    while (assets.does_asset_exist(target) or
           (ROOT / "Content" / (target[6:] + ".umap")).exists()):
        serial += 1
        target = base + "_" + str(serial)
    demand(levels.new_level(target), "Could not create map " + target)
    basic = {shape: demand(assets.load_asset("/Engine/BasicShapes/" + shape), shape)
             for shape in ("Cube", "Cylinder", "Sphere")}
    master = master_material()
    palette = {k: instance(master, k, scene.palette[k])
               for k in sorted(set(p.finish for p in scene.pieces))}
    for n, piece in enumerate(scene.pieces):
        label = f"{piece.group.split('/')[-1]}_{piece.finish}_{n:04d}"
        actor = spawn(ue.StaticMeshActor, piece.xyz, piece.yaw, piece.group, label,
                      piece.pitch, piece.roll)
        c = actor.get_component_by_class(ue.StaticMeshComponent)
        c.set_static_mesh(basic[piece.shape])
        c.set_material(0, palette[piece.finish])
        # UE ships 1m primitives. Use actual asset bounds for scale across versions.
        size = basic[piece.shape].get_bounds().box_extent
        actor.set_actor_scale3d(ue.Vector(*(v/(2*e) for v, e in
                                            zip(piece.size, (size.x, size.y, size.z)))))
    for i, proxy in enumerate(scene.proxies):
        a = spawn(ue.TextRenderActor, proxy["xyz"], proxy["yaw"], proxy["group"],
                  f"External GLB proxy {i+1}")
        text = a.get_component_by_class(ue.TextRenderComponent)
        text.set_text("GLB PROXY")
        text.set_world_size(float(proxy["size"]))
        ue.log_warning("Dimensions-only placeholder: " + proxy["group"])
    lighting(scene)
    spawn(ue.PlayerStart, scene.eye, scene.yaw, "Tour", "Start here", scene.pitch)
    view = ue.get_editor_subsystem(ue.UnrealEditorSubsystem)
    view.set_level_viewport_camera_info(ue.Vector(*scene.eye),
                                       ue.Rotator(roll=0, pitch=scene.pitch, yaw=scene.yaw))
    actors.set_selected_level_actors([])
    demand(levels.save_current_level(), "Could not save " + target)
    content_path = ROOT / "Content" / (target[6:] + ".umap")
    demand(content_path.is_file(), "Missing map after save: " + str(content_path))
    marker = ROOT / "Saved" / "DigitalTwin" / "current.json"
    marker.parent.mkdir(parents=True, exist_ok=True)
    report = {"runId": os.environ.get("TWIN_RUN", ""), "sceneSha256": sha,
              "scenePath": str(path.resolve()), "map": target, "eyeCm": scene.eye,
              "environment": scene.environment, "openRoof": scene.outdoor,
              "proxyGroups": [p["group"] for p in scene.proxies],
              "meshes": len(scene.pieces), "pointLights": len(scene.lamps),
              "engine": ue.SystemLibrary.get_engine_version()}
    tmp = marker.with_suffix(".tmp")
    tmp.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(marker)
    ue.log("DigitalTwin map saved: " + target)


try:
    build()
except Exception:
    ue.log_error("DigitalTwin failed\n" + traceback.format_exc())
    raise
