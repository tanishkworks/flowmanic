# one real sheet of paper on a pale surface, in window light
S.view_settings.view_transform='Standard'
world('studio.exr',.28)
p,b,nt=mat('p',Roughness=.62); T=img(nt,'after.png'); mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=hexc('#fbfaf7'); nt.links.new(T.outputs[0],mx.inputs[6]); nt.links.new(mx.outputs[2],b.inputs['Base Color'])
no=nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=420; bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.05; nt.links.new(no.outputs[0],bu.inputs['Height']); nt.links.new(bu.outputs[0],b.inputs['Normal'])
w,h=2.1,2.97
def fn(u,v):
    x,y=(u-.5)*w,(v-.5)*h
    c=max(0,(u-.5)*.62+(.5-v)*.9-.18); z=.035+c*c*1.55+.02*max(0,.12-u)*2.4+.01*math.sin(v*5+u*2)
    return (x-c*c*.55,y+c*c*.75,z)
e=bpy.data.objects.new('E',None); S.collection.objects.link(e)

o=grid('sheet',90,120,fn,p); o.parent=e
u=grid('under',60,80,lambda u,v:((u-.5)*w+.05,(v-.5)*h-.05,.004),wt); u.parent=e; u.rotation_euler[2]=.05
bk,_,_=mat('bk',Base_Color=hexc('#0c0c0c'),Roughness=.32,Coat_Weight=.5)
st,_,_=mat('st',Base_Color=(.75,.75,.76,1),Metallic=1,Roughness=.16)
# binder clip on the top edge
def clip():
    prof=[(.0,.0),(.34,.0),(.40,.10),(.40,.13),(.33,.03),(0,.03)]
    me=bpy.data.meshes.new('cl'); L=.62; vs=[];
    P=[(-.02,.20),(.0,.21),(.30,.045),(.32,.045),(.32,-.0),(.30,-.0),(.0,-.0),(-.02,.0)]
    vs=[(-L/2,-y,z) for y,z in P]+[(L/2,-y,z) for y,z in P]; n=len(P)
    fs=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    me.from_pydata(vs,[],fs); o=obj('cl',me,bk); b_=o.modifiers.new('b','BEVEL'); b_.width=.012; b_.segments=3; return o
c=clip(); c.location=(.5,h/2+.06,.0); c.parent=e
def wire(pts,r,m):
    cu=bpy.data.curves.new('w','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=6; sp=cu.splines.new('NURBS'); sp.points.add(len(pts)-1); sp.use_endpoint_u=True; sp.order_u=3
    for q_,pt in zip(sp.points,pts): q_.co=(*pt,1)
    o=bpy.data.objects.new('w',cu); S.collection.objects.link(o); cu.materials.append(m); return o
W=wire([(-.27,-.28,.055),(-.27,-.1,.1),(-.24,.1,.23),(-.1,.42,.27),(-.1,.55,.27),(-.05,.62,.27),(.05,.62,.27),(.1,.55,.27),(.1,.42,.27),(.24,.1,.23),(.27,-.1,.1),(.27,-.28,.055)],.016,st); W.location=(.5,h/2+.06,0); W.parent=e
# orange sticky tab and a black pen
ot,_,_=mat('ot',Base_Color=hexc('#ff7a1a'),Roughness=.6)
tb=grid('tab',12,4,lambda u,v:(w/2-.16+u*.52,.62+v*.2,.03+.10*max(0,u-.35)**2),ot,.002); tb.parent=e
bpy.ops.mesh.primitive_cylinder_add(radius=.062,depth=2.35,vertices=64); pn=bpy.context.object; pn.data.materials.append(bk)
for q_ in pn.data.polygons:q_.use_smooth=True
bv=pn.modifiers.new('b','BEVEL'); bv.width=.02; bv.segments=4; pn.rotation_euler=(math.pi/2,0,math.radians(-24)); pn.location=(1.72,-.55,.064); pn.parent=e
bpy.ops.mesh.primitive_cone_add(radius1=.058,radius2=.012,depth=.22,vertices=64); tip=bpy.context.object; tip.data.materials.append(st); tip.parent=e
for q_ in tip.data.polygons:q_.use_smooth=True
d=mu.Vector((math.sin(math.radians(-24))*-1,math.cos(math.radians(-24)),0)); d=mu.Matrix.Rotation(math.radians(-24),3,'Z')@mu.Vector((0,-1,0)); tip.location=mu.Vector((1.72,-.55,.064))+d*1.28; tip.rotation_euler=d.to_track_quat('Z','Y').to_euler()
e.rotation_euler[2]=math.radians(13)
fl,_,_=mat('fl',Base_Color=hexc('#e4e3df'),Roughness=.8); grid('f',1,1,lambda u,v:((u-.5)*60,(v-.5)*60,0),fl)
# window light: a sun through frame bars and a plant
sn=bpy.data.lights.new('s','SUN'); sn.energy=3.3; sn.angle=math.radians(1.3); sn.color=(1,.955,.88); so=bpy.data.objects.new('s',sn); S.collection.objects.link(so); dr=mu.Vector((.86,-.42,-.72)).normalized(); so.rotation_euler=dr.to_track_quat('-Z','Y').to_euler()
bl,_,_=mat('bl',Base_Color=(.02,.02,.02,1))
def onray(px,py,k): return mu.Vector((px,py,0))-dr*k
def card(px,py,sx,sy,k,rot): 
    o=grid('c',1,1,lambda u,v:((u-.5)*sx,(v-.5)*sy,0),bl); o.location=onray(px,py,k); o.rotation_euler=(0,0,rot); o.visible_camera=False; o.visible_glossy=False; o.visible_diffuse=False
for x in (-5.2,-2.55,.1,2.75,5.4): card(x,0,.17,30,7,math.radians(-28))
for y in (-3.4,.9,5.2): card(0,y,30,.17,7,math.radians(-28))
import random; random.seed(4)
for i in range(26):
    lx=-3.6+random.random()*2.6; ly=1.2+random.random()*3; a=random.random()*6
    o=grid('l',6,14,lambda u,v,a=a:((u-.5)*.34*math.sin(math.pi*v)**.8,(v-.5)*1.5,.1*math.sin(v*3)),bl); o.location=onray(lx,ly,3+random.random()*1.6); o.rotation_euler=(random.uniform(-.5,.5),random.uniform(-.5,.5),a); o.visible_camera=False; o.visible_glossy=False; o.visible_diffuse=False
area(4,4,7,0,0,0,6,6,120,'#eef2ff')
if desk: camera((0,-3.6,8.6),(0,.12,0),50,-.27,0,None)
else: camera((0,-3.8,13.2),(0,.1,0),58,0,.155,None)
