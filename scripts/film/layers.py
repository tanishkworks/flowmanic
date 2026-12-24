import bpy,os,sys,math,mathutils as mu
which='film'; shape=sys.argv[1]; q=float(sys.argv[2]); smp=int(sys.argv[3]); out='/tmp/x'
D=os.path.dirname(os.path.abspath(__file__))+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=smp; S.cycles.use_denoising=True
S.cycles.max_bounces=5; S.cycles.diffuse_bounces=3; S.render.use_persistent_data=True; S.cycles.seed=1
S.view_settings.view_transform='AgX' if which=='glass' else 'Standard'
if which=='glass': S.view_settings.look='AgX - Medium High Contrast'
def hexc(h): 
    h=h.lstrip('#'); f=lambda v:(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4); return tuple(f(int(h[i:i+2],16)/255) for i in (0,2,4))+(1,)
def mat(n,**k):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    for a,v in k.items(): b.inputs[a.replace('_',' ')].default_value=v
    return m,b,m.node_tree
def img(nt,f,non=False):
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(D+f); t.interpolation='Cubic'
    if non: t.image.colorspace_settings.name='Non-Color'
    return t
def obj(name,me,m=None):
    o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    if m: me.materials.append(m)
    return o
def grid(name,nx,ny,fn,m,thick=0,uv=lambda u,v:(u,v)):
    vs=[fn(i/nx,j/ny) for j in range(ny+1) for i in range(nx+1)]; fs=[(j*(nx+1)+i,j*(nx+1)+i+1,(j+1)*(nx+1)+i+1,(j+1)*(nx+1)+i) for j in range(ny) for i in range(nx)]
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); l=me.uv_layers.new(); 
    for p in me.polygons:
        p.use_smooth=True
        for li in p.loop_indices:
            k=me.loops[li].vertex_index; l.data[li].uv=uv((k%(nx+1))/nx,(k//(nx+1))/ny)
    o=obj(name,me,m)
    if thick: s=o.modifiers.new('s','SOLIDIFY'); s.thickness=thick; s.offset=-1
    return o
def box(name,sx,sy,sz,m,bev=.02,seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg
    for p in o.data.polygons:p.use_smooth=True
    return o
def area(x,y,z,tx,ty,tz,sx,sy,e,c='#ffffff',spread=None):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=sx; l.size_y=sy; l.energy=e; l.color=hexc(c)[:3]
    if spread: l.spread=math.radians(spread)
    o=bpy.data.objects.new('a',l); S.collection.objects.link(o); o.location=(x,y,z); o.rotation_euler=(mu.Vector((tx,ty,tz))-o.location).to_track_quat('-Z','Y').to_euler(); return o
def camera(loc,tgt,lens,sx=0,sy=0,f=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_fit='VERTICAL'; c.sensor_height=24; c.shift_x=sx; c.shift_y=sy; o=bpy.data.objects.new('c',c); S.collection.objects.link(o); S.camera=o; o.location=loc; o.rotation_euler=(mu.Vector(tgt)-o.location).to_track_quat('-Z','Y').to_euler()
    if f: c.dof.use_dof=True; c.dof.focus_distance=(mu.Vector(tgt)-o.location).length; c.dof.aperture_fstop=f
def world(hdr=None,st=1,col='#000000',rot=0):
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; n=w.node_tree; b=n.nodes['Background']; b.inputs[1].default_value=st; b.inputs[0].default_value=hexc(col)
    if hdr:
        t=n.nodes.new('ShaderNodeTexEnvironment'); t.image=bpy.data.images.load(bpy.utils.resource_path('LOCAL')+'/datafiles/studiolights/world/'+hdr); mp=n.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2]=rot; tc=n.nodes.new('ShaderNodeTexCoord'); n.links.new(tc.outputs['Generated'],mp.inputs[0]); n.links.new(mp.outputs[0],t.inputs[0]); n.links.new(t.outputs[0],b.inputs[0])
desk=shape=='desk'
W,H=(1600,1000) if desk else (720,1558)
S.render.resolution_x=int(W*q); S.render.resolution_y=int(H*q)
exec(open(D+'desk.py').read())

# ---- each thing on the desk on its own, seen from straight above, and its shadow on its own
import time,os
names=sys.argv[5].split(',') if len(sys.argv)>5 else []
S.render.image_settings.file_format='PNG'; S.render.image_settings.color_mode='RGBA'
floor=bpy.data.objects['f']; pose(0)
MOV=[hero.o,oldS.o,newS.o,slip.o,hTab,PN,e]+oTabs+cards+list(cTabs.values())
def far():
    for o in MOV: o.location=(OFF,OFF,0); o.rotation_euler=(0,0,0); o.scale=(1,1,1)
def kids(o): return [o]+[x for x in bpy.data.objects if x.parent==o]
cam=bpy.data.cameras.new('o'); cam.type='ORTHO'; co=bpy.data.objects.new('o',cam); S.collection.objects.link(co); S.camera=co
def shot(name,box,ppu,objs=None,mode='obj'):
    x0,y0,x1,y1=box; bw,bh=x1-x0,y1-y0; f=D+'ly/'+name+'.png'
    if names and name not in names: return
    S.render.resolution_x=round(bw*ppu); S.render.resolution_y=round(bh*ppu); cam.ortho_scale=max(bw,bh); co.location=((x0+x1)/2,(y0+y1)/2,20); co.rotation_euler=(0,0,0); cam.clip_end=100
    for o in bpy.data.objects:
        if o.name.split('.')[0] in ('c','l'): o.hide_render= mode!='floor'
    S.render.film_transparent= mode!='floor'
    floor.visible_camera=mode!='obj'; floor.is_shadow_catcher= mode=='shadow'
    for o in objs or []:
        for k in kids(o): k.visible_camera= mode=='obj'
    t=time.time(); S.render.filepath=f; bpy.ops.render.render(write_still=True); print('LY',name,S.render.resolution_x,S.render.resolution_y,round(time.time()-t,1),flush=True)
def both(name,box,objs,ppu=380,m=.7,sp=200):
    shot(name,box,ppu,objs); x0,y0,x1,y1=box; shot(name+'-s',(x0-.3,y0-m,x1+m,y1+.3),sp,objs,'shadow')
far()
def sun(deg):  # the light, as seen by a sheet that will lie turned by this many degrees
    d=mu.Matrix.Rotation(math.radians(-deg),3,'Z')@dr; so.rotation_euler=d.to_track_quat('-Z','Y').to_euler()

if shape=='desk': shot('floor',(-8,-5,8,7),100,mode='floor')
else: shot('floor-p',(-4,-7,4,8),100,mode='floor')
if shape=='desk':
    T=.25  # room around the edge
    P=lambda sw,sh,a=T:(-sw/2-a,-sh/2-a,sw/2+a,sh/2+a)
    SPOT=(0,0)
    sun(13); hero.set(x=0,y=0,z=.016,curl=1); put(hTab,w/2-.12,.62,.034,0); both('hero',P(w,h),[hero.o,hTab]); far()
    sun(6); oldS.set(z=.002); both('old',P(w,h),[oldS.o]); far()
    sun(9); newS.set(z=.006,curl=.9); both('new',P(w,h),[newS.o]); far()
    sun(-5); slip.set(z=.06,curl=.55); both('slip',P(1.12,1.925),[slip.o]); far()
    sun(13); e.location=(0,0,.024); both('clip',(-.6,-.55,.6,1.0),[e]); far()
    sun(-11); PN.location=(0,0,.064); both('pen',(-.25,-1.5,.25,1.3),[PN]); far()
    sun(0); oTabs[0].location=(0,0,.03); both('tab',(-.1,-.15,.55,.15),[oTabs[0]],380,.25); far()
    cards[0].location=(0,0,.012); both('card',P(1,.717,.08),[cards[0]],640,.3); far()
    for k in range(12): cards[k].location=((k%3-1)*1.2,(1.5-k//3)*.9,.012)
    shot('cards',(-1.8,-1.8,1.8,1.8),380,cards); far()
    cards[0].location=(0,0,.012); cards[0].rotation_euler=(0,math.pi,0); shot('back',P(1,.717,.08),380,[cards[0]])
