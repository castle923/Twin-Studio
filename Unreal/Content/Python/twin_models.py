"""Dimensioned object recipes for v1 Twin Studio. X = width, +Y = front, Z = up.

The models are purpose-built for this editor and need only UE's shipped primitives.
All recipe coordinates are normalized to the object's width, depth and height.
"""
from math import atan2, cos, degrees, hypot, pi, sin

SHAPES = {"box": "Cube", "cylinder": "Cylinder", "sphere": "Sphere"}
EXTRA_TYPES = set("""
    conveyor robot agv rack machine car crate desk partition shelf bench counter
    train track column tent tree campfire building road lamp stairs box cylinder
    sphere assembly asset
""".split())


def make_model(scene, o):
    kind = o["type"]
    width, depth, height = o["w"], o["d"], o["h"]

    def paint(base):
        return scene._finish(o.get("color"), base)

    def part(x, y, z, w, d, h, finish, shape="Cube", yaw=0, pitch=0, roll=0):
        scene._box(x*width, y*depth, z*height, w*width, d*depth, h*height,
                   finish, shape, yaw, pitch, roll)

    def joint(x, y, z, r, mat):
        scene._box(x*width, y*depth, z*height-r, r*2, r*2, r*2, mat, "Sphere")

    def beam(start, end, diameter, mat):
        x, y, z = start[0]*width, start[1]*depth, start[2]*height
        a, b, c = end[0]*width, end[1]*depth, end[2]*height
        dx, dy, dz = a-x, b-y, c-z
        length = hypot(dx, dy, dz)
        scene._box((a+x)/2, (b+y)/2, (c+z-length)/2,
                   diameter, diameter, length, mat, "Cylinder",
                   degrees(atan2(dy, dx)), -degrees(atan2(hypot(dx, dy), dz)))

    def wheels(xs, r, t):
        for x in xs:
            for side in (-1, 1):
                y = side*(depth-t)/2
                scene._box(x*width, y, r-t/2, r*2, r*2, t, "coal", "Cylinder", roll=90)
                scene._box(x*width, side*(depth*.5-t*.11), r-t*.12,
                           r*1.13, r*1.13, t*.24, "metal", "Cylinder", roll=90)

    if kind in SHAPES:
        part(0, 0, 0, 1, 1, 1, paint("marine"), SHAPES[kind])
    elif kind == "assembly":
        for p in o["parts"]:
            finish = scene._finish(p.get("color", o.get("color")), "enamel")
            part(p["x"], p["y"], p["z"], p["w"], p["d"], p["h"],
                 finish, SHAPES[p["shape"]], p.get("rot", 0))
    elif kind == "asset":
        # No filesystem or URL access. Preserve source bounds and leave a clear marker.
        part(0, 0, 0, 1, 1, 1, paint("proxy"))
        for side in (-1, 1):
            part(side*.455, .501, 0, .052, .005, 1, "safety")
        scene.proxies.append(dict(group=scene.group, xyz=scene._world(0, depth*.51+1, height*.55),
                                  yaw=scene.yaw0+90, size=min(width*.075, height*.17, 32)))
    elif kind == "conveyor":
        part(0, 0, .69, 1, .98, .21, paint("marine"))
        part(0, 0, .9, .99, .9, .1, "darksteel")
        n = min(42, max(4, round(width/44)))
        for i in range(n):
            part((i+.5)/n-.5, 0, .965, .065/n, .87, .035, "metal")
        for side in (-1, 1):
            part(0, side*.48, .87, 1, .04, .13, "safety")
            for x in (-.45, -.16, .16, .45):
                part(x, side*.4, 0, .018, .069, .69, "darksteel")
    elif kind == "robot":
        r = min(width, depth, height)*.106
        mat = paint("robot")
        part(0, -.16, 0, .61, .61, .13, "darksteel", "Cylinder")
        part(0, -.16, .13, .42, .42, .16, mat, "Cylinder")
        joints = [(0,-.16,.29), (.04,-.34,.76), (0,.22,.89), (0,.39,.63)]
        for j, position in enumerate(joints):
            if j:
                beam(joints[j-1], position, r*(1.72-.24*j), mat)
            joint(*position, r*(1.10-.13*j), "slate")
        for s in (-1, 1):
            beam((0,.39,.61), (.125*s,.39,.55), r*.5, "metal")
            beam((.125*s,.39,.55), (.125*s,.39,.43), r*.32, "metal")
    elif kind == "agv":
        wheels((-.31, .31), min(height*.23, width*.11), depth*.135)
        part(0, 0, .17, 1, .81, .29, "slate")
        part(0, 0, .43, .99, 1, .32, paint("safety"))
        part(0, 0, .75, .82, .78, .16, "darksteel")
        part(.28, 0, .91, .13, .21, .09, "coal", "Cylinder")
        for side in (-1, 1):
            part(side*.497, 0, .53, .008, .48, .08, "status")
    elif kind in ("rack", "shelf"):
        storage = kind == "rack"
        mat = paint("marine" if storage else "wood")
        for x in (-.476, .476):
            for y in (-.463, .463):
                part(x,y,0,.048,.074,1,mat)
        levels = max(2, min(6, round(height / (98 if storage else 42))))
        for j in range(levels):
            z = .04 + .88*j/levels
            part(0, 0, z, .96, .96, .035, "robot" if storage else mat)
            for i in (-1,0,1):
                if (j+i)%4 == 2:
                    continue
                part(i*.297, -.03, z+.035, .259, .73, .52/levels,
                     ("trim", "linen", "pot", "moss")[(j+i)%4])
    elif kind == "machine":
        mat = paint("enamel")
        part(0, 0, 0, .89, .9, .09, "slate")
        part(0, -.035, .09, 1, .93, .84, mat)
        part(-.117, .448, .29, .64, .042, .5, "marine")
        part(-.117, .473, .43, .51, .023, .29, "glass")
        part(.345, .455, .4, .217, .09, .4, "darksteel")
        part(.345, .501, .58, .177, .008, .177, "glass")
        for j, color in enumerate(("status","ruby","safety")):
            part(.281+.065*j, .505, .475, .042, .016, .041, color, "Sphere")
        part(.36, -.21, .93, .052, .052, .07, "status", "Cylinder")
    elif kind == "car":
        mat = paint("ruby")
        wheels((-.32, .32), min(width*.096, height*.222), depth*.14)
        part(0, 0, .2, .96, .83, .35, mat)
        part(-.025, 0, .46, .64, .88, .49, "glass", "Sphere")
        part(-.025, 0, .86, .394, .628, .14, mat, "Sphere")
        for side in (-1,1):
            part(0, side*.439, .43, .9, .06, .13, mat)
            part(.001, side*.402, .565, .031, .023, .22, mat)
            part(.474, side*.293, .395, .054, .176, .119, "opal")
            part(-.477, side*.293, .38, .044, .176, .15, "ruby")
        part(.488, 0, .241, .023, .41, .16, "coal")
    elif kind == "crate":
        part(0, 0, .02, .96, .94, .98, paint("floor0"))
        for i in (-1, 1):
            part(i*.458, 0, 0, .08, 1, 1, "trim")
            part(0, 0, .45+.398*i, 1, 1, .098, "trim")
        part(0, .474, .42, .31, .01, .23, "cream")
    elif kind == "desk":
        part(0,0,.92,1,1,.08,paint("wood"))
        for side in (-1,1):
            part(.427*side,0,0,.042,.86,.92,"darksteel")
        part(0,-.357,.43,.85,.041,.44,"metal")
        part(.28,.164,.861,.219,.51,.059,"slate")
    elif kind == "partition":
        part(0,0,0,1,.88,1,paint("moss"))
        for side in (-1,1):
            part(.49*side,0,0,.02,1,1,"metal")
        part(0,0,.973,1,1,.027,"metal")
    elif kind == "bench":
        mat = paint("wood")
        for side in (-1,1):
            part(.393*side,0,0,.044,.833,.5,"darksteel")
            part(.393*side,-.409,.5,.044,.09,.47,"darksteel")
        for j in range(5):
            part(0,-.33+j*.18,.5,1,.16,.076,mat)
        for j in range(3):
            part(0,-.361,.666+j*.115,1,.083,.099,mat)
    elif kind == "counter":
        part(0,0,0,.93,.82,.916,paint("wood"))
        part(0,0,.91,1,1,.09,"counter")
        part(0,.407,.817,.93,.025,.025,"brass")
        for side in (-1,1):
            part(side*.404,0,0,.024,.87,.91,"trim")
    elif kind == "track":
        n = max(3, min(68, round(width/83)))
        for i in range(n):
            part((i+.5)/n-.5,0,0,.32/n,1,.38,"trim")
        for side in (-1,1):
            part(0,side*.263,.38,1,.061,.62,paint("metal"))
    elif kind == "train":
        mat = paint("enamel")
        part(0,0,.014,.92,.81,.226,"darksteel")
        part(0,0,.17,.986,.96,.747,mat)
        part(0,0,.903,.964,.887,.097,"metal")
        for side in (-1,1):
            part(.493*side,0,.51,.015,.83,.302,"glass")
            part(0,.483*side,.3,.989,.027,.097,"marine")
            for k in range(16):
                x = (k+.5)*.059-.472
                if k%4 == 1:
                    part(x,.488*side,.198,.052,.023,.636,"metal")
                    for u in (-1,1):
                        part(x+.011*u,.499*side,.535,.018,.004,.213,"glass")
                else:
                    part(x,.485*side,.51,.048,.021,.27,"glass")
            part(.494*side,.333,.283,.012,.093,.086,"opal")
            part(.494*side,-.333,.283,.012,.093,.086,"opal")
    elif kind == "column":
        part(0,0,0,1,1,.09,"darksteel")
        part(0,0,.09,.87,.87,.84,paint("concrete"))
        part(0,0,.93,1,1,.07,"metal")
    elif kind == "tent":
        mat = paint("moss")
        span, rise = width*.5, height*.94
        length = hypot(span, rise)
        slant = degrees(atan2(rise,span))
        part(0, 0, 0, 1, 1, .032, "slate")
        for side in (-1,1):
            scene._box(width*.25*side, 0, height*.465, length, depth, .036*height,
                       mat, pitch=-side*slant)
            beam((side*.497, .496, .018), (0,.496,.958), min(width,height)*.017, "safety")
        for j in range(10):
            part(0,-.48,.02+j*.09,.94-.091*j,.026,.093,mat)
        part(0,-.09,.035,.54,.66,.13,"linen")
    elif kind == "tree":
        part(0,0,0,.117,.117,.72,"trim","Cylinder")
        mat = paint("leaf")
        for j in range(5):
            a = j*2*pi/5
            part(.185*cos(a),.185*sin(a),.317+j*.038,.616,.616,.372,
                 mat if j%2 == 0 else "spruce","Sphere")
        part(0,0,.521,.796,.796,.479,mat,"Sphere")
    elif kind == "campfire":
        for j in range(10):
            a = 2*pi*j/10
            part(.398*cos(a),.398*sin(a),0,.212,.187,.26,"concrete","Sphere")
        for s in (-1,1):
            beam((-.253,s*.187,.16),(.253,-s*.187,.16),height*.167,"trim")
            part(s*.137,0,.171,.24,.311,.538,paint("fire"),"Sphere")
        part(0,0,.19,.19,.22,.81,"opal","Sphere")
        scene._lamp(0,0,height*.825,1310,531,False,kelvin=1900.)
    elif kind == "building":
        mat = paint("concrete")
        part(0,0,0,.96,.96,.96,mat)
        part(-.083,-.024,.96,.56,.68,.04,"metal")
        n = max(1,min(18,round(height/330)))
        for side in (-1,1):
            for j in range(n):
                z = (j+.31)*.95/n
                pane = "opal" if scene.style["light"]=="night" and j%5 == 1 else "glass"
                part(0,.481*side,z,.886,.018,.453/n,pane)
                part(.481*side,0,z,.018,.886,.453/n,pane)
            for j in (-1,0,1):
                part(j*.24,.49*side,0,.022,.02,.956,mat)
                part(.49*side,j*.24,0,.02,.022,.956,mat)
    elif kind == "road":
        part(0,0,0,1,1,.93,paint("asphalt"))
        for side in (-1,1):
            part(0,.439*side,.93,1,.021,.07,"cream")
        n = max(2,min(42,round(width/570)))
        for i in range(n):
            part((i+.5)/n-.5,0,.93,.55/n,.018,.07,"safety")
    elif kind == "lamp":
        part(0,0,0,.51,.51,.09,"darksteel","Cylinder")
        part(0,0,.09,.14,.14,.76,paint("darksteel"),"Cylinder")
        part(0,0,.84,.96,.96,.139,"opal","Sphere")
        part(0,0,.954,.84,.84,.046,"darksteel","Cylinder")
        if scene.style["light"] != "day":
            scene._lamp(0,depth*.29,height*.83,1590,height*1.61,False)
    elif kind == "stairs":
        n = max(2, min(54, round(height/17)))
        for i in range(n):
            part(0,.5-(i+.5)/n,0,1,1/n,(i+1)/n,paint("concrete"))
    else:
        raise ValueError(f"Missing recipe for {kind}")
