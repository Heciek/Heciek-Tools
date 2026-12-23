# Renderuje chmurę do widgetu pogody. Potrzebny pakiet bpy (Blender) i jego moduł openvdb w PYTHONPATH.
# python chmura.py a 5 760 40 340   (kształt a/b/c, ziarno, szerokość, próbki, siatka), wynik w bieżącym katalogu
import os, sys, math, numpy as np, time
import bpy
try:
    import openvdb as vdb
except ImportError:
    import pyopenvdb as vdb
nazwa, seed, W, S, N = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
rng=np.random.default_rng(seed)
# kształt: kule główne, na nich mniejsze (kalafior)
K={'a':[(-1.45,0,.2,.27),(-1.1,.1,.38,.36),(-.72,0,.6,.42),(-.55,.05,1.02,.36),(-.12,.1,1.32,.42),(.22,.05,1.62,.4),(.52,-.05,1.3,.36),(.05,-.1,.85,.55),(.62,0,.78,.46),(1.02,.05,.52,.34),(1.12,0,.95,.2),(1.42,0,.24,.25),(.35,0,.42,.5),(-.4,-.1,.36,.46)],
   'b':[(-1.5,0,.2,.28),(-1.05,0,.32,.38),(-.5,.05,.5,.5),(.05,0,.55,.48),(.5,0,.42,.42),(1.0,.05,.3,.36),(1.5,0,.18,.24),(-.2,-.1,.25,.4)],
   'c':[(-1.1,0,.2,.26),(-.6,0,.42,.4),(-.1,.05,.75,.5),(.35,0,.5,.44),(.85,0,.28,.32),(.1,-.1,.3,.4)]}[nazwa]
def dzieci(L,k,f):
    o=[]
    for x,y,z,r in L:
        for _ in range(k):
            v=rng.normal(size=3); v/=np.linalg.norm(v)
            if v[2]<-.25: v[2]=-v[2]*.5
            q=r*f*rng.uniform(.6,1.15); o.append((x+v[0]*r*.86,y+v[1]*r*.86,z+v[2]*r*.86,q))
    return o
L1=dzieci(K,11,.4); L2=dzieci(L1,8,.44); L3=dzieci(L2,4,.5)
A=K+L1+L2+L3
h=3.9/N; ox,oy,oz=-1.95,-1.0,-.35; nx,ny,nz=N,int(2.0/h),int(2.75/h)
X,Y,Z=np.meshgrid(ox+np.arange(nx)*h,oy+np.arange(ny)*h,oz+np.arange(nz)*h,indexing='ij')
X=X.astype('f4');Y=Y.astype('f4');Z=Z.astype('f4')
def szum(fr,sd):
    # szum wartości, trójliniowo z siatki losowej
    g=np.random.default_rng(sd).random((66,66,66)).astype('f4'); g[65]=g[0]; g[:,65]=g[:,0]; g[:,:,65]=g[:,:,0]
    def w(a):
        i=np.floor(a).astype('i4'); t=(a-i).astype('f4'); return i%65,t*t*(3-2*t)
    ix,tx=w((np.arange(nx)*h+5)*fr); iy,ty=w((np.arange(ny)*h+5)*fr); iz,tz=w((np.arange(nz)*h+5)*fr)
    def os(a,i,t,ax): 
        t=t.reshape([-1 if q==ax else 1 for q in range(3)]); return np.take(a,i,ax)*(1-t)+np.take(a,i+1,ax)*t
    return os(os(os(g,ix,tx,0),iy,ty,1),iz,tz,2)*2-1
sdf=np.full(X.shape,9.,'f4')
for x,y,z,r in A:
    a=[max(0,int((c-r-.2-o)/h)) for c,o in((x,ox),(y,oy),(z,oz))]; b=[int((c+r+.2-o)/h)+1 for c,o in((x,ox),(y,oy),(z,oz))]
    s=tuple(slice(p,q) for p,q in zip(a,b))
    d=np.sqrt((X[s]-x)**2+(Y[s]-y)**2+(Z[s]-z)**2)-r
    np.minimum(sdf[s],d,out=sdf[s])
n=sum(szum(f,seed+i)*a for i,(f,a) in enumerate([(1.3,.12),(2.6,.1),(4.6,.05),(9.3,.034),(19,.026),(37,.02),(60,.012)]))
sdf+=n
# płaska, postrzępiona podstawa
bz=np.clip((Z-.02+.12*szum(2.1,99))/.45,0,1)
D=np.clip(-sdf/.075,0,1)**1.4*(.12+.88*bz**1.3)*(bz>0)
strz=np.clip(-(sdf-.05)/.12,0,1)*.012*(bz>0)   # delikatna mgiełka
D=np.maximum(D,strz).astype('f4')
g=vdb.FloatGrid(); g.copyFromArray(D,tolerance=1e-4); g.name='density'; g.transform=vdb.createLinearTransform(h); g.transform.postTranslate((ox,oy,oz)) if hasattr(g.transform,'postTranslate') else g.transform.translate((ox,oy,oz))
vdb.write(os.path.abspath(f'{nazwa}.vdb'),grids=[g])
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
bpy.ops.object.volume_import(filepath=os.path.abspath(f'{nazwa}.vdb')); o=bpy.context.object
m=bpy.data.materials.new('c'); m.use_nodes=True; T=m.node_tree; T.nodes.clear()
out=T.nodes.new('ShaderNodeOutputMaterial'); v=T.nodes.new('ShaderNodeVolumePrincipled'); T.links.new(v.outputs[0],out.inputs['Volume'])
v.inputs['Density'].default_value=46; v.inputs['Anisotropy'].default_value=.35; v.inputs['Color'].default_value=(.985,.985,.99,1)
o.data.materials.append(m)
su=bpy.data.lights.new('s','SUN'); su.energy=6.2; su.angle=.02; su.color=(1,.95,.87); so=bpy.data.objects.new('s',su); so.rotation_euler=(math.radians(56),0,math.radians(-66)); sc.collection.objects.link(so)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background'] if 'Background' in w.node_tree.nodes else w.node_tree.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value=(.32,.5,.85,1); b.inputs[1].default_value=.62
c=bpy.data.cameras.new('k'); c.type='ORTHO'; c.ortho_scale=3.9; co=bpy.data.objects.new('k',c); co.location=(0,-10,.95-.4); co.rotation_euler=(math.radians(92.3),0,0); co.location=(0,-10,.62); sc.collection.objects.link(co); sc.camera=co
r=sc.render; r.engine='CYCLES'; r.film_transparent=True; r.resolution_x=W; r.resolution_y=int(W*.68); r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'; r.filepath=os.path.abspath(f'{nazwa}.png')
C=sc.cycles; C.samples=S; C.volume_bounces=10; C.max_bounces=12; C.use_denoising=True
sc.view_settings.view_transform='AgX' if 0 else 'Standard'; sc.view_settings.exposure=-.5
t=time.time(); bpy.ops.render.render(write_still=True); print('CZAS',time.time()-t)
