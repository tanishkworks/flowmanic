import bpy,os,sys,math,mathutils as mu
which='film'; shape=sys.argv[1]; q=float(sys.argv[2]); smp=int(sys.argv[3]); out=os.path.dirname(os.path.abspath(__file__))+'/out'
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
exec(open(D+'extra.py').read())
