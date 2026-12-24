S.view_settings.view_transform='Standard'; S.render.threads_mode='FIXED'; S.render.threads=2
world('studio.exr',.40)
S.cycles.sample_clamp_indirect=4
def paper(tex,tint='#fcfbf8'):
    p,b,nt=mat('p',Roughness=.62); T=img(nt,tex); mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=hexc(tint); nt.links.new(T.outputs[0],mx.inputs[6])
    geo=nt.nodes.new('ShaderNodeNewGeometry'); m2=nt.nodes.new('ShaderNodeMix'); m2.data_type='RGBA'; m2.inputs[7].default_value=hexc('#f4f3ee'); nt.links.new(geo.outputs['Backfacing'],m2.inputs[0]); nt.links.new(mx.outputs[2],m2.inputs[6]); nt.links.new(m2.outputs[2],b.inputs['Base Color'])
    return p
w,h=2.1,2.97
def clamp(x,a=0,b=1): return max(a,min(b,x))
def ease(x): x=clamp(x); return x*x*x*(x*(6*x-15)+10)
def seg(p,a,b): return ease((p-a)/(b-a))
def lerp(a,b,t): return a+(b-a)*t
class Sheet:
    """A sheet that can lie flat, curl at the lower right corner and bow while it is carried."""
    def __init__(s,tex,sw=w,sh=h,nx=44,ny=60): 
        s.w,s.h,s.nx,s.ny=sw,sh,nx,ny; s.o=grid('sheet',nx,ny,lambda u,v:((u-.5)*sw,(v-.5)*sh,0),paper(tex))
    def set(s,x=0,y=0,z=.01,r=0,curl=0,bow=0,tx=0,ty=0):
        co=[]
        for j in range(s.ny+1):
            v=j/s.ny
            for i in range(s.nx+1):
                u=i/s.nx; c=max(0,(u-.5)*.62+(.5-v)*.9-.18)*curl; px=(u-.5)*s.w-c*c*.55; py=(v-.5)*s.h+c*c*.75
                pz=c*c*1.55+bow*((2*u-1)**2*.55+(2*v-1)*.28*(2*u-1))+.006*math.sin(v*5+u*2)+.006
                co+= (px,py,pz)
        s.o.data.vertices.foreach_set('co',co); s.o.data.update(); s.o.location=(x,y,z); s.o.rotation_euler=(tx,ty,r)
src=open(D+'ref.py').read()
bk,_,_=mat('bk',Base_Color=hexc('#0c0c0c'),Roughness=.32,Coat_Weight=.5); st,_,_=mat('st',Base_Color=(.75,.75,.76,1),Metallic=1,Roughness=.16); ot,_,_=mat('ot',Base_Color=hexc('#ff7a1a'),Roughness=.6)
e=bpy.data.objects.new('CL',None); S.collection.objects.link(e)   # the binder clip hangs on this
i=src.index('def clip'); j=src.index('c=clip()'); exec(src[i:j]); i=src.index('def wire'); j=src.index('W=wire'); exec(src[i:j])
c=clip(); c.parent=e
wr=wire([(-.27,-.28,.055),(-.27,-.1,.1),(-.24,.1,.23),(-.1,.42,.27),(-.1,.55,.27),(-.05,.62,.27),(.05,.62,.27),(.1,.55,.27),(.1,.42,.27),(.24,.1,.23),(.27,-.1,.1),(.27,-.28,.055)],.016,st); wr.parent=e
def pen():
    g=bpy.data.objects.new('PN',None); S.collection.objects.link(g)
    bpy.ops.mesh.primitive_cylinder_add(radius=.062,depth=2.35,vertices=64); pn=bpy.context.object; pn.data.materials.append(bk)
    b=pn.modifiers.new('b','BEVEL'); b.width=.02; b.segments=4; pn.rotation_euler=(math.pi/2,0,0); pn.parent=g
    bpy.ops.mesh.primitive_cone_add(radius1=.058,radius2=.012,depth=.22,vertices=64); t=bpy.context.object; t.data.materials.append(st); t.parent=g; t.location=(0,-1.28,0); t.rotation_euler=(math.pi/2,0,0)
    for o in (pn,t):
        for q_ in o.data.polygons:q_.use_smooth=True
    return g
PN=pen()
def tab(sw=.44,sh=.15):
    o=grid('tab',12,3,lambda u,v:(u*sw,(v-.5)*sh,.004+.10*max(0,u-.45)**2),ot,.0015); return o
hero=Sheet('after.png'); oldS=Sheet('old.png'); newS=Sheet('hl.png'); slip=Sheet('slip.png',1.12,1.925,20,30)
hTab=tab(.4,.15); oTabs=[tab() for _ in range(2)]
# job cards: 12, front printed, back blank
cm=paper('cards.png'); cm2=cm
sc=1 if desk else .76
cw,ch=1.0*sc,.717*sc
cards=[]
for k in range(12):
    cx,cy=k%3,k//3
    o=grid('card',6,5,lambda u,v:((u-.5)*cw,(v-.5)*ch,.012*(2*u-1)**2),cm,0,uv=lambda u,v,cx=cx,cy=cy:((cx+u)/3,1-(cy+1-v)/4)); cards.append(o)
MATCH={0:0,2:1,5:2,9:3}; cTabs={k:tab(.26*sc,.10*sc) for k in MATCH}
fl,_,_=mat('fl',Base_Color=hexc('#e6e5e1'),Roughness=.8); grid('f',1,1,lambda u,v:((u-.5)*60,(v-.5)*60,0),fl)
# window light. The paper sits inside one pane, so no bar crosses the words
sn=bpy.data.lights.new('s','SUN'); sn.energy=2.95; sn.angle=math.radians(2.6); sn.color=(1,.955,.88); so=bpy.data.objects.new('s',sn); S.collection.objects.link(so); dr=mu.Vector((.86,-.42,-.72)).normalized(); so.rotation_euler=dr.to_track_quat('-Z','Y').to_euler()
bl,_,_=mat('bl',Base_Color=(.02,.02,.02,1))
def onray(px,py,k): return mu.Vector((px,py,0))-dr*k
def hide(o): o.visible_camera=False; o.visible_glossy=False; o.visible_diffuse=False
A=math.radians(-28); R=mu.Matrix.Rotation(A,2)
def card(ox,oy,sx,sy,k):
    v=R@mu.Vector((ox,oy)); o=grid('c',1,1,lambda u,v:((u-.5)*sx,(v-.5)*sy,0),bl); o.location=onray(v.x,v.y,k); o.rotation_euler=(0,0,A); hide(o)
pane=2.12
for x in (-pane-4.1,-pane,pane,pane+4.1): card(x,0,.15,40,7)
for y in (-2.3-4.4,-2.3,2.3,2.3+4.4): card(0,y,40,.15,7)
import random; random.seed(11)
LX,LY=(-1.5,2.75) if desk else (1.5,3.75)
for i in range(15 if desk else 9):
    lx=LX+(random.random()-.5)*2.3; ly=LY+(random.random()-.5)*1.1; a=random.random()*6
    o=grid('l',6,14,lambda u,v:((u-.5)*.30*math.sin(math.pi*v)**.8,(v-.5)*1.25,.1*math.sin(v*3)),bl); o.location=onray(lx,ly,3.5+random.random()*2); o.rotation_euler=(random.uniform(-.5,.5),random.uniform(-.5,.5),a); hide(o)
area(4,4,7,0,0,0,6,6,150,'#eef2ff')
camera((0,-3.6,8.6),(0,.12,0),50,0,0,None); CAM=S.camera
RZ=math.radians(13)
def local(x,y,r=RZ): v=mu.Matrix.Rotation(r,2)@mu.Vector((x,y)); return v.x,v.y
OFF=30
def put(o,x,y,z,r): o.location=(x,y,z); o.rotation_euler=(0,0,r)
def pose(p):
    # --- finished resume leaves, clip first
    a=seg(p,.42,.66); b=seg(p,.52,.95)
    cx,cy=local(.5,h/2+.06+a*2.6); put(e,cx,cy,.02+math.sin(math.pi*min(1,a*1.3))*.35,RZ) if p<3 else None
    hero.set(x=b*5.2,y=b*1.0,z=.016+math.sin(math.pi*b)*1.0,r=RZ-b*.55,curl=lerp(1,1.5,b),bow=.5*math.sin(math.pi*min(1,b*1.15)),ty=-.25*math.sin(math.pi*b)) if b<1 else hero.set(x=OFF)
    tx_,ty_=local(w/2-.12,.62); put(hTab,*( (tx_,ty_) if b<.01 else (OFF,0)),.034,RZ)
    pa=seg(p,.45,.9); PN.location=(lerp(1.62,3.6,pa)*(1 if desk else .93)+(OFF if pa>=1 else 0),lerp(-.5,-1.6,pa),.064); PN.rotation_euler=(0,0,math.radians(-11))
    # --- the old resume, its flags and the slip
    g=seg(p,1.52,1.95); r0=RZ-.05; settle=seg(p,.5,1.05); r1=lerp(r0,math.radians(6 if desk else 4),settle)
    ox=lerp(.03,-.42 if desk else -.06,settle); oy=lerp(-.05,.05,settle)
    gone=seg(p,1.6,2.0)
    if p<2.05: oldS.set(x=ox-gone*.0,y=oy,z=.002,r=r1,curl=0)
    else: oldS.set(x=OFF)
    for k,(lx,ly) in enumerate([(-w/2+.62,.92),(-w/2+.62,.17)]):
        s_=seg(p,.98+k*.12,1.16+k*.12)*(1-seg(p,1.5,1.62)); d_=-1 if k<2 else 1
        X=ox+0; v=mu.Matrix.Rotation(r1,2)@mu.Vector((lx-(.62-.10 if k<2 else 0)+d_*(1-s_)*1.2,ly))
        t_=oTabs[k]; t_.location=(X+v.x,oy+v.y,.03+(1-s_)*.5); t_.rotation_euler=(0,0,r1+(math.pi if k<2 else 0)); 
        if s_<=.001: t_.location.x=OFF
    s_=seg(p,.86,1.12)*(1-seg(p,1.5,1.74)); slip.set(x=lerp(3.6,1.02 if desk else .82,s_),y=lerp(-1.5,-.62,s_),z=.06+(1-s_)*.5,r=math.radians(lerp(-24,-5,s_)),curl=.55,bow=.25*(1-s_)) if s_>.001 else slip.set(x=OFF)
    # --- the rewritten resume comes in, later makes room for the jobs
    n=seg(p,1.55,1.98); aw=seg(p,2.48,2.8); bk_=seg(p,3.58,3.98)
    nx,ny,nr,nz=lerp(4.6,0,n),lerp(-1.2,0,n),lerp(-.5,math.radians(9),n),.022+math.sin(math.pi*n)*.9
    if 0<n and aw<1: newS.set(x=nx-aw*1.0,y=ny+aw*5.2,z=nz+math.sin(math.pi*aw)*.7,r=nr+aw*.3,curl=lerp(1.5,.9,n),bow=.45*math.sin(math.pi*n)+.35*math.sin(math.pi*aw))
    elif bk_>0: newS.set(x=lerp(4.6,0,bk_),y=lerp(.8,0,bk_),z=.006+math.sin(math.pi*bk_)*.8,r=lerp(-.4,RZ,bk_),curl=lerp(1.5,.9,bk_),bow=.45*math.sin(math.pi*bk_))
    else: newS.set(x=OFF)
    # --- job cards are dealt, the ones that do not fit turn over, one is kept
    for k,o in enumerate(cards):
        col,row=k%3,k//3; gx=(col-1)*cw*1.07; gy=(1.5-row)*ch*1.10
        jx=.018*math.sin(k*5.1); jr=.03*math.sin(k*7.7)
        d=seg(p,2.56+.024*k,2.76+.024*k); fx,fy=gx+jx,gy+.02*math.cos(k*3)
        X=lerp(4.4,fx,d); Y=lerp(-2.4,fy,d); Z=.012+math.sin(math.pi*d)*.7; ry=0; rz=lerp(-1.1,jr,d); rx=0
        if k in MATCH:
            up=seg(p,3.08+.08*MATCH[k],3.24+.08*MATCH[k]); Z+=.16*up; s2=1+.06*up
        else:
            f=seg(p,3.02+.03*(col+row),3.18+.03*(col+row)); ry=math.pi*f; Z+=math.sin(math.pi*f)*.5*cw; s2=1
        out_=seg(p,3.5+.012*k,3.74+.012*k)
        if k!=0: X-=0; Y+=out_*0; X+=out_*-1.2; Y+=out_*5.0; Z+=math.sin(math.pi*out_)*.5; rz+=out_*.5
        else:
            m=seg(p,3.62,4.0); q2=seg(p,4.02,4.3)
            tx2,ty2=local(-.31,h/2-.49); hx,hy=(-.1,.0)
            X=lerp(X,hx,m); Y=lerp(Y,hy,m); Z=lerp(Z,.9,m); rz=lerp(rz,.03,m); s2=lerp(s2,1.7/sc,m)
            X=lerp(X,tx2+.0,q2); Y=lerp(Y,ty2,q2); Z=lerp(Z,.036,q2); rz=lerp(rz,RZ,q2); s2=lerp(s2,1.3/sc,q2)
        if d<=0 or (k!=0 and out_>=1): X=OFF
        o.location=(X,Y,Z); o.rotation_euler=(rx,ry,rz); o.scale=(s2,)*3
        if k in cTabs:
            t_=cTabs[k]; u_=seg(p,3.2+.08*MATCH[k],3.34+.08*MATCH[k])
            if u_<=0 or X==OFF: t_.location=(OFF,0,0)
            else:
                v=mu.Matrix.Rotation(rz,2)@mu.Vector(((cw/2-.07*sc+(1-u_)*.8)*s2,-.08*sc*s2)); t_.location=(X+v.x,Y+v.y,Z+.012+(1-u_)*.3); t_.rotation_euler=(0,0,rz); t_.scale=(s2,)*3
    if p>=3:
        k_=seg(p,4.28,4.52); qx,qy=local(.44,h/2+.06+(1-k_)*2.4); put(e,qx if k_>0 else OFF,qy,.024+math.sin(math.pi*k_)*.3,RZ)
        z_=seg(p,4.4,4.72); 
        if z_>0: PN.location=(lerp(3.6,1.62*(1 if desk else .93),z_),lerp(-1.6,-.5,z_),.064)
    # --- camera: slow, always moving a little
    if desk:
        K=[(0,(0,-3.6,8.6),.12,-.27),(.5,(0,-3.7,8.75),.10,-.27),(1,(-.2,-2.7,9.0),.0,-.265),(1.5,(-.2,-2.5,8.8),.0,-.265),(2,(.1,-3.2,8.4),.08,-.27),(2.5,(.1,-3.4,8.1),.10,-.27),(3,(0,-4.6,8.6),-.02,-.262),(3.5,(0,-5.0,8.3),-.02,-.262),(4,(0,-4.2,8.6),.1,-.27),(5,(0,-3.6,8.6),.12,-.27)]; lens=50; Y=[0]*10
    else:
        K=[(0,(0,-3.8,13.2),.1,0),(.5,(0,-3.8,13.2),.1,0),(1,(.05,-3.4,15.5),0,0),(1.5,(.05,-3.2,15.3),0,0),(2,(0,-3.8,15.5),0,0),(2.5,(0,-4.0,15.1),0,0),(3,(0,-5.4,14.8),0,0),(3.5,(0,-5.8,14.5),0,0),(4,(0,-4.6,15.5),.1,0),(5,(0,-4.0,15.5),.1,0)]; lens=58; Y=[.155,.155]+[-.183]*8
    for i in range(len(K)-1):
        if p<=K[i+1][0]: break
    t=ease((p-K[i][0])/(K[i+1][0]-K[i][0])); L=mu.Vector(K[i][1]).lerp(mu.Vector(K[i+1][1]),t); T=mu.Vector((0,lerp(K[i][2],K[i+1][2],t),0))
    CAM.location=L; CAM.rotation_euler=(T-L).to_track_quat('-Z','Y').to_euler(); CAM.data.lens=lens; CAM.data.shift_x=lerp(K[i][3],K[i+1][3],t); CAM.data.shift_y=lerp(Y[i],Y[i+1],t)

S.cycles.samples=32
what=sys.argv[4]
pose(0)
for o in (hero.o,oldS.o,newS.o,slip.o,hTab,*oTabs,*cards,*cTabs.values()): o.location=(OFF,0,0)
PN.location=(OFF,0,0)
if what=='desk':
    e.location=(OFF,0,0); CAM.location=(0,-.01,13); CAM.rotation_euler=(0,0,0); CAM.data.shift_x=0; CAM.data.shift_y=0; CAM.data.lens=44
    S.render.resolution_x,S.render.resolution_y=1800,1240
else:
    S.render.film_transparent=True; S.render.image_settings.color_mode='RGBA'
    for o in list(S.collection.objects):
        if o.visible_camera==False and o.type=='MESH': bpy.data.objects.remove(o)
        elif o.name.startswith('f') and o.type=='MESH': o.is_shadow_catcher=True
    e.location=(0,0,.02); e.rotation_euler=(0,0,math.radians(4)); CAM.location=(.12,.12,9); CAM.rotation_euler=(0,0,0); CAM.data.shift_x=0; CAM.data.shift_y=0; CAM.data.type='ORTHO'; CAM.data.ortho_scale=1.35
    S.render.resolution_x,S.render.resolution_y=570,660
S.render.filepath=D+what+'.png'; bpy.ops.render.render(write_still=True)
