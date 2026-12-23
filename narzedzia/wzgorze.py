# Renderuje wzgórze: python wzgorze.py 1100 20 1600000 0 (szerokość, próbki, źdźbła, śnieg 0/1), wynik w bieżącym katalogu
import os, sys, math, time, numpy as np, bpy
W,S,TRAWA,snieg=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; rng=np.random.default_rng(3)
def g(x,m,s): return np.exp(-((x-m)/s)**2)
# y rośnie w głąb. Grzbiety: bliski po lewej, wyższy z prawej za nim.
def H(x,y):
    a=2.0*np.exp(-(((x+.2)/3.9)**2+((y-5.5)/2.6)**2))
    b=3.7*np.exp(-(((x-9)/6.5)**2+((y-13)/4.5)**2))
    c=1.3*np.exp(-(((x+11)/5)**2+((y-14)/4)**2))
    d=.10*np.sin(x*.9+y*.5)+.06*np.sin(x*2.1-y*1.3)+.03*np.sin(x*4.7+y*3.1)
    return a+b+c+d+.02*y
nx,ny=420,260; xs=np.linspace(-14,14,nx); ys=np.linspace(-3,19,ny); X,Y=np.meshgrid(xs,ys); Z=H(X,Y)
v=np.stack([X,Y,Z],-1).reshape(-1,3); i=np.arange((ny-1)*nx).reshape(ny-1,nx)[:,:-1].ravel(); f=np.stack([i,i+1,i+nx+1,i+nx],-1)
def siatka(n,v,f):
    m=bpy.data.meshes.new(n); m.from_pydata(v.tolist(),[],f.tolist()) if len(v)<2e5 else None
    if len(v)>=2e5:
        k=f.shape[1]; m.vertices.add(len(v)); m.vertices.foreach_set('co',v.astype('f4').ravel()); m.loops.add(f.size); m.loops.foreach_set('vertex_index',f.astype('i4').ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',(np.arange(len(f))*k).astype('i4')); m.update(calc_edges=True)
    o=bpy.data.objects.new(n,m); sc.collection.objects.link(o); return o
def mat(n,kol,r=.9,tr=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; T=m.node_tree; T.nodes.clear(); o=T.nodes.new('ShaderNodeOutputMaterial'); d=T.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value=(*kol,1)
    if tr:
        t=T.nodes.new('ShaderNodeBsdfTranslucent'); t.inputs['Color'].default_value=(*[min(1,c*1.25) for c in kol],1); x=T.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value=tr; T.links.new(d.outputs[0],x.inputs[1]); T.links.new(t.outputs[0],x.inputs[2]); T.links.new(x.outputs[0],o.inputs[0])
    else: T.links.new(d.outputs[0],o.inputs[0])
    return m
gr=siatka('grunt',v,f); gr.data.polygons.foreach_set('use_smooth',[True]*len(gr.data.polygons))
gr.data.materials.append(mat('g',(.80,.86,.95) if snieg else (.055,.075,.018)))
def zdzbla(n,ile,kol,hs,seed):
    r=np.random.default_rng(seed); y=-3+22*r.random(ile)**1.5; x=(r.random(ile)*2-1)*(6+y*.45+3); z=H(x,y)
    pl=.5+.5*np.sin(x*1.1+2*np.sin(y*.9))*np.cos(y*1.3+x*.4)
    h=hs*(.55+.9*r.random(ile))*(.7+.6*pl)*(1+y*.03); w=.012*(1+y*.09); a=r.random(ile)*6.283; wx=np.cos(a)*w; wy=np.sin(a)*w
    lx=h*(.35+.5*(r.random(ile)-.3)); ly=h*.35*(r.random(ile)-.5)
    p=np.empty((ile,5,3)); 
    p[:,0]=np.stack([x-wx,y-wy,z-.01],-1); p[:,1]=np.stack([x+wx,y+wy,z-.01],-1); p[:,2]=np.stack([x+wx*.7+lx*.35,y+wy*.7+ly*.35,z+h*.6],-1); p[:,3]=np.stack([x-wx*.7+lx*.35,y-wy*.7+ly*.35,z+h*.6],-1); p[:,4]=np.stack([x+lx,y+ly,z+h*.95],-1)
    b=np.arange(ile)*5; t=np.concatenate([np.stack([b,b+1,b+2],-1),np.stack([b,b+2,b+3],-1),np.stack([b+3,b+2,b+4],-1)]); o=siatka(n,p.reshape(-1,3),t); o.data.materials.append(mat(n,kol,tr=.35))
if snieg: pass
else:
    zdzbla('t1',int(TRAWA*.45),(.105,.155,.028),.10,1); zdzbla('t2',int(TRAWA*.35),(.17,.20,.04),.115,2); zdzbla('t3',int(TRAWA*.2),(.27,.25,.075),.14,4)
su=bpy.data.lights.new('s','SUN'); su.energy=7.5; su.angle=.03; su.color=(1,.93,.78); so=bpy.data.objects.new('s',su); so.rotation_euler=(math.radians(76),0,math.radians(-100)); sc.collection.objects.link(so)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; T=w.node_tree; b=T.nodes.get('Background') or T.nodes.new('ShaderNodeBackground'); b.inputs[0].default_value=(.42,.58,.85,1); b.inputs[1].default_value=.42
c=bpy.data.cameras.new('k'); c.lens=34; co=bpy.data.objects.new('k',c); co.location=(0,-9,2.6); co.rotation_euler=(math.radians(88),0,0); c.shift_y=-.02; sc.collection.objects.link(co); sc.camera=co
r=sc.render; r.engine='CYCLES'; r.film_transparent=True; r.resolution_x=W; r.resolution_y=int(W*.5); r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'; r.filepath=os.path.abspath('snieg.png' if snieg else 'trawa.png')
C=sc.cycles; C.samples=S; C.max_bounces=4; C.use_denoising=True; sc.view_settings.view_transform='Standard'; sc.view_settings.exposure=-.3 if snieg else .15
t=time.time(); bpy.ops.render.render(write_still=True); print('CZAS',time.time()-t)
