"""Prerender Gherkin's original GLBs; no runtime engine or asset conversion is required.

  blender -b -t 2 -P apps/client/src/art/make_result_gestures.py -- /tmp/liza-gestures
  python3 apps/client/src/art/make_result_gestures.py /tmp/liza-gestures  # Pillow
"""
from pathlib import Path
import math
import sys

ART = Path(__file__).resolve().parents[2] / "public" / "art"
HEROES = ("roller", "boar", "scout", "smith", "tide", "spark")
# Relative to the game mesh: body, head, right sleeve, left sleeve, legs and tail.
# Triples are Blender world X/Y/Z angles; quaternion conversion preserves rig axes.
KEYS = {
    # Rodel: brace, knock his breastplate, sweep a raised gauntlet into a guard.
    "roller": [
        {},
        {"body":(9,0,-13),"head":(13,0,9),"armR":(-47,3,18),"armL":(-15,19,-7)},
        {"body":(7,-6,-18),"head":(-3,4,8),"armR":(-65,8,26),"armL":(-10,30,-5)},
        {"body":(-3,8,12),"head":(-5,-3,-12),"armR":(-13,-144,-9),"armL":(-29,21,-4)},
        {"body":(-2,6,8),"head":(0,1,-7),"armR":(-18,-124,-8),"armL":(-34,17,-4)},
    ],
    # Colmillo: crouch, stamp and lift both arms as a tusked roar.
    "boar": [
        {},
        {"body":(18,3,-13),"head":(-7,1,14),"armL":(-28,17,0),"armR":(-34,-21,0),"legR":(-13,0,0)},
        {"body":(-7,4,14),"head":(-15,0,-10),"jaw":(26,0,0),"armR":(-20,-115,0),"armL":(-12,93,0)},
        {"body":(-4,5,11),"head":(-12,-4,-14),"jaw":(20,0,0),"armR":(-15,-97,0),"armL":(-4,74,0)},
        {"body":(0,5,10),"head":(-6,-4,-12),"jaw":(10,0,0),"armR":(-13,-78,0),"armL":(-3,58,0)},
    ],
    # Zarza: hop sideways and finish with the blowpipe as a salute.
    "scout": [
        {},
        {"body":(8,-10,-14),"head":(7,3,16),"armR":(-14,-19,0),"legR":(-23,0,0),"tail":(0,0,20)},
        {"body":(-6,13,39),"head":(-8,-9,-26),"armR":(-51,-55,0),"armL":(-6,93,-10),"legR":(-43,2,0),"legL":(21,-10,0),"tail":(9,-15,-40)},
        {"body":(-6,-9,-11),"head":(12,9,13),"armR":(-49,-97,0),"armL":(-14,38,0),"legR":(-9,-7,0),"tail":(0,9,20)},
        {"body":(0,-6,-11),"head":(6,7,10),"armR":(-44,-89,0),"armL":(-10,26,0),"tail":(0,7,22)},
    ],
    # Fragua: strike the gauntlets and present the glowing anvil face.
    "smith": [
        {},
        {"body":(4,4,10),"head":(7,5,-11),"armR":(-30,-57,0),"armL":(-45,16,2)},
        {"body":(13,-6,-8),"head":(12,5,9),"armR":(-70,5,-19),"armL":(-68,-5,18)},
        {"body":(-5,7,9),"head":(-7,-3,-7),"armR":(-10,-94,4),"armL":(-59,18,-16)},
        {"body":(-3,6,8),"head":(-4,-3,-7),"armR":(-13,-85,4),"armL":(-58,15,-16)},
    ],
    # Jonquera: trace an arc with the reed bell, then bow with staff upright.
    "tide": [
        {},
        {"body":(-8,7,13),"head":(0,-6,-15),"armR":(10,-36,-15),"armL":(-16,29,0)},
        {"body":(-7,-10,-19),"head":(-4,4,17),"armR":(-22,-55,0),"armL":(-12,74,0)},
        {"body":(17,-4,-2),"head":(10,5,5),"armR":(-17,-18,0),"armL":(-10,44,0)},
        {"body":(8,-4,-2),"head":(3,5,5),"armR":(-15,-12,0),"armL":(-10,52,0)},
    ],
    # Candil: a small two-foot hop with antennae and scarf trailing.
    "spark": [
        {},
        {"body":(14,-4,0),"head":(8,0,6),"armR":(15,-13,0),"armL":(14,15,0),"tail":(0,0,15)},
        {"body":(-11,11,26),"head":(-10,-11,-17),"armR":(-15,-130,0),"armL":(-20,101,0),"legR":(-36,-6,0),"legL":(-18,10,0),"tail":(12,7,-24)},
        {"body":(-5,-8,-12),"head":(-1,5,9),"armR":(-12,-112,0),"armL":(-17,77,0),"tail":(9,-5,26)},
        {"body":(-1,-6,-10),"head":(2,7,7),"armR":(-15,-99,0),"armL":(-15,54,0),"tail":(8,-4,20)},
    ],
}
TIMES = (0, .23, .46, .71, 1)
N = 18


def draw(bpy, tmp):
    from mathutils import Euler, Vector
    for hero in HEROES:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(ART / (hero + ".glb")))
        sc = bpy.context.scene
        arm = next(o for o in sc.objects if o.type == "ARMATURE")
        if arm.animation_data:
            for track in arm.animation_data.nla_tracks:
                track.mute = True
            arm.animation_data.action = None
        for p in arm.pose.bones:
            p.matrix_basis.identity()
        # The rolling form is baked on its own joint and hidden in Rodel's standing pose.
        if (shell := arm.pose.bones.get("shell")) is not None:
            shell.scale = (.001, .001, .001)
        bpy.ops.object.camera_add(location=(2.75, -7, 3.05))
        cam = bpy.context.object
        cam.rotation_euler = (Vector((.03,0,1.28))-cam.location).to_track_quat("-Z","Y").to_euler()
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = 3.1 if hero != "tide" else 3.25
        sc.camera = cam
        sc.render.engine = "BLENDER_WORKBENCH"
        shade = sc.display.shading
        shade.light = "STUDIO"
        shade.studio_light = "paint.sl"
        shade.color_type = "VERTEX"
        shade.show_cavity = True
        shade.cavity_type = "WORLD"
        shade.cavity_ridge_factor = 1.02
        shade.cavity_valley_factor = .72
        shade.show_specular_highlight = True
        shade.show_shadows = True
        sc.render.film_transparent = True
        sc.render.resolution_x = sc.render.resolution_y = 224
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGBA"
        sc.view_settings.view_transform = "Standard"
        arm_rot = arm.matrix_world.to_quaternion()
        for i in range(N):
            t = i/(N-1)
            k = next(j for j in range(len(TIMES)-1) if t <= TIMES[j+1])
            v = (t-TIMES[k])/(TIMES[k+1]-TIMES[k])
            v = v*v*(3-2*v)
            for p in arm.pose.bones:
                a = KEYS[hero][k].get(p.name, (0,0,0))
                b = KEYS[hero][k+1].get(p.name, (0,0,0))
                e = Euler(tuple(math.radians(x+(y-x)*v) for x,y in zip(a,b)))
                basis = arm_rot @ p.bone.matrix_local.to_quaternion()
                p.rotation_mode = "QUATERNION"
                p.rotation_quaternion = basis.inverted() @ e.to_quaternion() @ basis
            amount = {"scout":.40,"spark":.34,"boar":.10}.get(hero, .035)
            hop = max(0, math.sin(math.pi*max(0,min(1,(t-.23)/.51))))
            arm.location.z = amount*hop
            sc.render.filepath = str(tmp / f"{hero}-{i:02}.png")
            bpy.ops.render.render(write_still=True)


def pack(tmp):
    from PIL import Image
    out = ART / "result"
    out.mkdir(exist_ok=True)
    for hero in HEROES:
        frames = [Image.open(tmp / f"{hero}-{i:02}.png").convert("RGBA") for i in range(N)]
        still = out / (hero + "-still.webp")
        clip = out / (hero + ".webp")
        still_tmp, clip_tmp = still.with_suffix(".tmp"), clip.with_suffix(".tmp")
        frames[-1].save(still_tmp, format="WEBP", quality=88, method=6)
        frames[0].save(clip_tmp, format="WEBP", save_all=True, append_images=frames[1:],
                       lossless=False, duration=[75]*(N-1)+[320],
                       loop=1, quality=80, method=6, minimize_size=True, background=(0,0,0,0))
        still_tmp.replace(still)
        clip_tmp.replace(clip)


if __name__ == "__main__":
    try:
        import bpy
    except ImportError:
        pack(Path(sys.argv[-1]).resolve())
    else:
        folder = Path(sys.argv[-1]).resolve()
        folder.mkdir(parents=True, exist_ok=True)
        draw(bpy, folder)
