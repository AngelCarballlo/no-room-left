import bpy, math, sys
from pathlib import Path
from mathutils import Vector
from math import radians
import os
P=Path(os.environ.get('TRAIN_OUTPUT','.design-renders'))
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def RGB(hex):
    col=[int(hex[i:i+2],16)/255 for i in [0,2,4]]
    return tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in col)+(1,)
def material(n, v, rough=.53):
    m=bpy.data.materials.new(n);m.diffuse_color=RGB(v);m.use_nodes=True
    nd=m.node_tree.nodes.get('Principled BSDF');nd.inputs['Base Color'].default_value=m.diffuse_color;nd.inputs['Roughness'].default_value=rough
    return m
PA={n:material(n,c) for n,c in {
    'tomato':'C84F35','tilecream':'F3DBA9','darkblue':'293445','copper':'873225','blush':'F5B28D','lemon':'E3AA4F','navy':'24465B','window':'698EA3','sand':'D8BA8C','seat':'F4CC79','seatback':'B9744F','floor':'F5DEB0','aisle':'E4CB9B','parsley':'577237','leaf':'BBD68B','teal':'4B887A','orange':'DE7B4F','sole':'2D3441','dark':'221F26','brown':'835033','skin1':'F9BB88','skin2':'BE845B','skin3':'925C45','cream':'FFF3CC','turq':'79B8AB','mauve':'9B6B91','jade':'547563','powder':'BED7D2','steel':'AA9A83','track':'81736B','white':'FFEFCD','button':'D59B41'}.items()}
def obj(b,n,loc,mt):
    o=bpy.context.object;o.name=n;o.data.materials.append(PA[mt]);return o
def cube(n, xyz, whd, mt, b=.08):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    o=obj(bpy.context.object,n,xyz,mt);o.dimensions=whd
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if b:
        m=o.modifiers.new('Round edges','BEVEL');m.width=b;m.segments=3
        o.modifiers.new('Smooth normals','WEIGHTED_NORMAL')
    return o
def sphere(n,xy,r,mt,sc=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=r,location=xy)
    o=obj(bpy.context.object,n,xy,mt);o.scale=sc
    for p in o.data.polygons:p.use_smooth=True
    return o
def cyl(n,xy,r,h,mt,rot=(0,0,0),v=24,b=.04):
    bpy.ops.mesh.primitive_cylinder_add(vertices=v,radius=r,depth=h,location=xy,rotation=rot)
    o=obj(bpy.context.object,n,xy,mt)
    if b:
        m=o.modifiers.new('Round edges','BEVEL');m.width=b;m.segments=3
        o.modifiers.new('Smooth normals','WEIGHTED_NORMAL')
    return o
def token(n,xy,symbol,mt,r=.17,h=.14):
    if symbol=='square':return cube(n,xy,(r*1.65,r*1.65,h),mt,.025)
    if symbol=='diamond':
        o=cube(n,xy,(r*1.55,r*1.55,h),mt,.025);o.rotation_euler[2]=math.pi/4;return o
    if symbol=='triangle':return cyl(n,xy,r,h,mt,v=3,b=.015)
    return cyl(n,xy,r,h,mt,b=.02)
# Scale model base; the mechanical edge surfaces are rounded, not rendered UI.
cube('Rail bed',(0,0,-.27),(4.9,10.45,.38),'sand',.18)
for y in [i*.48 for i in range(-10,11)]:
    cube('Sleeper',(0,y,-.04),(3.1,.19,.15),'track',.03)
for x in [-1,1]:
    cube('Rail',(x,0,.03),(.13,10.26,.20),'steel',.022)
    for y in [-3.1,-2.5,2.5,3.1]:
        cyl('Wheel',(x,y,.28),.3,.19,'sole',(0,math.pi/2,0))
for y in [-2.75,2.75]:cube('Bogie',(0,y,.31),(2.3,.95,.45),'sole',.06)
# Train: rounded bright exterior cut low on camera side so this is a readable 3D game board.
cube('Underbody',(0,0,.57),(4.23,9.24,.47),'darkblue',.19)
cube('Vermilion carriage',(0,0,.91),(4.27,9.23,.54),'tomato',.23)
cube('Cream floor',(0,0,1.19),(3.86,8.52,.25),'floor',.19)
cube('Aisle mat',(0,0,1.32),(1.21,7.42,.045),'aisle',.03)
for i in [-2.52,-.84,.84,2.52]:
    cube('Standing spot',(0,i,1.36),(.9,.91,.08),'floor',.1)
    cyl('Standing marker',(0,i,1.415),.074,.022,'sand',b=0)
# Left wall has daylight blue windows and clear window pillars, right hugs floor.
for y,len_ in [(-2.87,2.36),(2.87,2.36)]:
    cube('Far sill',(-1.99,y,1.66),(.19,len_,.83),'tomato',.075)
    for q in [y-.57,y+.57]:
        cube('Window glass',(-1.895,q,1.85),(.066,.88,.40),'window',.035)
        cube('Window stripe',(-1.85,q,1.93),(.018,.73,.027),'powder',.008)
    cube('Near sill',(1.98,y,1.40),(.20,len_,.37),'tomato',.087)
    cube('Near sill highlight',(2.046,y,1.58),(.12,len_-.17,.048),'blush',.02)
for y in [-4.18,4.18]:
    cube('Rounded end door',(0,y,1.68),(3.82,.31,.89),'tomato',.15)
    cube('End door glass',(0,y-.18 if y<0 else y-.18,1.88),(2.47,.05,.41),'window',.08)
    for x in [-1.57,1.57]:
        cyl('Headlamp',(x,y-.16,1.48),.17,.105,'cream',(math.pi/2,0,0))
cube('Right door threshold',(1.9,0,1.31),(.49,1.30,.16),'lemon',.04)
cube('Far door threshold',(-1.9,0,1.31),(.49,1.30,.16),'lemon',.04)
for x in [-2.2,2.2]:
    cube('Station platform',(x+(.53 if x>0 else -.53),.03,.22),(1.39,3.11,.45),'tilecream',.13)
    for i in range(-5,6):
        cube('Tactile paving',(x+(.24 if x>0 else -.24),i*.25,.47),(.14,.125,.061),'button',.018)
# Small hand rails, luggage, and seats anchor physical scale.
for x in [-1.29,1.29]:
    for y in [-3.20,3.20]:
        cyl('Grab rail',(x,y,1.86),.045,.92,'steel')
        sphere('Grabrail end',(x,y,2.32),.077,'lemon')
seat_ys=[-3.10,-1.62,1.62,3.10]
for x in [-1.25,1.25]:
    for y in seat_ys:
        good=(x>0 and y<-3)
        m='leaf' if good else 'seat'; e='parsley' if good else 'seatback'
        cube('Seat mount',(x,y,1.43),(1.15,1.11,.22),'sole',.10)
        cube('Seat cushion',(x,y,1.57),(1.13,1.04,.25),m,.12)
        cube('Seat back',(x+(.47 if x>0 else -.47),y,1.79),(.28,1.08,.67),e,.13)
        cube('Seat armrest',(x,y+.50,1.77),(1.03,.13,.14),e,.06)
        if good:
            cube('Move destination plus',(x,y,1.72),(.43,.11,.025),'parsley',.02)
            cube('Move destination plus',(x,y,1.73),(.11,.43,.025),'parsley',.02)
# Tiny passengers: different outfits and physical destination pins; each person is one transform.
def passenger(n,x,y,olive,skin,hair,mark,markmat,style=0,standing=False):
    base=1.38 if standing else 1.71
    zz=0 if standing else .07
    root=bpy.data.objects.new(n,None);bpy.context.collection.objects.link(root);root.location=(x,y,base)
    parts=[]
    def c(n,x,y,z,w,l,h,m,b=.09):parts.append(cube(n,(x,y,z),(w,l,h),m,b))
    def b(n,x,y,z,r,m,sc=(1,1,1)):parts.append(sphere(n,(x,y,z),r,m,sc))
    for k in [-1,1]:
        c('Trouser',k*.17,0,.27,.25,.29,.46,'navy')
        c('Shoe',k*.18,-.07,.08,.28,.40,.19,'sole')
    c('Vest',0,0,.62,.65,.46,.64,olive,.18)
    for k in [-1,1]:
        b('Shoulder',k*.34,-.03,.69,.15,olive,(1,1,1.5))
        b('Mitten',k*.36,-.09,.51,.085,skin)
    b('Head',0,-.02,1.13,.31,skin,(1,1,.98))
    if style==1:
        b('Hat crown',0,.01,1.31,.31,hair,(1,1,.60));c('Hat brim',0,-.21,1.28,.61,.41,.06,hair,.025)
    elif style==2:
        for i,j,z in [(0,.18,1.33),(-.21,.06,1.37),(.22,.03,1.36),(-.09,-.09,1.39),(.09,-.07,1.41)]:
            b('Curl',i,j,z,.15,hair)
    else:
        b('Hair',0,.09,1.29,.31,hair,(1,.9,.65));b('Side part',.155,-.08,1.33,.18,hair,(1.02,1,.63))
    for k in [-1,1]:b('Eye',k*.09,-.300,1.115,.025,'dark')
    b('Nose',0,-.316,1.065,.044,skin)
    # Tilt destination icon toward the camera. It is also identifiable by geometry.
    p=token('Destination pin',(.25,-.28,.78),mark,markmat,.18,.12);p.rotation_euler[0]=radians(61);parts.append(p)
    for item in parts:item.parent=root
    root.rotation_euler[2]=radians(-12)
    return root
passenger('Gap-year backpacker',-1.24,3.10,'teal','skin3','dark','square','teal',2)
passenger('Waiter',1.25,3.10,'powder','skin1','brown','diamond','lemon',1)
passenger('Bookshop owner',-1.24,1.62,'mauve','skin2','brown','triangle','leaf',0)
passenger('Chef',1.25,1.62,'orange','skin1','cream','diamond','lemon',1)
passenger('Market rider 1',-1.24,-1.62,'orange','skin2','dark','circle','tomato',2)
passenger('Market rider 2',-1.24,-3.10,'orange','skin1','brown','circle','tomato',1)
passenger('Student',1.25,-1.62,'teal','skin1','dark','square','teal',0)
selected=passenger('Movable rider',0,-.84,'jade','skin2','brown','triangle','leaf',1,True)
ring=cyl('Selected tile',(0,-.84,1.43),.54,.065,'leaf');ring2=cyl('Selected tile core',(0,-.84,1.47),.43,.052,'floor')
for i in range(10):
    t=(i+1)/11
    x=t*1.23;y=-.84-2.27*t+math.sin(t*math.pi)*.35
    if x<.5 and y> -1.32:continue
    cyl('Preview path node',(x,y,1.44),.071,.035,'parsley',v=12,b=.005)
# The real scene carries a keyed move and undo. Render frame 1 as the still.
home=(0,-.84,1.47);dest=(1.24,-3.1,1.73)
for f,loc in [(1,home),(11,home),(18,(.43,-1.4,1.86)),(27,(.77,-2.4,1.93)),(34,dest),(54,dest),(65,(.77,-2.4,1.91)),(75,(.43,-1.4,1.88)),(83,home),(96,home)]:
    selected.location=loc;selected.keyframe_insert('location',frame=f)

import os, random
MODE=os.environ.get('TRAIN_MODE','rain')
Q=P; Q.mkdir(exist_ok=True,parents=True)
mats={'grass':'9AAA70','grassedge':'778952','gravel':'AF9E80','sunleaf':'A8A75A','treetrunk':'715344','kerb':'D8B88C','awning':'CF5A38','blueglass':'89B3BD','inkwater':'54878C','deepwater':'6A9A9F','sage':'79936E','mist':'BACAD1','pine':'456854','pine2':'587A67','snow':'F5F7F1','snowedge':'ABC5CD','snowpack':'CBD9DA','sky':'76A5B6','coral':'D36B4E','deepgold':'B6823F','leafhard':'687D4E'}
for name,h in mats.items(): PA[name]=material(name,h)
R=random.Random(827)
def TREE(x,y,h=1.3,st='sun'):
    cyl('Trunk', (x,y,.1+h/2),.12,h,'treetrunk',v=12)
    if st=='snow':
        for j in range(3):
            z=.65+h*.54+j*.38
            bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=.65-.12*j,radius2=.03,depth=.68,location=(x,y,z))
            o=obj(bpy.context.object,'Spruce bough',(x,y,z),'pine' if j%2==0 else 'pine2')
            bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=.53-.098*j,radius2=.02,depth=.54,location=(x,y,z+.145))
            obj(bpy.context.object,'Powder cap',(x,y,z+.145),'snow')
    else:
        for i,(dx,dy,dz,r) in enumerate([(0,.1,.25,.49),(-.21,-.08,.08,.42),(.24,-.11,.1,.38)]):
            sphere('Leaf clusters',(x+dx,y+dy,h+dz),r,'sunleaf' if st=='sun' else ('sage' if i%2 else 'leafhard'),(1,1,.9))
def bench(x,y,m='seatback'):
    cube('Bench seat',(x,y,.37),(.45,1.08,.11),m,.045)
    for k in [-.43,.43]:cube('Bench foot',(x,y+k,.21),(.28,.11,.31),'sole',.02)
    cube('Bench back',(x-.18,y,.62),(.11,1.08,.35),m,.035)
if MODE=='sun':
    titlecol='B6823F'
    cube('Warm station precinct',(0,.05,-.56),(7.7,12.0,.38),'kerb',.41)
    cube('Extended paved platform',(-2.95,.38,-.16),(1.36,9.9,.37),'tilecream',.2)
    for y in [-3.6,3.8]: TREE(3.13,y,1.02,'sun')
    for y in [-3,2.4]: bench(-2.93,y)
    # A tiny ticket kiosk on rear corner: coral awning and a three-panel glazing.
    cube('Ticket kiosk walls',(-2.92,4.23,.54),(1.28,1.69,1.23),'cream',.13)
    for y in [3.83,4.24,4.65]:cube('Kiosk glazing',(-2.265,y,.73),(.044,.30,.45),'blueglass',.04)
    cube('Kiosk awning',(-2.85,4.23,1.24),(1.66,1.95,.18),'awning',.09)
    for y in [3.49,3.88,4.27,4.66,5.04]: cube('Awning stripes',(-2.51,y,1.34),(.94,.15,.035),'cream',.015)
    if bpy.data.objects.get('Chef'): bpy.data.objects.get('Chef').hide_render=True
    if bpy.data.objects.get('Market rider 1'):
        for rider_name in ['Market rider 1','Chef','Movable rider']:
            r=bpy.data.objects.get(rider_name)
            if r:
                for c in r.children:c.hide_render=True
    for o in bpy.data.objects:
        if o.name.startswith(('Preview path','Selected tile','Move destination plus')): o.hide_render=True
    # Incoming riders waiting on the far edge of the visible platform.
    passenger('On platform 1',2.93,.67,'orange','skin1','brown','circle','tomato',1,True)
    passenger('On platform 2',2.91,-.44,'teal','skin3','dark','square','teal',2,True)
    for nm in ['On platform 1','On platform 2']:
        r=bpy.data.objects[nm];r.location.z=.5;r.scale=(.8,.8,.8)
elif MODE=='rain':
    cube('Grassy station precinct',(0,.04,-.55),(7.64,12,.37),'grassedge',.41)
    cube('Rain platform',(-2.98,.2,-.12),(1.42,10.4,.32),'sage',.17)
    for (x,y,h) in [(3.1,-3.6,1.16),(3.1,3.5,1.29),(-3.04,4.5,1.47)]: TREE(x,y,h,'rain')
    for x,y,rx in [(2.86,-2.62,.55),(3.13,2.68,.56),(-2.82,-3.8,.34),(-2.8,2.6,.33)]:
        sphere('Rain puddle',(x,y,.08),rx,'deepwater',(1,.66,.012))
        r=cyl('Raindrop ring',(x+.05,y,.094),rx*.42,.009,'inkwater',v=30,b=0);r.scale.y=.55
    bench(-2.91,-2.5,'sage')
    cube('Shelter posts base',(-2.91,2.45,.38),(.73,1.55,.11),'tilecream',.08)
    for y in [1.76,3.12]:
        cyl('Shelter post',(-3.22,y,.78),.037,.98,'navy')
    roof=cube('Rain shelter roof',(-3.11,2.44,1.31),(1.06,1.66,.15),'navy',.07);roof.rotation_euler[1]=.09
    cube('Bench under rain shelter',(-3.18,2.45,.47),(.39,1.18,.16),'sea' if 'sea' in PA else 'teal',.06)
elif MODE=='snow':
    cube('Snowy station precinct',(0,.04,-.55),(7.64,12,.38),'snowedge',.41)
    cube('Accumulated snow',(0,.04,-.35),(7.61,11.87,.14),'snow',.32)
    cube('Icy platform',(-3.02,.2,-.10),(1.23,10.15,.28),'snowpack',.13)
    for (x,y,h) in [(3.03,-3.6,1.35),(3.17,3.57,1.24),(-3.06,4.16,1.51)]: TREE(x,y,h,'snow')
    for x,y,rx in [(2.93,-2.65,.5),(3.07,2.7,.45),(-2.95,-3.57,.51),(-2.93,2.42,.37)]:
        sphere('Snow drift',(x,y,-.04),rx,'snow',(1,.66,.34))
        for _ in range(3):
            a=R.random()*6.28;r=R.random()*.4
            sphere('Accumulated powder',(x+math.sin(a)*r,y+math.cos(a)*r,.015),.15,'snow',(1,.78,.28))
    bench(-3.02,-2.22,'powder')
    for o in bpy.data.objects:
        if o.name.startswith('Seat cushion') and o.location.x>0 and o.location.y<-3:
            o.data.materials[0]=PA['seat']
        if o.name.startswith(('Seat back','Seat armrest')) and o.location.x>0 and o.location.y<-2.5:
            o.data.materials[0]=PA['seatback']
    for k in [-1,1]:
        cube('Snow on carriage rim',(1.98,k*2.85,1.61),(.18,1.80,.06),'snowpack',.025)
    # Clear aisle after a move; pins and remaining rider are visible.
    for o in bpy.data.objects:
        if o.name.startswith(('Preview path','Selected tile','Move destination plus')):o.hide_render=True
    for nm in ['Market rider 1','Market rider 2','Student','Gap-year backpacker','Bookshop owner','Movable rider']:
        r=bpy.data.objects.get(nm)
        if r:
            for c in r.children:c.hide_render=True
elif MODE=='icon':
    cube('Bold icon backdrop',(0,0,-.55),(32,34,.40),'tomato',.34)


# Lighting and camera.
scene=bpy.context.scene
scene.world.color=(.73,.73,.73)
scene.render.engine='CYCLES';scene.cycles.samples=32; scene.cycles.use_denoising=False
scene.render.film_transparent=True
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast'
scene.render.resolution_x=1000;scene.render.resolution_y=1180;scene.render.resolution_percentage=100
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,space,energy,sz,col):
    bpy.ops.object.light_add(type='AREA',location=space);l=bpy.context.object;l.name=name;l.data.energy=energy;l.data.shape='DISK';l.data.size=sz;l.data.color=col;aim(l,(0,0,1))
lamp('Large window',(0,-3,15),2500,8,(1,.88,.69))
lamp('Sky bounce',(0,9,13),1950,8,(.77,.91,1))
lamp('Interior bounce',(7,0,8),900,6,(1,.95,.81))
bpy.ops.object.camera_add(location=(6.1,-9.6,22.0))
cam=bpy.context.object;aim(cam,(0,0,1.1));cam.data.type='ORTHO';cam.data.ortho_scale=13.2; scene.camera=cam
if MODE=='icon':
 cam.data.ortho_scale=10.4; scene.render.resolution_y=1000
elif MODE=='sun':
 scene.view_settings.look='AgX - Medium High Contrast'
elif MODE in ['rain','snow']:
 for o in [x for x in scene.objects if x.type=='LIGHT']:
  if o.name=='Large window':o.data.color=(.84,.93,1); o.data.energy*=.86
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.frame_start=1;scene.frame_end=96;scene.render.fps=24
scene.frame_set(34 if MODE=='snow' else 1)
if MODE=='rain': bpy.ops.wm.save_as_mainfile(filepath=str(Q/'carriage.blend'),compress=True)
scene.render.filepath=str(Q/(MODE+'.png'));bpy.ops.render.render(write_still=True)

