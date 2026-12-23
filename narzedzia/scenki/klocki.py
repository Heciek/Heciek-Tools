"""Klocki, z których powstają scenki języków. Każda scenka to kilka warstw renderowanych osobno na przezroczystym tle."""
import bpy, bmesh, math, random
from contextlib import contextmanager
from mathutils import Matrix, Vector, noise

SZER, WYS = 1400, 620
TR = [Matrix.Identity(4)]
KOL = None
MAT = {}


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MAT.clear()
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.samples, c.use_denoising, c.max_bounces, c.diffuse_bounces = 40, True, 5, 3
    c.use_adaptive_sampling = True
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = SZER, WYS
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.compression = 10
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .74, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .62
    for n, moc, kat, rot, k in [('slonce', 3.1, 8, (50, 8, -38), (1, .9, .76)), ('bok', .7, 40, (62, 0, 60), (.75, .82, 1))]:
        l = bpy.data.lights.new(n, 'SUN')
        l.energy, l.angle, l.color = moc, math.radians(kat), k
        o = bpy.data.objects.new(n, l)
        o.rotation_euler = [math.radians(x) for x in rot]
        s.collection.objects.link(o)
    cam = bpy.data.cameras.new('k')
    # 24 jednostki szerokości na głębokości zero, dół kadru tuż pod ziemią.
    cam.lens, cam.sensor_width = 90, 36
    o = bpy.data.objects.new('k', cam)
    o.location = (0, -60, 9.2)
    cel = Vector((0, 0, 4.55))
    o.rotation_euler = (cel - o.location).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(o)
    s.camera = o


def warstwa(n):
    global KOL
    KOL = bpy.data.collections.new(n)
    bpy.context.scene.collection.children.link(KOL)
    TR[:] = [Matrix.Identity(4)]


def mat(k, r=.55, m=0, e=0, a=1):
    kl = (k, r, m, e, a)
    if kl in MAT:
        return MAT[kl]
    x = bpy.data.materials.new(str(kl))
    x.use_nodes = True
    b = x.node_tree.nodes['Principled BSDF']
    c = [int(k[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c] + [1]
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = r
    b.inputs['Metallic'].default_value = m
    if e:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = e
    MAT[kl] = x
    return x


@contextmanager
def at(x=0, y=0, z=0, rot=0, s=1):
    TR.append(TR[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Scale(s, 4))
    yield
    TR.pop()


def _daj(bm, m, bev=0, gladko=False, lok=None):
    me = bpy.data.meshes.new('m')
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('o', me)
    me.materials.append(mat(m) if isinstance(m, str) else m)
    o.matrix_world = TR[-1] @ (lok or Matrix.Identity(4))
    KOL.objects.link(o)
    if gladko:
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(40))
    if bev:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method = bev, 2, 'ANGLE'
    return o


def box(x, y, z, w, d, h, m, bev=.03, rot=0, ry=0):
    """Prostopadłościan: x, y to środek, z to spód."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((w, d, h, 1)), verts=bm.verts)
    return _daj(bm, m, min(bev, w / 4, d / 4, h / 4), lok=Matrix.Translation((x, y, z + h / 2)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y'))


def cyl(x, y, z, r, h, m, r2=None, n=28, rot=0, bev=0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
    return _daj(bm, m, bev, n > 10, Matrix.Translation((x, y, z + h / 2)) @ Matrix.Rotation(math.radians(rot), 4, 'Z'))


def ostro(x, y, z, w, h, m, n=4, d=None):
    """Ostrosłup o boku w."""
    r = w / 2 / math.cos(math.pi / n)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=0.001, depth=h)
    return _daj(bm, m, 0, False, Matrix.Translation((x, y, z + h / 2)) @ Matrix.Diagonal((1, (d or w) / w, 1, 1)) @ Matrix.Rotation(math.pi / n, 4, 'Z'))


def kula(x, y, z, r, m, sz=1, sx=1, szum=0, sub=4, ziarno=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    if szum:
        for v in bm.verts:
            q = v.co / r + Vector((ziarno * 7.3, ziarno, 3))
            v.co *= 1 + szum * (noise.noise(q * 1.7) + .55 * noise.noise(q * 5) + .3 * noise.noise(q * 10))
    return _daj(bm, m, 0, True, Matrix.Translation((x, y, z)) @ Matrix.Diagonal((sx, 1, sz, 1)))


def rura(a, b, r, m, n=8, r2=None):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length)
    return _daj(bm, m, 0, n > 5, Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())


def profil(p, y, gr, m, bev=.02, otw=()):
    """Kształt z punktów (x, z) o grubości gr. otw to dziury, czyli kolejne listy punktów."""
    c = bpy.data.curves.new('c', 'CURVE')
    c.dimensions, c.fill_mode, c.extrude = '2D', 'BOTH', gr / 2
    for l in [p, *otw]:
        s = c.splines.new('POLY')
        s.points.add(len(l) - 1)
        for q, (x, z) in zip(s.points, l):
            q.co = (x, z, 0, 1)
        s.use_cyclic_u = True
    o = bpy.data.objects.new('o', c)
    c.materials.append(mat(m) if isinstance(m, str) else m)
    c.bevel_depth, c.bevel_resolution, c.offset = bev, 1, -bev
    o.matrix_world = TR[-1] @ Matrix.Translation((0, y, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    KOL.objects.link(o)
    return o


def obrot(pr, m, x=0, y=0, z=0, n=36, gladko=True):
    """Bryła obrotowa z profilu (promień, wysokość)."""
    bm = bmesh.new()
    kr = [[bm.verts.new((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), h)) for i in range(n)] for r, h in pr]
    for a, b in zip(kr, kr[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(kr[-1])
    bm.faces.new(kr[0][::-1])
    return _daj(bm, m, 0, gladko, Matrix.Translation((x, y, z)))


def luk(x, z, w, h, n=12):
    """Punkty otworu z łukiem u góry: szerokość w, wysokość całości h."""
    r = w / 2
    return [(x - r, z), (x + r, z)] + [(x + r * math.cos(math.pi * i / n), z + h - r + r * math.sin(math.pi * i / n)) for i in range(n + 1)]


def ostroluk(x, z, w, h, n=6):
    r = w / 2
    p = [(x - r, z), (x + r, z)]
    k = h * .4
    p += [(x + r - r * (i / n) ** 1.7, z + h - k + k * (i / n) ** .8) for i in range(n + 1)]
    return p + [(2 * x - a, b) for a, b in p[2:-1][::-1]]


def okna(x, y, z, w, h, nx, nz, m, ow=.5, oh=.6, gr=.05):
    """Siatka okien na przedniej ścianie (y to ściana)."""
    dx, dz = w / nx, h / nz
    bm = bmesh.new()
    for i in range(nx):
        for j in range(nz):
            v = bmesh.ops.create_cube(bm, size=1)['verts']
            bmesh.ops.transform(bm, matrix=Matrix.Translation((x - w / 2 + dx * (i + .5), y, z + dz * (j + .5))) @ Matrix.Diagonal((dx * ow, gr, dz * oh, 1)), verts=v)
    return _daj(bm, m)


def okna4(x, y, z, w, d, h, nx, ny, nz, m, **k):
    """Okna z przodu i z obu boków."""
    okna(x, y - d / 2, z, w, h, nx, nz, m, **k)
    for r in (90, -90):
        with at(x, y, 0, r):
            okna(0, -w / 2, z, d, h, ny, nz, m, **k)


def teren(x0, x1, y0, y1, f, kolor, nx=160, ny=50):
    """Góry: f(x, y) daje wysokość, kolor(z, spad, x, y) numer materiału z listy."""
    mats, k = kolor
    bm = bmesh.new()
    V = [[bm.verts.new((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, f(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny))) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            for t in ((V[j][i], V[j][i + 1], V[j + 1][i + 1]), (V[j][i], V[j + 1][i + 1], V[j + 1][i])):
                bm.faces.new(t)
    bm.normal_update()
    for q in bm.faces:
        c = q.calc_center_median()
        q.material_index = k(c.z, q.normal.z, c.x, c.y)
    o = _daj(bm, mats[0], 0)
    for m in mats[1:]:
        o.data.materials.append(mat(m) if isinstance(m, str) else m)
    return o


def drzewo(x, y, s=1, kol=('#5f9e4a', '#74b356', '#4c8a40'), pien='#7a5a3e', z=0, ziarno=0):
    r = random.Random(ziarno + x * 13)
    with at(x, y, z, 0, s):
        cyl(0, 0, 0, .09, .9, pien, .06, 10)
        rura((0, 0, .7), (.28, 0, 1.15), .04, pien)
        rura((0, 0, .6), (-.26, .05, 1.1), .04, pien)
        for i in range(13):
            a = i * 2.4
            p = .55 * math.sqrt(i / 12)
            kula(p * math.cos(a), p * math.sin(a) * .8, 1.35 + r.uniform(-.16, .38) - p * .3, r.uniform(.3, .44), mat(kol[i % 3], .85), szum=.34, ziarno=i + ziarno)


def swierk(x, y, s=1, z=0, kol='#2f6b4f', snieg=False):
    with at(x, y, z, x * 40, s):
        cyl(0, 0, 0, .07, .3, '#6b4c35', n=8)
        for i in range(4):
            cyl(0, 0, .22 + i * .38, .52 - i * .115, .62, mat(kol, .85), .02, 9, i * 20)
            if snieg:
                cyl(0, 0, .5 + i * .38, .28 - i * .06, .36, mat('#f4f7fb', .8), .02, 9, i * 20)


def krzak(x, y, s=1, k='#5f9e4a', z=0):
    for i, (a, r) in enumerate([(-.3, .24), (0, .33), (.3, .25)]):
        kula(x + a * s, y, z + r * .55 * s, r * s, mat(k, .85), szum=.25, ziarno=i + x)


def latarnia(x, y, s=1):
    with at(x, y, 0, 0, s):
        cyl(0, 0, 0, .09, .14, '#2b3038', .06, 12)
        cyl(0, 0, .1, .03, 1.35, '#2b3038', n=10)
        cyl(0, 0, 1.45, .07, .2, mat('#ffe3a0', .4, 0, 1.6), .1, 8)
        cyl(0, 0, 1.65, .13, .1, '#2b3038', .02, 8)


def kolo(x, y, r, gr=.14, op='#23262b', fel='#c9ced6'):
    with at(x, y, r):
        rura((0, gr / 2, 0), (0, -gr / 2, 0), r, op, 24)
        rura((0, 0, 0), (0, -gr / 2 - .012, 0), r * .56, mat(fel, .3, .4), 20)


def droga(kol='#4a4f58', kraw='#c9ccd2', pasy=True, y=-1.6, sz=1.5, dl=40):
    box(0, y, -.3, dl, sz, .3, mat(kol, .8), 0)
    box(0, y + sz / 2 + .14, -.3, dl, .28, .38, mat(kraw, .75), .02)
    if pasy:
        for i in range(-16, 17):
            box(i * 1.2, y, .002, .6, .07, .006, '#eef0f3', 0)


def woda(k='#3f8fc4', y=-1.7, sz=1.9, dl=40):
    def f(x, yy):
        return -.12 + .045 * math.sin(x * 2.1 + yy * 1.3) + .03 * math.sin(x * 4.7 - yy * 3)
    o = teren(-dl / 2, dl / 2, y - sz / 2, y + sz / 2, f, ([mat(k, .18)], lambda *a: 0), 260, 14)
    for p in o.data.polygons:
        p.use_smooth = True
    box(0, y, -1.3, dl, sz - .02, 1.12, k, 0)
    return o


def trawa(k='#7fb35c', y0=-.8, y1=5, dl=44, z=-.05):
    box(0, (y0 + y1) / 2, z - .3, dl, y1 - y0, .3, mat(k, .9), 0)


def renderuj(kat, tylko=None):
    """Każda warstwa osobno. Ziemia łapie cienie pozostałych, więc nic nie wisi w powietrzu."""
    import os
    os.makedirs(kat, exist_ok=True)
    s = bpy.context.scene
    W = {c.name: c for c in s.collection.children}
    for n, c in W.items():
        if tylko and n not in tylko:
            continue
        cien = n not in ('dol', 'tlo')
        for d in W.values():
            d.hide_render = d is not c and not (cien and d.name == 'dol')
        for o in W['dol'].objects:
            o.is_shadow_catcher = cien
        s.render.filepath = os.path.join(kat, n + '.png')
        bpy.ops.render.render(write_still=True)
