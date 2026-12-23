"""Osiem scenek. Warstwy od tyłu: tlo, a, b, c, dol (droga albo woda) i poj (pojazd, który przejeżdża)."""
import math, random, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from klocki import *
from klocki import _daj

SZKLO = '#33465e'


def gora_f(x, h, sx, sy=2.6, y=7, ostra=1.0, szum=1.0, z=0):
    def f(a, b):
        r = math.hypot((a - x) / sx, (b - y) / sy)
        v = h * max(0, 1 - r) ** ostra
        n = noise.fractal(Vector((a * .55 + z, b * .55, z)), .9, 2, 5)
        return v + n * szum * min(1, v / h * 3) * .9 - .05
    return f


def suma(*F):
    return lambda a, b: max(f(a, b) for f in F)


def wieza_ostra(x, y, z, w, h, dach, m, md, iglice=True):
    """Wieża o kwadratowym rzucie z ostrym hełmem i czterema wieżyczkami."""
    box(x, y, z, w, w, h, m, .02)
    ostro(x, y, z + h, w * 1.06, dach, md, 8)
    if iglice:
        for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            cyl(x + a * w * .42, y + b * w * .42, z + h - .05, w * .1, w * .3, m, n=8)
            cyl(x + a * w * .42, y + b * w * .42, z + h + w * .25, w * .12, dach * .3, md, .005, 8)


def tramwaj(M, D, BI, dl=3.1, czlony=2):
    """Tramwaj bokiem: M kolor dołu, D kolor pasa, BI kolor góry."""
    for i in range(czlony):
        x = (i - (czlony - 1) / 2) * (dl + .22)
        box(x, 0, .22, dl, .95, .62, M, .08)
        box(x, 0, .8, dl - .02, .94, .1, D, .01)
        box(x, 0, .86, dl, .95, .72, BI, .1)
        box(x, 0, 1.55, dl - .25, .78, .12, '#8d949e', .04)
        n = 5
        for j in range(n):
            q = x - dl / 2 + (j + .5) * dl / n
            if j in (1, 3):
                box(q, -.475, .3, dl / n * .8, .03, 1.2, '#2b3340', .01)
                box(q, -.49, .4, .02, .02, 1.05, '#aeb6c0', 0)
            else:
                box(q, -.475, .95, dl / n * .8, .03, .5, '#2f3f55', .02)
        for q in (-dl * .3, dl * .3):
            for r in (-.2, .2):
                kolo(x + q + r, -.36, .17, .1)
            box(x + q, -.42, .16, .8, .06, .14, '#30353d', .02)
        kula(x + dl / 2, -.3, .5, .07, mat('#fff1c4', .3, 0, 3))
    for i in range(czlony - 1):
        box((i - czlony / 2 + 1) * (dl + .22), 0, .3, .24, .8, 1.15, '#3a4048', .01)
    rura((.4, 0, 1.65), (0, 0, 2.05), .025, '#3a4048'); rura((0, 0, 2.05), (.45, 0, 2.4), .025, '#3a4048'); box(.45, 0, 2.4, .1, .9, .04, '#3a4048', .01)


def auto(K, D=None, taxi=False, s=1):
    """Małe auto bokiem."""
    D = D or K
    k = mat(K, .25)
    profil([(-1.25, .2), (1.25, .2), (1.3, .5), (1.15, .66), (.62, .74), (-.95, .76), (-1.25, .66), (-1.3, .45)], 0, .95, k, .05)
    profil([(-.85, .7), (.66, .7), (.3, 1.13), (-.55, 1.15)], 0, .82, mat(D, .25), .05)
    profil([(-.72, .74), (-.16, .74), (-.16, 1.05), (-.5, 1.05)], -.485, .03, '#26364a', .01)
    profil([(-.08, .74), (.5, .74), (.24, 1.05), (-.08, 1.05)], -.485, .03, '#26364a', .01)
    for x in (-.78, .8):
        kolo(x, -.42, .24, .16)
    box(1.25, -.3, .46, .08, .2, .12, mat('#fff3cf', .3, 0, 2), .02)
    box(-1.27, -.3, .46, .06, .2, .12, mat('#e0362c', .3, 0, 1), .02)
    if taxi:
        box(-.1, 0, 1.18, .36, .2, .13, mat('#ffe9a6', .4, 0, 1), .02)


def dom(x, y, w, h, d, sc, da, okn, nx, nz, rodzaj='szczyt', z=0, ram='#ffffff'):
    """Kamienica: szczyt albo mansarda."""
    box(x, y, z, w, d, h, sc, .02)
    fr = y - d / 2
    okna(x, fr, z + h * .3, w * .86, h * .66, nx, nz, ram, .62, .74, .05)
    okna(x, fr - .02, z + h * .3, w * .86, h * .66, nx, nz, okn, .48, .62, .05)
    box(x, fr - .02, z, w * .22, .06, h * .22, '#5b4333', .01)
    for q in (-.32, .32):
        box(x + q * w, fr - .02, z + .06, w * .22, .05, h * .17, '#33465e', .01)
    box(x, fr - .03, z + h * .265, w, .1, .05, ram, .01)
    if rodzaj == 'szczyt':
        profil([(x - w / 2 - .06, z + h), (x + w / 2 + .06, z + h), (x, z + h + w * .62)], y, d + .1, da, .01)
        profil([(x - w / 2 + .1, z + h - .02), (x + w / 2 - .1, z + h - .02), (x, z + h + w * .5)], fr - .06, .06, sc, .005)
        box(x, fr - .1, z + h + w * .1, w * .15, .06, w * .17, okn, .01)
    else:
        box(x, y, z + h, w + .1, d + .1, .08, ram, .01)
        profil([(x - w / 2, z + h + .07), (x + w / 2, z + h + .07), (x + w * .4, z + h + .62), (x - w * .4, z + h + .62)], y, d * .9, da, .01)
        for i in range(nx):
            q = x - w * .43 + w * .86 * (i + .5) / nx
            box(q, fr + .06, z + h + .1, w * .5 / nx, .2, .36, ram, .01)
            box(q, fr - .04, z + h + .15, w * .32 / nx, .04, .25, okn, .01)
        for q in (-.3, .3):
            box(x + q * w, y, z + h + .55, .16, .3, .34, '#b5735a', .01)


def pociag(BI, PAS, OK='#22304a'):
    """Szybki pociąg bokiem, z noskami na obu końcach."""
    B, N = mat(BI, .22), mat(PAS, .3)
    def wagon(x0, x1, nos=0, tyl=0):
        bm = bmesh.new()
        kr = []
        n, L = 40, x1 - x0
        for i in range(n + 1):
            x = x0 + L * i / n
            k = 1
            if nos and x > x1 - nos:
                k = max(.02, 1 - ((x - x1 + nos) / nos) ** 2.1)
            if tyl and x < x0 + tyl:
                k = max(.02, 1 - ((x0 + tyl - x) / tyl) ** 2.1)
            P = []
            for a in range(24):
                t = 2 * math.pi * a / 24
                c, s = math.cos(t), math.sin(t)
                yy = .56 * math.copysign(abs(c) ** .5, c) * (.55 + .45 * k)
                zz = .62 + .6 * math.copysign(abs(s) ** .55, s)
                P.append(bm.verts.new((x, yy, .06 + (zz - .02) * (k * .82 + .18))))
            kr.append(P)
        for A, C in zip(kr, kr[1:]):
            for a in range(24):
                bm.faces.new((A[a], C[a], C[(a + 1) % 24], A[(a + 1) % 24]))
        bm.faces.new(kr[0]); bm.faces.new(kr[-1][::-1])
        _daj(bm, B, 0, True)
        a, b = x0 + (tyl * .75 if tyl else .05), x1 - (nos * .75 if nos else .05)
        box((a + b) / 2, -.565, .42, b - a, .02, .13, N, 0)
        box((a + b) / 2, -.565, .3, b - a, .02, .04, N, 0)
        a, b = x0 + (tyl + .1 if tyl else .25), x1 - (nos + .1 if nos else .25)
        okna(0 + (a + b) / 2, -.57, .68, b - a, .3, max(3, int((b - a) / .34)), 1, OK, .66, .85, .03)
        box((a + b) / 2, 0, -.05, b - a, .8, .2, '#3a3f48', .02)
    wagon(-7.6, -2.75, 0, 2.1)
    wagon(-2.65, 2.2)
    wagon(2.3, 7.6, 2.3)
    for x in (-2.7, 2.25):
        box(x, 0, .15, .14, .9, .95, '#4a5058', .01)
    for x, k in ((5.95, 1), (-5.95, -1)):
        with at(x, 0, .86):
            kula(0, 0, 0, .36, mat('#1c2636', .12), .5, 1.25)


# ---------------------------------------------------------------- Polska
def pl():
    warstwa('tlo')
    f = suma(gora_f(-7.5, 5.2, 4.2, 3, 8, .92, 1.5, 1), gora_f(-3.2, 6.6, 4.6, 3, 9, .9, 1.7, 2), gora_f(1.2, 5, 4, 3, 8.5, .95, 1.5, 3), gora_f(6, 5.7, 4.6, 3, 9, .95, 1.6, 4), gora_f(10.5, 4.2, 4, 3, 8, 1, 1.4, 5), gora_f(-11.5, 3.6, 4, 3, 8, 1, 1.4, 6))
    teren(-15.5, 15, 4.5, 11, f, (['#6d7f9c', '#f6f9fd', '#5f8f6d', '#8494ad'], lambda z, s, x, y: 1 if z > 2.9 + .5 * noise.noise(Vector((x * 2, y * 2, 0))) and s > .42 else 2 if z < 1.25 + .5 * noise.noise(Vector((x, y, 4))) else 3 if s > .4 else 0), 300, 64)
    warstwa('a')
    K, O, DC = '#e3d3b6', '#4a5a70', '#cdbb9b'
    # Pałac Kultury i Nauki
    with at(6.3, 1.8, 0, 16, 1.06):
        box(0, .2, 0, 5.4, 3, .95, K); okna(0, -1.3, .15, 5.1, .7, 15, 1, O, .5, .8)
        for x in (-2.35, 2.35):
            box(x, -.3, 0, 1.15, 1.9, 1.6, K); okna4(x, -.3, .2, 1.15, 1.9, 1.3, 4, 6, 3, O)
            for a in (-.45, .45):
                ostro(x + a, -1.1, 1.6, .18, .35, DC)
        for i in range(6):
            cyl(-.75 + i * .3, -1.42, 0, .07, .95, '#f2e7d2', n=10)
        box(0, -1.4, .95, 1.9, .4, .12, '#f2e7d2')
        z = .95
        for w, h, nx, nz in ((2.5, 1.15, 8, 3), (1.75, 3.1, 7, 9), (1.35, .75, 5, 2), (.95, .5, 4, 1)):
            box(0, 0, z, w, w, h, K, .03); okna4(0, 0, z + .08, w * .92, w, h - .16, nx, nx, nz, O, ow=.42, oh=.66)
            for i in range(nx + 1):
                q = -w * .46 + w * .92 * i / nx
                box(q, -w / 2 - .02, z, .045, .06, h, '#efe3cb', .005)
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                box(a * w * .45, b * w * .45, z + h, w * .12, w * .12, .2, K, .01); ostro(a * w * .45, b * w * .45, z + h + .2, w * .13, .26, DC)
            box(0, 0, z + h - .03, w + .08, w + .08, .07, '#efe3cb', .01)
            z += h
        rura((0, -.7, 5.55), (0, -.74, 5.55), .3, '#fbfaf4', 28)
        rura((0, -.74, 5.55), (0, -.76, 5.75), .02, '#2b3340'); rura((0, -.74, 5.55), (.14, -.76, 5.5), .02, '#2b3340')
        ostro(0, 0, z, .8, .7, DC, 8); cyl(0, 0, z + .5, .1, .8, DC, .05, 10); cyl(0, 0, z + 1.2, .035, 1.5, '#c8a14a', .008, 8)
    warstwa('b')
    CE, DA = '#b2553d', '#3f7f6e'
    # Kościół Mariacki
    with at(-5.6, 1.4, 0, -16, 1.06):
        box(.1, 1.5, 0, 2.3, 3.4, 2.4, CE)
        with at(.1, 1.5, 2.4, 90):
            pass
        profil([(-1.15, 2.4), (1.35, 2.4), (.1, 4)], 1.5, 3.4, '#8d3d2c', .01)
        profil([(-.8, 0), (1, 0), (1, 2.6), (.1, 3.4), (-.8, 2.6)], -.35, .5, CE)
        profil(ostroluk(.1, .9, .7, 1.7), -.62, .06, '#efdfc4', .01); profil(ostroluk(.1, .96, .56, 1.55), -.66, .06, O, .01)
        profil(ostroluk(.1, 0, .6, .75), -.64, .08, '#5b3a2a', .01)
        for x, h in ((-.95, 5), (1.2, 4.1)):
            box(x, -.25, 0, 1.12, 1.12, h, CE, .02)
            for i in range(int(h / .85)):
                box(x, -.25, .82 + i * .85, 1.2, 1.2, .06, '#d9a583', .01)
                if i:
                    for q in (-.24, .24):
                        profil(ostroluk(x + q, .95 + (i - 1) * .85 + .05, .2, .55), -.82, .05, O, .005)
        # Wyższa wieża: wianek wieżyczek i korona na hełmie.
        z = 5
        cyl(-.95, -.25, z, .56, .7, CE, .52, 8)
        for i in range(8):
            a = math.pi / 4 * i + .39
            cyl(-.95 + .6 * math.cos(a), -.25 + .6 * math.sin(a), z - .1, .09, .7, CE, n=8)
            cyl(-.95 + .6 * math.cos(a), -.25 + .6 * math.sin(a), z + .6, .11, .75, DA, .005, 8)
        cyl(-.95, -.25, z + .7, .44, 2.2, DA, .02, 8)
        obrot([(.2, 0), (.27, .1), (.27, .2), (.2, .24)], '#e2b23c', -.95, -.25, z + 1.65, 16)
        for i in range(8):
            a = math.pi / 4 * i
            ostro(-.95 + .25 * math.cos(a), -.25 + .25 * math.sin(a), z + 1.86, .09, .2, '#e2b23c')
        kula(-.95, -.25, z + 2.95, .07, '#e2b23c')
        obrot([(.6, 0), (.62, .1), (.52, .5), (.3, .75), (.24, .8), (.24, 1.05), (.3, 1.1), (.2, 1.35), (.03, 1.9)], DA, 1.2, -.25, 4.1, 20); kula(1.2, -.25, 6.02, .06, '#e2b23c')
    # Kamienice ze Starego Miasta
    for x, k, d, r, h in [(-1.75, '#e9b44c', '#a5483a', 'szczyt', 2.3), (-.35, '#d9805f', '#8d3d2c', 'szczyt', 2.6), (1.05, '#8fb7a5', '#a5483a', 'szczyt', 2.15), (2.4, '#ecd9a8', '#8d3d2c', 'szczyt', 2.45)]:
        dom(x, 1.3, 1.3, h, 1.4, k, d, O, 3, 3, r)
    warstwa('c')
    for x, s, z in [(-9.6, 1.3, 1), (-8.1, 1.05, 2), (3.4, 1.1, 3), (10.4, 1.35, 4), (11.7, 1, 5)]:
        drzewo(x, .5, s, ziarno=z)
    for x, s in [(-10.8, 1.5), (-3.35, .95), (9.3, 1.1)]:
        swierk(x, .9, s)
    for x in (-7, -2.4, 1.7, 5, 8.6):
        latarnia(x, -.5)
    for x in (-8.8, -4.6, 0, 6.8, 11):
        krzak(x, -.35, .8)
    warstwa('dol')
    trawa('#86b562', -.75, 8)
    droga('#565b64')
    for y in (-1.95, -1.3):
        box(0, y, .0, 44, .06, .02, mat('#aab0ba', .3, .6), 0)
    warstwa('poj')
    with at(0, -1.62, .02):
        tramwaj('#d8232a', '#f4c62f', '#f7d33e', 3, 2)


# ---------------------------------------------------------------- Wielka Brytania
def en():
    warstwa('tlo')
    S = ['#8ea9c9', '#7f9cc0', '#9db6d3']
    r = random.Random(4)
    for i in range(26):
        x = -13 + i * 1.02
        h = r.uniform(1.4, 3.4)
        box(x, 7 + r.uniform(-.6, .6), 0, r.uniform(.8, 1.2), 1, h, S[i % 3], .02); okna(x, 6.2, .3, .7, h - .5, 4, int(h * 3), '#b9cbe0', .5, .5)
    obrot([(.75, 0), (1.05, 1.2), (1.1, 2.2), (.95, 3.4), (.55, 4.5), (.15, 5.05), (.02, 5.15)], mat('#7fa5cf', .2), -1.2, 6, 0, 30)
    for k in range(9):
        P = [(-1.2 + ra * 1.01 * math.cos(k * .7 + h * .75), 6 + ra * 1.01 * math.sin(k * .7 + h * .75), h) for ra, h in ((.75, 0), (1.05, 1.2), (1.1, 2.2), (.95, 3.4), (.55, 4.5), (.15, 5.05))]
        for a, b in zip(P, P[1:]):
            rura(a, b, .035, '#5d7fa9', 5)
    ostro(3.4, 6.5, 0, 2, 7.6, mat('#a9c4e2', .2)); ostro(10.6, 7, 3.2, 1.3, .8, '#8ea9c9'); box(10.6, 7, 0, 1.3, 1.2, 3.2, '#8ea9c9')
    warstwa('a')
    # London Eye
    B = '#eef3f8'
    with at(-6.2, 1.6, 0, 14):
        c = Vector((0, 0, 4))
        R = 3.3
        n = 44
        for rr, g, yy in ((R, .055, -.12), (R, .055, .12), (R - .28, .035, 0)):
            P = [(rr * math.cos(2 * math.pi * i / n), yy, 4 + rr * math.sin(2 * math.pi * i / n)) for i in range(n)]
            for i in range(n):
                rura(P[i], P[(i + 1) % n], g, B, 6)
        for i in range(n):
            a = 2 * math.pi * i / n
            rura((R * math.cos(a), -.12, 4 + R * math.sin(a)), ((R - .28) * math.cos(a + .07), 0, 4 + (R - .28) * math.sin(a + .07)), .018, B, 4)
        for i in range(24):
            a = 2 * math.pi * i / 24
            rura((0, 0, 4), ((R - .28) * math.cos(a), 0, 4 + (R - .28) * math.sin(a)), .012, '#c4d0dd', 4)
            kula((R + .2) * math.cos(a), 0, 4 + (R + .2) * math.sin(a), .19, mat('#5f86b4', .1), .8, 1.35); kula((R + .2) * math.cos(a), -.03, 4 + (R + .2) * math.sin(a) - .07, .17, B, .6, 1.3)
        rura((0, .4, 4), (0, -.4, 4), .24, B, 24)
        for q in (-1, 1):
            rura((q * 1.7, .5, 0), (0, .3, 4), .12, B, 12); rura((q * 1.7, -.3, 0), (0, -.3, 4), .12, B, 12)
        box(0, 0, 0, 4.4, 1.3, .3, '#c9d2dc')
    warstwa('b')
    K, KJ, D = '#d9b679', '#ecd3a0', '#46566a'
    # Big Ben i parlament
    with at(6.9, 1.3, 0, 13, 1.04):
        w = 1.35
        box(0, 0, 0, w + .15, w + .15, .5, K); box(0, 0, 0, w, w, 5.1, K, .02)
        for a in (0, 90, -90):
            with at(0, 0, 0, a):
                for i in range(5):
                    box(-w * .4 + i * w * .2, -w / 2 - .02, .5, .05, .07, 4.5, KJ, .005)
                for j in range(6):
                    box(0, -w / 2 - .02, .5 + j * .75, w, .08, .06, KJ, .005)
                    okna(0, -w / 2, .62 + j * .75, w * .8, .6, 4, 1, D, .42, .8)
        box(0, 0, 5.1, w + .3, w + .3, .16, KJ); box(0, 0, 5.2, w + .16, w + .16, 1.35, K, .02)
        for a in (0, 90, -90):
            with at(0, 0, 0, a):
                y = -w / 2 - .09
                rura((0, y, 5.87), (0, y - .04, 5.87), .58, '#c59a3a', 36); rura((0, y - .03, 5.87), (0, y - .06, 5.87), .5, mat('#fffaf0', .4, 0, .25), 36)
                for i in range(12):
                    t = math.pi / 6 * i
                    rura((.38 * math.sin(t), y - .07, 5.87 + .38 * math.cos(t)), (.45 * math.sin(t), y - .07, 5.87 + .45 * math.cos(t)), .018, '#2b3340', 4)
                rura((0, y - .08, 5.87), (0, y - .08, 6.24), .022, '#2b3340', 6); rura((0, y - .08, 5.87), (.2, y - .08, 5.75), .028, '#2b3340', 6)
        box(0, 0, 6.55, w + .32, w + .32, .14, KJ)
        for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            ostro(a * .72, b * .72, 6.69, .2, .55, KJ)
        box(0, 0, 6.6, w - .1, w - .1, .45, D, .01); ostro(0, 0, 7.02, w, .8, D); box(0, 0, 7.4, .55, .55, .42, KJ, .01); ostro(0, 0, 7.8, .66, 1.35, D); kula(0, 0, 9.15, .06, '#d9ac49')
        for x0, dl in ((3.4, 3.9),):
            box(x0 + .6, .5, 0, dl + 1, 1.5, 2.3, K); okna(x0 + .6, -.25, .3, dl + .9, 1.8, 14, 3, D, .45, .7)
            for i in range(9):
                q = x0 - 1.9 + i * .62
                box(q, -.3, 0, .1, .14, 2.45, KJ, .01); ostro(q, -.3, 2.45, .16, .4, KJ)
            profil([(x0 - 1.9, 2.3), (x0 + 3.1, 2.3), (x0 + 3, 2.75), (x0 - 1.8, 2.75)], .5, 1.1, D, .01)
    # Tower Bridge w tle
    with at(.6, 3, 0, -6, .95):
        for x in (-1.75, 1.75):
            box(x, 0, 0, 1.05, 1.1, 3.6, '#cfc3ae', .02); okna(x, -.55, .9, .9, 2.4, 3, 4, D, .4, .6)
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                cyl(x + a * .5, b * .5, 0, .14, 4, '#e2d8c5', n=10); cyl(x + a * .5, b * .5, 4, .16, .5, '#5f7f9f', .005, 10)
            ostro(x, 0, 3.6, 1.05, 1.3, '#5f7f9f')
        box(0, 0, .85, 9.5, .8, .16, '#4f86b8'); box(0, 0, 2.7, 2.6, .5, .3, '#4f86b8'); box(0, -.27, 2.75, 2.5, .03, .18, '#dfe9f2', 0)
        for q in (-1, 1):
            P = [(q * (2.2 + 2.5 * t / 8), -.35, 1 + 1.7 * (1 - t / 8) ** 2) for t in range(9)]
            for i, (a, b) in enumerate(zip(P, P[1:])):
                rura(a, b, .06, '#4f86b8', 6); rura(b, (b[0], -.35, .95), .025, '#dfe9f2', 4)
    warstwa('c')
    for x, s, z in [(-10.7, 1.3, 1), (-9.5, 1.05, 2), (-3.1, 1.1, 3), (3.9, 1.25, 4), (11.7, 1.2, 6)]:
        drzewo(x, .1, s, ('#6aa04f', '#7db35e', '#558c45'), ziarno=z)
    # Czerwona budka telefoniczna
    with at(4.9, -.45, 0, -10, .8):
        R = '#cf2027'
        box(0, 0, 0, .74, .74, .1, '#8f1519'); box(0, 0, .1, .66, .66, 1.55, R, .02); okna4(0, 0, .3, .54, .67, 1.15, 3, 3, 6, '#dcebf5', ow=.72, oh=.72); box(0, 0, 1.65, .74, .74, .2, R, .02); box(0, -.38, 1.69, .5, .02, .11, '#ffffff', 0); kula(0, 0, 1.82, .36, R, .4)
    for x in (-7.8, -4.3, -1.2, 2.2, 8.7):
        latarnia(x, -.5)
    for x in (-8.7, -6, 1, 6.4, 10.3):
        krzak(x, -.35, .8, '#6aa04f')
    warstwa('dol')
    trawa('#83b266', -.75, 7.5); droga('#50555e')
    warstwa('poj')
    # Piętrowy autobus
    with at(0, -1.62, .02):
        R = mat('#d01f26', .25)
        box(0, 0, .2, 4.1, 1.1, 2.2, R, .13)
        box(0, 0, 2.36, 3.8, .95, .07, '#e9ecf0', .02)
        for z in (.72, 1.62):
            for i in range(6):
                if z < 1 and i == 5:
                    continue
                box(-1.62 + i * .62, -.55, z, .54, .03, .5, '#2f3f55', .03)
        box(1.66, -.55, .3, .5, .03, .98, '#2f3f55', .02); box(0, -.555, 1.36, 3.9, .02, .13, '#f4d27a', 0); box(-.6, -.56, 1.375, 1.6, .02, .09, '#7a1216', 0)
        box(2.03, 0, .72, .06, .9, .55, '#2f3f55', .02); box(2.03, 0, 1.62, .06, .9, .5, '#2f3f55', .02)
        for x in (-1.25, 1.2):
            kolo(x, -.5, .3, .18)
        kula(2.05, -.35, .48, .08, mat('#fff1c4', .3, 0, 3))


# ---------------------------------------------------------------- Japonia
def sakura(x, y, s, z=0, zi=0):
    drzewo(x, y, s, ('#f7b3cb', '#fbc9da', '#ee97b6'), '#5a4038', z, zi)


def ja():
    warstwa('tlo')
    def fuji(a, b):
        r = math.hypot(a + 2.2, (b - 9) * 1.2)
        v = 8.6 * math.exp(-r / 4.3) if r > .75 else 8.6 * math.exp(-.75 / 4.3) - .1
        k = math.atan2(b - 9, a + 2.2)
        v *= min(1, (b - 3) / 3) ** .8
        return v - .13 * abs(math.sin(k * 9 + .6 * math.sin(r * 2))) * min(1, r / 2) * min(1, v) - .1
    teren(-14, 12, 3, 12, fuji, (['#6f86b5', '#ffffff', '#8198c4'], lambda z, s, x, y: 1 if z > 4.35 + .55 * math.sin(math.atan2(y - 9, x + 2.2) * 9) + .3 * math.sin(x * 5) else 0 if z > 1.6 else 2), 220, 70)
    for i, (x, h, sx) in enumerate([(5.5, 1.7, 4.5), (9.5, 2.1, 4), (-9.5, 1.5, 4.5)]):
        teren(x - sx, x + sx, 3, 7, gora_f(x, h, sx, 2, 5, 1, .35, i), (['#7fae8d'], lambda *a: 0), 60, 24)
    warstwa('a')
    CZ, DA, BI, DR = '#d8452f', '#3d4a5c', '#fbf3e6', '#8a4b34'
    with at(6.6, 1.6, 0, 18, .98):
        box(0, 0, 0, 3.7, 3.7, .4, '#c9c2b6')
        z, w = .4, 2.55
        for i in range(5):
            h = .82 - i * .05
            box(0, 0, z, w, w, h, BI, .02)
            for a in (0, 90, 270):
                with at(0, 0, 0, a):
                    for j in range(4):
                        box(-w / 2 + .06 + j * (w - .12) / 3, -w / 2 - .02, z, .12, .12, h, CZ, .01)
                    box(0, -w / 2 - .02, z + h - .12, w, .1, .1, CZ, .01)
                    box(0, -w / 2 - .02, z + .12, w, .07, .07, CZ, .01)
                    if i == 0:
                        box(0, -w / 2 - .02, z, w / 3.4, .1, h - .16, DR, .01)
                    else:
                        okna(0, -w / 2 - .01, z + .22, w * .82, h - .4, 3, 1, '#7a3324', .5, .9, .06)
            z += h
            # Dach z podwiniętymi rogami.
            R = w / 2 + .72
            bm = bmesh.new()
            n = 12
            kr = []
            for q, (rr, zz, un) in enumerate([(R, 0, .26), (R, .07, .26), (R * .8, .15, .07), (w / 2 * .86, .5, 0)]):
                P = []
                for b in range(4):
                    for t in range(n):
                        u = t / n * 2 - 1
                        x, y = u * rr, -rr
                        c, s = math.cos(b * math.pi / 2), math.sin(b * math.pi / 2)
                        P.append(bm.verts.new((x * c - y * s, x * s + y * c, zz + un * abs(u) ** 4)))
                kr.append(P)
            for A, B in zip(kr, kr[1:]):
                for t in range(4 * n):
                    bm.faces.new((A[t], A[(t + 1) % (4 * n)], B[(t + 1) % (4 * n)], B[t]))
            bm.faces.new(kr[0][::-1]); bm.faces.new(kr[-1])
            _daj(bm, DA, 0, True, Matrix.Translation((0, 0, z)))
            box(0, 0, z - .1, w + .7, w + .7, .1, CZ, .01)
            z += .42
            w *= .85
        cyl(0, 0, z - .05, .16, .22, '#c79a3b', .1, 14)
        cyl(0, 0, z, .045, 1.75, '#c79a3b', .02, 10)
        for i in range(6):
            cyl(0, 0, z + .4 + i * .17, .19 - i * .02, .05, '#d9ac49', n=18)
        kula(0, 0, z + 1.6, .08, '#d9ac49')
    warstwa('b')
    for x, y, s, z in [(9.9, .6, 1.25, 1), (3.5, 1.4, 1.2, 2), (-4.3, .8, 1.35, 3), (-9.3, 1.1, 1.15, 4), (11.6, 1.5, 1.4, 6)]:
        sakura(x, y, s, 0, z)
    for x, s in [(1.5, .8), (2.5, .6), (-6.4, .8), (-7.4, .6)]:
        swierk(x, 1.6, s * 1.2, 0, '#4b8263')
    warstwa('c')
    # Torii
    with at(-1.5, -.1, 0, -14, 1.12):
        for x in (-1.25, 1.25):
            cyl(x, 0, 0, .2, .22, '#2d2f36', n=20)
            cyl(x, 0, .2, .15, 2.75, CZ, .125, 20)
        box(0, 0, 2.1, 3.15, .17, .22, CZ, .02)
        box(0, 0, 2.3, .26, .14, .5, '#2d2f36', .01)
        profil([(-1.95, 2.92), (1.95, 2.92), (2.05, 3.22), (1, 3.1), (0, 3.07), (-1, 3.1), (-2.05, 3.22)], 0, .26, CZ)
        profil([(-2.1, 3.2), (-1, 3.08), (0, 3.05), (1, 3.08), (2.1, 3.2), (2.2, 3.42), (1, 3.27), (0, 3.23), (-1, 3.27), (-2.2, 3.42)], 0, .38, '#2d2f36')
    for x in (-4.1, 1.2):
        with at(x, -.35):
            box(0, 0, 0, .5, .5, .16, '#a9a7a2'); cyl(0, 0, .16, .11, .55, '#b9b6b0', n=12); box(0, 0, .7, .42, .42, .09, '#a9a7a2')
            box(0, 0, .79, .27, .27, .26, mat('#ffdf9a', .5, 0, 1.2)); ostro(0, 0, 1.05, .66, .26, '#a9a7a2')
    for x, k in [(-2.9, '#79ad63'), (4.7, '#79ad63'), (8.4, '#e88fb0'), (-6, '#79ad63'), (-8.1, '#e88fb0'), (10.9, '#79ad63')]:
        krzak(x, -.25, 1, k)
    warstwa('dol')
    trawa('#8dbb6d', -.75, 9)
    box(0, -1.65, -.35, 44, 1.75, .3, '#8f8a84', .02)
    for i in range(-55, 56):
        box(i * .4, -1.65, -.06, .16, 1.5, .05, '#6e5b4b', .01)
    for y in (-2.15, -1.2):
        box(0, y, -.02, 44, .07, .08, mat('#aab0ba', .3, .7), 0)
    warstwa('poj')
    # Shinkansen jedzie w prawo.
    with at(0, -1.67, .1):
        pociag('#f7f9fc', '#1f56b8')


# ---------------------------------------------------------------- Niemcy
def de():
    warstwa('tlo')
    f = suma(gora_f(-9, 3.9, 5, 3, 8, .95, 1.3, 11), gora_f(-4.5, 5, 4.6, 3, 9, .95, 1.4, 12), gora_f(.5, 3.7, 4.5, 3, 8.5, 1, 1.3, 13), gora_f(6, 4.5, 5, 3, 9, 1, 1.4, 14), gora_f(11.5, 3.6, 4, 3, 8, 1, 1.3, 15))
    teren(-15, 15.5, 4.5, 11, f, (['#7b8fb0', '#f6f9fd', '#5f8f73'], lambda z, s, x, y: 1 if z > 2.9 + .5 * noise.noise(Vector((x * 2, y * 2, 0))) and s > .4 else 2 if z < 1.5 + .5 * noise.noise(Vector((x, y, 4))) else 0), 280, 60)
    warstwa('a')
    # Neuschwanstein na skale
    B, D, O = '#f4efe6', '#3f5f8c', '#3c4d66'
    teren(-11, -2.6, .4, 4.6, lambda a, b: min(2.35, 3.6 * max(0, 1 - math.hypot((a + 6.8) / 4.2, (b - 2.6) / 2.2)) ** .7) + .35 * noise.fractal(Vector((a * 1.1, b * 1.1, 2)), .9, 2, 4) * (0 if math.hypot(a + 6.8, b - 2.6) < 1 else 1) - .1, (['#8b8f94', '#5c9460'], lambda z, s, x, y: 1 if s > .62 + .25 * noise.noise(Vector((x, y, 0))) else 0), 90, 44)
    def wz(x, y, z, r, h, k=1.5):
        cyl(x, y, z, r, h, B, n=24); cyl(x, y, z + h - .02, r * 1.2, .16, B, r * 1.2, 24); cyl(x, y, z + h + .14, r * 1.28, r * 2.2 * k, D, .01, 24)
        for j in range(int(h / .6)):
            box(x, y - r, z + .3 + j * .6, .09, .05, .24, O, .005)
        kula(x, y, z + h + .14 + r * 2.2 * k, .04, '#d9ac49')
    with at(-6.8, 2.2, 2.1, -8, 1.02):
        box(0, .2, 0, 2.9, 1.3, 2, B, .02); okna(0, -.45, .25, 2.6, 1.6, 7, 3, O, .4, .6); profil([(-1.55, 2), (1.55, 2), (1.35, 3), (-1.35, 3)], .2, 1.4, D, .01)
        for q in (-.8, 0, .8):
            box(q, -.42, 2.05, .3, .3, .4, B, .01); ostro(q, -.42, 2.45, .36, .4, D); box(q, -.58, 2.12, .12, .04, .24, O, .005)
        box(-1.75, .1, -.2, 1, 1.5, 2.9, B, .02); okna(-1.75, -.65, .2, .85, 2.3, 2, 4, O, .35, .6); profil([(-2.3, 2.7), (-1.2, 2.7), (-1.75, 3.7)], .1, 1.6, D, .01)
        wz(1.55, -.3, -.3, .3, 3.6); wz(-.95, .9, 1, .36, 4, 1.4); wz(-2.35, -.6, -.4, .22, 2.6); wz(2.6, .1, -.6, .4, 1.7, 1); wz(1, .8, 1.5, .22, 2.6)
        box(2.1, .1, -.5, 1.2, .6, 1.3, B, .02); box(3.35, -.2, -.8, 1.2, 1, 1.2, '#b9684c', .02); profil([(2.7, .4), (4, .4), (3.35, 1)], -.2, 1.1, D, .01)
    # Wieża telewizyjna
    with at(9.9, 3.4, 0, 0, 1.06):
        obrot([(.62, 0), (.36, .8), (.25, 2), (.2, 5.3)], '#dfe3e8', n=28); kula(0, 0, 5.75, .72, mat('#b9c3cf', .18, .7)); cyl(0, 0, 5.66, .735, .16, '#33465e', n=36)
        cyl(0, 0, 6.4, .14, .5, '#dfe3e8', .1, 16)
        for i in range(6):
            cyl(0, 0, 6.9 + i * .3, .065 - i * .007, .3, '#d8342f' if i % 2 == 0 else '#f7f7f7', n=12)
    warstwa('b')
    # Brama Brandenburska
    K, C = '#e2cda2', '#cdb585'
    with at(4.9, 1, 0, 11, 1.02):
        box(0, 0, 0, 6.2, 1.9, .16, C)
        for x in (-2.55, -1.6, -.62, .62, 1.6, 2.55):
            cyl(x, -.6, .16, .24, .12, C, n=24); cyl(x, -.6, .26, .2, 2.3, K, .165, 16); box(x, -.6, 2.52, .46, .46, .12, C, .01); box(x, .2, .16, .16, 1.4, 2.45, C, .01)
        box(0, 0, 2.62, 5.8, 1.8, .34, K); box(0, 0, 2.95, 6.1, 2, .1, C)
        for i in range(20):
            box(-2.75 + i * .29, -.92, 2.68, .1, .05, .22, C, .005)
        box(0, 0, 3.05, 5, 1.6, .38, K); box(0, 0, 3.43, 5.2, 1.75, .09, C); box(0, 0, 3.5, 2.1, 1.2, .3, K)
        for sx in (-1, 1):
            box(sx * 3.55, .2, 0, 1.2, 1.5, 1.9, K); profil([(sx * 3.55 - .7, 1.9), (sx * 3.55 + .7, 1.9), (sx * 3.55, 2.3)], .2, 1.6, C, .01)
            for q in (-.38, 0, .38):
                cyl(sx * 3.55 + q, -.66, .05, .09, 1.8, K, .075, 12)
        G = mat('#4f8f7d', .45, .3)
        for i in range(4):
            x = -.6 + i * .4
            kula(x, -.35, 4.12, .16, G, 1, .75); rura((x, -.5, 4.2), (x, -.72, 4.52), .075, G); kula(x, -.8, 4.55, .08, G, .8, .7)
            for q in (-.06, .06):
                rura((x + q, -.42, 3.8), (x + q, -.42, 4.08), .03, G, 6)
        kolo(-.25, .1, .22, .06, '#4f8f7d', '#3d7566')
        box(0, .1, 3.95, .55, .5, .4, G); cyl(0, .1, 4.3, .13, .55, G, .07, 12); kula(0, .1, 4.95, .1, G)
        for q in (-1, 1):
            profil([(q * .06, 4.75), (q * .5, 5.15), (q * .42, 4.6), (q * .1, 4.4)], .15, .04, G, .005)
        rura((.2, 0, 4.3), (.2, 0, 5.4), .02, G); kula(.2, 0, 5.4, .07, G)
    # Domy z muru pruskiego
    def mur(x, y, w, h, k, da):
        P = '#5a3a28'
        box(x, y, 0, w, 1.4, h, k, .01); f = y - .72
        profil([(x - w / 2 - .12, h), (x + w / 2 + .12, h), (x, h + w * .82)], y, 1.6, da, .01); profil([(x - w / 2 + .06, h), (x + w / 2 - .06, h), (x, h + w * .72)], f - .06, .06, k, .005)
        for q in (-.48, -.16, .16, .48):
            box(x + q * w, f, 0, .07, .05, h, P, .005)
        for z in (.04, h * .48, h - .07):
            box(x, f - .01, z, w, .05, .07, P, .005)
        box(x, f - .1, h + w * .3, w * .56, .04, .06, P, .005)
        for a, b in ((-.46, -.2), (.46, .2)):
            rura((x + a * w, f - .01, h * .52), (x + b * w, f - .01, h - .05), .035, P, 4)
        rura((x - w * .3, f - .1, h + .03), (x, f - .1, h + w * .65), .035, P, 4); rura((x + w * .3, f - .1, h + .03), (x, f - .1, h + w * .65), .035, P, 4)
        for q, z in ((-.32, h * .56), (0, h * .56), (.32, h * .56), (-.32, h * .14), (.32, h * .14)):
            box(x + q * w, f - .01, z, w * .2, .05, h * .3, '#ffffff', .005); box(x + q * w, f - .03, z + .03, w * .15, .05, h * .3 - .06, O, .005)
            box(x + q * w, f - .08, z - .06, w * .24, .12, .08, '#d9434e', .02)
        box(x, f - .02, 0, w * .2, .06, h * .38, '#7a3e2a', .005)
    mur(-2.5, 1.1, 1.75, 2.15, '#f6ead2', '#b5523d'); mur(-.55, 1.2, 1.6, 2.4, '#efc779', '#93402f')
    warstwa('c')
    for x, s, z in [(-10.8, 1.25, 1), (-4.3, 1, 2), (10.6, 1.15, 5)]:
        drzewo(x, 0, s, ziarno=z)
    for x, s, y in [(-9.4, 1.5, .1), (-8.4, 1.15, -.1), (-5.6, 1.2, 0), (9.4, 1.3, .3), (11.8, 1.6, .2), (.75, 1, .4), (-11.9, 1.7, .3)]:
        swierk(x, y, s)
    for x in (-3.6, .5, 8.7):
        latarnia(x, -.5)
    for x in (-7, -1.5, 5, 10):
        krzak(x, -.4, .8)
    warstwa('dol')
    trawa('#7fb060', -.75, 7); tory()
    warstwa('poj')
    # ICE
    with at(0, -1.67, .1):
        pociag('#f5f6f8', '#d6202a', '#1e2733')


def tory():
    box(0, -1.65, -.35, 44, 1.75, .3, '#8f8a84', .02)
    for i in range(-55, 56):
        box(i * .4, -1.65, -.06, .16, 1.5, .05, '#6e5b4b', .01)
    for y in (-2.15, -1.2):
        box(0, y, -.02, 44, .07, .08, mat('#aab0ba', .3, .7), 0)


# ---------------------------------------------------------------- Hiszpania
def palma(x, y, s=1, z=0):
    with at(x, y, z, x * 50, s):
        P = [Vector((.16 * (i / 7) ** 2, 0, i * .33)) for i in range(8)]
        for i, (a, b) in enumerate(zip(P, P[1:])):
            rura(a, b + Vector((0, 0, .03)), .1 - i * .006, '#9a7650' if i % 2 else '#8a6844', 10)
        t = P[-1]
        for i in range(11):
            a = 2 * math.pi * i / 11
            w = (.1, -.12)[i % 2]
            bm = bmesh.new()
            L = []
            for k in range(8):
                u = k / 7
                r = 1.12 * u
                zz = .42 * math.sin(u * 2.1) - .62 * u * u + w * u
                sz = .17 * math.sin(math.pi * min(1, u * .93 + .07)) + .01
                L.append([bm.verts.new((r * math.cos(a) - q * sz * math.sin(a), r * math.sin(a) + q * sz * math.cos(a), zz - abs(q) * sz * .6)) for q in (-1, 0, 1)])
            for A, B in zip(L, L[1:]):
                for q in (0, 1):
                    bm.faces.new((A[q], B[q], B[q + 1], A[q + 1]))
            _daj(bm, mat(('#4e9a4c', '#5faa52', '#3f8743')[i % 3], .7), 0, True, Matrix.Translation(t))
        for i in range(4):
            kula(t.x + .1 * math.cos(i * 1.6), .1 * math.sin(i * 1.6), t.z - .06, .07, '#c98a3c')


def es():
    warstwa('tlo')
    K = ['#c9a27a', '#b98b66', '#8fa56a', '#d6b48c']
    f = suma(gora_f(-9, 2.7, 6, 3, 8, 1.1, .8, 21), gora_f(-2.5, 3.5, 6, 3, 9, 1.1, .8, 22), gora_f(5, 2.9, 6, 3, 8.5, 1.1, .8, 23), gora_f(11, 3.6, 5.5, 3, 9, 1.1, .8, 24))
    teren(-16, 16, 4.5, 11, f, (K, lambda z, s, x, y: 2 if z < 1.3 + .6 * noise.noise(Vector((x, y, 1))) else 0 if s > .72 else 1), 240, 50)
    warstwa('a')
    # Sagrada Familia
    S, T, O = '#d8b98c', '#c5a273', '#4d3f38'
    def wieza(x, y, h, r, kol='#d8452f'):
        pr = [(r * (1 - .1 * t - .84 * t ** 3.2), h * t) for t in [i / 16 for i in range(17)]]
        obrot(pr, S, x, y, 0, 18)
        for i in range(8):
            a = 2 * math.pi * i / 8
            for (r1, z1), (r2, z2) in zip(pr[2:], pr[3:]):
                rura((x + r1 * 1.02 * math.cos(a), y + r1 * 1.02 * math.sin(a), z1), (x + r2 * 1.02 * math.cos(a), y + r2 * 1.02 * math.sin(a), z2), .035, T, 5)
            for j in range(int(h / .34) - 4):
                z = 1.2 + j * .34
                t = z / h
                if t > .84:
                    break
                rr = r * (1 - .1 * t - .84 * t ** 3.2)
                b = a + math.pi / 8
                with at(x + rr * math.cos(b), y + rr * math.sin(b), z, math.degrees(b)):
                    box(-.02, 0, 0, .09, rr * .32, .17, O, .005)
        cyl(x, y, h - .15, .09, .5, '#e9c65a', .05, 8); kula(x, y, h + .42, .13, kol); rura((x - .16, y, h + .42), (x + .16, y, h + .42), .035, '#f5f0e0', 6); rura((x, y, h + .22), (x, y, h + .68), .035, '#f5f0e0', 6)
    with at(5.9, 2, 0, 13, 1):
        wieza(.1, 1.7, 7.9, .95, '#3f86c9'); wieza(-1.2, 1.2, 6.2, .62); wieza(1.4, 1.2, 6.2, .62)
        for x, h in ((-1.72, 5), (-.6, 5.9), (.72, 5.9), (1.84, 5)):
            wieza(x, 0, h, .52, ('#e0a02c', '#d8452f', '#3f9f7c', '#e0a02c')[int(x + 2)])
        box(.06, .9, 0, 4.4, 2, 1.7, S)
        for x, w, h in ((-1.3, 1.05, 1.9), (.06, 1.35, 2.7), (1.42, 1.05, 1.9)):
            profil([(x - w / 2, 0), (x + w / 2, 0), (x + w / 2, h * .55), (x, h), (x - w / 2, h * .55)], -.55, .5, T, .03); profil(ostroluk(x, 0, w * .56, h * .58), -.82, .06, O, .01); rura((x, -.84, h * .66), (x, -.8, h * .66), w * .13, mat('#5fa0c9', .2), 16)
            ostro(x, -.55, h - .1, .16, .5, S)
        for x in (-2.2, 2.35):
            box(x, .4, 0, .5, 1.6, 1.4, S); ostro(x, -.2, 1.4, .3, .7, T)
    # Wiatraki z La Manchy na wzgórzu
    teren(-11.5, -1.5, .6, 5, lambda a, b: 2.1 * max(0, 1 - math.hypot((a + 6.6) / 5, (b - 2.8) / 2.2)) ** .8 - .06, (['#c3a968', '#a9a659'], lambda z, s, x, y: int(noise.noise(Vector((x * 1.4, y * 1.4, 0))) > .1)), 80, 34)
    for x, y, z, s, k in [(-8.5, 2.2, 1.05, .85, 20), (-5.9, 2.4, 1.6, 1.12, 38)]:
        with at(x, y, z, 14, s):
            cyl(0, 0, 0, .82, 2, '#fbf8f1', .72, 32); cyl(0, 0, 0, .84, .3, '#4f86c0', .83, 32); cyl(0, 0, 2, .82, .1, '#3c3330', n=32); cyl(0, 0, 2.1, .8, .8, '#4a3f3a', .02, 32)
            box(0, -.8, 0, .36, .1, .75, '#6a4a33', .01); box(0, -.76, 1.4, .2, .1, .22, '#33465e', .01)
            rura((0, -.5, 2.2), (0, -1.05, 2.2), .07, '#5a4334', 10)
            for i in range(4):
                a = math.radians(k + i * 90)
                u, v = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
                c = Vector((0, -1.03, 2.2))
                rura(c, c + u * 1.95, .03, '#5a4334', 6); rura(c + u * .45 + v * .4, c + u * 1.95 + v * .4, .018, '#5a4334', 5)
                for j in range(8):
                    rura(c + u * (.45 + j * .214), c + u * (.45 + j * .214) + v * .4, .016, '#5a4334', 5)
                bm = bmesh.new(); bm.faces.new([bm.verts.new(c + u * p + v * q + Vector((0, .02, 0))) for p, q in ((.7, .03), (1.9, .03), (1.9, .37), (.7, .37))]); _daj(bm, '#fff7e6')
    warstwa('b')
    # Białe domy
    for x, w, h, k in [(-3.4, 1.5, 1.6, '#fdfaf3'), (-2, 1.35, 2.1, '#f6d9a6'), (-.55, 1.6, 1.75, '#fdfaf3'), (1.05, 1.4, 2.3, '#e8a57f'), (2.35, 1.2, 1.7, '#fdfaf3')]:
        box(x, 1.2, 0, w, 1.4, h, k, .02)
        for i in range(9):
            q = x - w / 2 - .04 + (w + .08) * i / 8
            rura((q, .3, h - .02), (q, 1.9, h + .34), .09, '#c9643c' if i % 2 else '#d6764a', 8)
        for q in (-.26, .26):
            box(x + q * w, .49, h * .56, w * .24, .05, h * .27, '#3f7fb5', .005); box(x + q * w, .47, h * .58, w * .15, .05, h * .23, O, .005)
            box(x + q * w, .4, h * .5, w * .32, .22, .05, '#e9e2d3', .005); kula(x + q * w, .36, h * .56, .09, '#d9434e', .7, 1.4)
        profil(luk(x, 0, w * .26, h * .42), .48, .05, '#7a4b30', .005)
    warstwa('c')
    for x, s in [(-10.9, 1.35), (-9.6, 1.05), (3.3, 1.15), (9.3, 1.1), (10.6, 1.45), (11.8, 1.1)]:
        palma(x, 0, s)
    for x, z in ((-7.6, 1), (-6.4, 2), (-5.1, 3)):
        drzewo(x, .1, .8, ('#7d9455', '#8fa663', '#6d844a'), '#8a6f55', ziarno=z)
        for i in range(6):
            kula(x + .4 * math.cos(i * 1.1), -.35, 1 + .35 * math.sin(i * 2.2), .06, '#ee8a22')
    for x, k in ((-8.7, '#d85a80'), (-4.2, '#7d9455'), (.2, '#d85a80'), (4.6, '#7d9455'), (8.2, '#d85a80')):
        krzak(x, -.4, .8, k)
    warstwa('dol')
    trawa('#b9b166', -.75, 7); droga('#6a6560', '#e0d5c0')
    warstwa('poj')
    # Taksówka z Barcelony: czarna z żółtymi drzwiami.
    with at(0, -1.62, .02, 0, 1.18):
        auto('#22252b', '#22252b', True)
        for a in (-.42, .22):
            box(a, -.54, .3, .56, .03, .4, mat('#ffc629', .25), .01)


# ---------------------------------------------------------------- Francja
def fr():
    warstwa('tlo')
    r = random.Random(8)
    for i in range(22):
        x = -12.5 + i * 1.2
        w, h = 1.2, r.uniform(1.7, 2.5)
        y = 6 + r.uniform(-.4, .4)
        box(x, y, 0, w, 1.2, h, ('#d9cfc4', '#cfc6bf', '#e2d9cd')[i % 3], .02); okna(x, y - .6, .2, 1, h - .3, 4, 4, '#a9b3c4', .4, .65)
        profil([(x - w / 2, h), (x + w / 2, h), (x + w * .4, h + .55), (x - w * .4, h + .55)], y, 1.1, '#8b9bb4', .01)
    # Sacré-Coeur na wzgórzu
    teren(-12.5, -3, 5, 11, lambda a, b: 2.6 * max(0, 1 - math.hypot((a + 7.8) / 4.6, (b - 8) / 3)) ** .7 - .05, (['#8fb083'], lambda *a: 0), 60, 30)
    with at(-7.8, 7, 2.2, 0, 1.12):
        B = '#f3f1ee'
        box(0, .4, 0, 3, 1.8, 1.3, B)
        for x, y, R, h in ((0, .4, .72, 1.3), (-1.1, .1, .36, 1.1), (1.1, .1, .36, 1.1)):
            cyl(x, y, h, R, R * .9, B, n=24); obrot([(R * 1.05, 0), (R * 1.02, R * .5), (R * .8, R * 1.2), (R * .42, R * 1.85), (R * .14, R * 2.2), (R * .13, R * 2.6), (.01, R * 3)], B, x, y, h + R * .9, 24)
        for q in (-.55, 0, .55):
            profil(luk(q, .05, .38, .8), -.54, .06, '#8b93a5', .01)
    warstwa('a')
    # Wieża Eiffla: cztery nogi z kratownicy.
    M = mat('#8a6a50', .5, .15)
    with at(5.3, 1.8, 0, 26, .985):
        def bok(z):
            # Połowa szerokości na wysokości z.
            return 1.95 * math.exp(-z / 2.35) + .13
        def noga(z):
            return max(.1, .52 * math.exp(-z / 3.4))
        Z = [0, .45, .9, 1.35, 1.8]
        def pas(Z, gr):
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                for z1, z2 in zip(Z, Z[1:]):
                    def rog(z):
                        s, n = bok(z), noga(z) * 1.25
                        return [Vector((a * (s - i * n), b * (s - j * n), z)) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
                    P, Q = rog(z1), rog(z2)
                    for i in range(4):
                        k = (i + 1) % 4
                        rura(P[i], Q[i], gr, M, 6); rura(P[i], Q[k], gr * .5, M, 4); rura(P[k], Q[i], gr * .5, M, 4); rura(Q[i], Q[k], gr * .55, M, 4)
        pas(Z, .055); pas([1.95, 2.35, 2.75, 3.15, 3.5], .045)
        for z, d in ((1.8, .17), (3.5, .13)):
            w = bok(z) * 2 + .3
            box(0, 0, z, w, w, d, M, .01); box(0, 0, z + d, w * .92, w * .92, .1, '#a27f62', .01)
            for a in (0, 90, 180, 270):
                with at(0, 0, 0, a):
                    for i in range(15):
                        q = -w / 2 + w * i / 14
                        rura((q, -w / 2, z + d), (q, -w / 2, z + d + .14), .012, M, 4)
                    rura((-w / 2, -w / 2, z + d + .14), (w / 2, -w / 2, z + d + .14), .018, M, 4)
        # Łuki między nogami
        for a in (0, 90, 180, 270):
            with at(0, 0, 0, a):
                L = [Vector((1.32 * math.cos(math.pi * i / 16), -bok(.6 + .9 * math.sin(math.pi * i / 16)) + .05, .45 + 1.28 * math.sin(math.pi * i / 16))) for i in range(17)]
                U = [p + Vector((0, 0, .16)) for p in L]
                for i in range(16):
                    rura(L[i], L[i + 1], .035, M, 5); rura(U[i], U[i + 1], .03, M, 5); rura(L[i], U[i + 1], .015, M, 4)
        z = 3.65
        while z < 8:
            z2 = min(8, z + .36)
            s1, s2 = bok(z) * .98, bok(z2) * .98
            P = [Vector((a * s1, b * s1, z)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; Q = [Vector((a * s2, b * s2, z2)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            for i in range(4):
                k = (i + 1) % 4
                rura(P[i], Q[i], .042, M, 5); rura(P[i], Q[k], .02, M, 4); rura(P[k], Q[i], .02, M, 4); rura(Q[i], Q[k], .022, M, 4)
            z = z2
        box(0, 0, 8, .52, .52, .12, M, .01); box(0, 0, 8.12, .36, .36, .26, '#a27f62', .01); cyl(0, 0, 8.38, .15, .2, M, .02, 12); cyl(0, 0, 8.5, .03, .8, M, .01, 8)
        for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            box(a * 1.76, b * 1.76, 0, 1.05, 1.05, .2, '#d9d0c2')
    warstwa('b')
    K, C, O = '#ead9b8', '#d3bf98', '#4a5a70'
    # Łuk Triumfalny
    with at(-5.6, 1.1, 0, -15, 1.1):
        for y, g in ((-.62, .5), (.62, .5)):
            profil([(-1.95, 0), (1.95, 0), (1.95, 3.1), (-1.95, 3.1)], y, g, K, .01, [[(-.62, .001)] + [(.62, .001)] + luk(0, 0, 1.24, 2.25)[2:]])
        for x in (-1.3, 1.3):
            box(x, 0, 0, 1.3, .8, 3, K, .01)
            box(x, -.92, 0, 1.36, .12, .5, C, .01); box(x, -.92, .62, .72, .16, 1.15, C, .03); kula(x - .1, -1.04, 1.5, .2, C, 1.3); kula(x + .14, -1.02, 1.15, .22, C, 1.4); box(x, -.92, 2.05, .85, .06, .42, C, .01)
        box(0, 0, 2.9, 3.9, 1.6, .2, K); box(0, 0, 2.6, 4.1, 1.95, .12, C); box(0, 0, 3.1, 4.15, 2, .14, C); box(0, 0, 3.24, 3.9, 1.75, .62, K); box(0, 0, 3.86, 4.05, 1.9, .1, C)
        for i in range(15):
            rura((-1.75 + i * .25, -.9, 3.55), (-1.75 + i * .25, -.93, 3.55), .075, C, 14)
        # Trójkolorowa flaga pod łukiem
        for i, k in enumerate(('#2b4ea2', '#ffffff', '#e1343f')):
            box(-.24 + i * .24, -.2, .95, .24, .03, 1, k, .005)
    for x, h, k in [(-2.2, 2.5, '#efe3cc'), (-.75, 2.75, '#e5d3b3'), (.7, 2.5, '#f3e9d6')]:
        dom(x, 1.5, 1.42, h, 1.3, k, '#64789a', O, 4, 4, 'mansarda')
        for z in (.52, .76):
            box(x, .83, h * z, 1.36, .12, .03, '#2b3038', .005); box(x, .78, h * z + .13, 1.36, .02, .02, '#2b3038', 0)
        for i, q in enumerate((-.45, 0, .45)):
            profil([(x + q - .22, .52), (x + q + .22, .52), (x + q + .22, .72), (x + q - .22, .72)], .7, .35, ('#c23b3b', '#fbf5ea', '#c23b3b')[i], .01)
    warstwa('c')
    for x, s, z in [(-10.6, 1.3, 1), (-9.3, 1.05, 2), (2.3, 1, 3), (8.9, 1.15, 4), (10.2, 1.4, 5), (11.7, 1.15, 6)]:
        drzewo(x, .2, s, ('#6fa552', '#84b862', '#5c9047'), ziarno=z)
    for x in (-8.2, -2.9, 1.5, 7.9):
        latarnia(x, -.5)
    # Kawiarniane stoliki
    for x, k in ((-1.6, '#c23b3b'), (-.1, '#2b4ea2')):
        cyl(x, -.45, 0, .16, .04, '#2b3038', n=16); cyl(x, -.45, 0, .025, .48, '#2b3038', n=8); cyl(x, -.45, .48, .26, .04, '#f5f0e6', n=20); cyl(x, -.45, .5, .02, .8, '#d9d0c2', n=8); cyl(x, -.45, 1.22, .62, .26, k, .02, 8)
        for q in (-.42, .42):
            box(x + q, -.45, .27, .24, .24, .03, '#a5743f', .01); box(x + q * 1.25, -.45, .27, .03, .24, .34, '#a5743f', .01)
            for w in (-.09, .09):
                rura((x + q + w, -.5, 0), (x + q + w, -.5, .27), .013, '#a5743f', 5)
    for x in (-6.5, 4, 6.4):
        krzak(x, -.4, .8, '#6fa552')
    warstwa('dol')
    trawa('#8ab468', -.75, 6); droga('#5b5f68', '#d8d0c3')
    warstwa('poj')
    # Garbaty wóz w starym stylu, błękitny.
    with at(0, -1.62, .02, 0, 1.22):
        K, D = mat('#7fb8d8', .25), mat('#6aa5c8', .25)
        profil([(-1.2, .28), (1.2, .28), (1.28, .55), (1.02, .8), (.55, .88), (.32, 1.32), (.05, 1.44), (-.4, 1.43), (-.85, 1.22), (-1.15, .85), (-1.24, .5)], 0, .82, K, .06)
        profil([(-.42, .9), (.08, .9), (.08, 1.3), (-.3, 1.3)], -.485, .03, '#26364a', .01); profil([(.15, .9), (.46, .9), (.28, 1.25), (.15, 1.29)], -.485, .03, '#26364a', .01); profil([(-.86, .9), (-.5, .9), (-.42, 1.28), (-.68, 1.18)], -.485, .03, '#26364a', .01)
        for i in range(5):
            rura((-.75 + i * .22, -.36, 1.33 + .1 * math.sin(.6 + i * .5)), (-.75 + i * .22, .36, 1.33 + .1 * math.sin(.6 + i * .5)), .025, '#dfe5ea', 6)
        for x in (-.8, .82):
            profil([(x - .4, .3), (x + .4, .3)] + [(x + .42 * math.cos(t * math.pi / 10), .3 + .36 * math.sin(t * math.pi / 10)) for t in range(11)], -.5, .24, D, .03)
            kolo(x, -.55, .26, .15, '#23262b', '#f2f4f7')
        kula(1.2, -.34, .84, .12, '#dfe5ea'); kula(1.27, -.36, .84, .09, mat('#fff1c4', .3, 0, 2)); box(-.17, -.45, .42, .02, .03, .42, '#5b93b5', 0)


# ---------------------------------------------------------------- Chiny
def lampion(x, y, z, s=1):
    with at(x, y, z, 0, s):
        kula(0, 0, 0, .3, mat('#e0261f', .45, 0, .35), .8)
        for i in range(8):
            a = math.pi * i / 4
            for t in range(6):
                u, v = [math.pi * (q / 6 - .5) for q in (t, t + 1)]
                rura((.305 * math.cos(u) * math.cos(a), .305 * math.cos(u) * math.sin(a), .245 * math.sin(u)), (.305 * math.cos(v) * math.cos(a), .305 * math.cos(v) * math.sin(a), .245 * math.sin(v)), .012, '#f0b43a', 4)
        cyl(0, 0, .21, .12, .07, '#f0b43a', n=16); cyl(0, 0, -.28, .12, .07, '#f0b43a', n=16); cyl(0, 0, -.62, .05, .36, '#e0261f', .03, 8); rura((0, 0, .27), (0, 0, .5), .012, '#f0b43a', 4)


def zh():
    warstwa('tlo')
    # Krasowe wzgórza znad rzeki Li
    r = random.Random(3)
    for i, (x, h, w) in enumerate([(-12, 4.2, 1.7), (-10, 5.8, 1.6), (-8, 4, 1.5), (-5.6, 6.4, 1.7), (-3.6, 4.6, 1.5), (-1.4, 5.6, 1.6), (.8, 3.9, 1.5), (3, 5.9, 1.8), (5.4, 4.3, 1.5), (7.6, 5.4, 1.7), (9.8, 4, 1.5), (12, 5.6, 1.9)]):
        d = 8 + (i % 3) * .8
        bm = bmesh.new()
        n, m2 = 40, 26
        kr = []
        for j in range(m2 + 1):
            t = j / m2
            rr = w * (1 - t ** 2.6) ** .62 + .01
            P = []
            for k in range(n):
                a = 2 * math.pi * k / n
                q = 1 + .3 * noise.fractal(Vector((math.cos(a) * 1.4 + i * 5, math.sin(a) * 1.4, t * h * .55)), .9, 2, 4)
                P.append(bm.verts.new((rr * q * math.cos(a), rr * q * math.sin(a), h * t)))
            kr.append(P)
        for A, B in zip(kr, kr[1:]):
            for k in range(n):
                bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
        _daj(bm, mat(('#7fae9f', '#6fa394', '#8fbaa9')[i % 3], .9), 0, True, Matrix.Translation((x, d, 0)))
    warstwa('a')
    # Wieża Orientalna Perła i Szanghaj
    with at(-9, 2.6, 0, 0, 1.02):
        P, S = mat('#c8325f', .2, .25), '#d7dbe2'
        for i in range(3):
            a = math.pi * 2 / 3 * i + .5
            rura((1.15 * math.cos(a), 1.15 * math.sin(a), 0), (.2 * math.cos(a), .2 * math.sin(a), 1.8), .12, S, 12); cyl(.27 * math.cos(a), .27 * math.sin(a), 1.4, .13, 4.2, S, n=14)
        kula(0, 0, 2, .85, P); cyl(0, 0, 1.96, .87, .1, '#f3d9e2', n=36); kula(0, 0, 5.5, .6, P); cyl(0, 0, 5.47, .62, .08, '#f3d9e2', n=32); cyl(0, 0, 5.9, .14, 1, S, .1, 14); kula(0, 0, 6.95, .25, P); cyl(0, 0, 7.1, .05, 1.7, S, .012, 10)
        for z in (3.1, 3.7, 4.3):
            kula(0, 0, z, .24, P)
    for x, y, w, h, k in [(-6.9, 3.4, 1.1, 4.9, '#8fb3d6'), (-11.3, 3.4, 1.2, 3.6, '#a9c2dc')]:
        box(x, y, 0, w, w, h, mat(k, .25), .05); okna(x, y - w / 2, .2, w * .9, h - .3, 5, int(h * 3.4), '#d7e6f4', .7, .55)
    ostro(-6.9, 3.4, 4.9, 1, 1.5, mat('#8fb3d6', .25)); 
    # Mur Chiński wije się po wzgórzu
    def wzg(a, b):
        return 3.3 * max(0, 1 - math.hypot((a - 8.4) / 5.4, (b - 3.6) / 3.2)) ** .85 + .9 * max(0, 1 - math.hypot((a - 3.4) / 3.2, (b - 2.8) / 2)) - .06
    teren(1, 14, .4, 7, wzg, (['#6fa85a', '#83b768', '#5f9650'], lambda z, s, x, y: int(1.5 + 1.8 * noise.noise(Vector((x * 1.2, y * 1.2, 0))))), 110, 50)
    G, H = '#c9b590', '#ae9871'
    tr = [Vector((2.2 + 9.8 * t, 2.1 + 1.1 * math.sin(t * 6.4) + .8 * t, 0)) for t in [i / 90 for i in range(91)]]
    for p in tr:
        p.z = wzg(p.x, p.y)
    for i, (p, q) in enumerate(zip(tr, tr[1:])):
        k = math.degrees(math.atan2(q.y - p.y, q.x - p.x)); L = (q - p).length
        nach = -math.degrees(math.atan2(q.z - p.z, math.hypot(q.x - p.x, q.y - p.y)))
        with at(p.x, p.y, p.z, k):
            box(L / 2, 0, -.35, L * 1.3, .5, .92, G, .005, ry=nach)
            for y in (-.23, .23):
                box(L / 2, y, .5, L * 1.3, .06, .1, H, .003, ry=nach)
                if i % 2:
                    box(L / 2, y, .58, L * .9, .06, .12, H, .003)
    for i in (8, 44, 80):
        p = tr[i]
        with at(p.x, p.y, p.z, 12):
            box(0, 0, -.5, .95, .95, 1.75, G, .02); box(0, 0, 1.2, 1.08, 1.08, .1, H, .01)
            for u in range(5):
                for a in range(4):
                    with at(0, 0, 0, a * 90):
                        box(-.44 + u * .22, -.5, 1.3, .12, .08, .14, H, .005)
            for a in (0, 90, -90):
                with at(0, 0, 0, a):
                    profil(luk(-.22, .55, .18, .32), -.48, .04, '#4a3f38', .005); profil(luk(.22, .55, .18, .32), -.48, .04, '#4a3f38', .005)
    warstwa('b')
    # Świątynia Nieba
    CZ, NB, ZL = '#b8322a', mat('#2456a6', .35), '#e3ad3a'
    with at(-1.9, 1.5, 0, 0, 1.1):
        for i in range(3):
            R = 2.75 - i * .42
            cyl(0, 0, i * .26, R, .22, '#f1efea', n=56); cyl(0, 0, i * .26 + .2, R + .05, .05, '#ffffff', n=56)
            for k in range(44):
                a = 2 * math.pi * k / 44
                if abs(math.degrees(a) - 270) > 14:
                    cyl(R * .97 * math.cos(a), R * .97 * math.sin(a), i * .26 + .24, .035, .16, '#ffffff', n=6)
        for i in range(8):
            box(0, -2.85 + i * .16, 0, .95, .2, .1 * (i + 1), '#e2ded6', .005)
        z = .78
        for R, h, rr in ((1.42, 1.1, 1.95), (1.15, .5, 1.62), (.86, .46, 1.28)):
            cyl(0, 0, z, R * .93, h, '#8f2620', n=40)
            for k in range(20):
                a = 2 * math.pi * k / 20 + .157
                cyl(R * math.cos(a), R * math.sin(a), z, .06, h, CZ, n=8)
                if h > 1:
                    b = a + math.pi / 20
                    with at(R * .94 * math.cos(b), R * .94 * math.sin(b), z, math.degrees(b) + 90):
                        box(0, 0, .1, .28, .05, .78, '#3f7f6a', .005); box(0, -.02, .22, .2, .05, .5, ZL, .005)
            cyl(0, 0, z + h - .2, R + .08, .2, '#2f7a86', n=40); cyl(0, 0, z + h - .22, R + .1, .05, ZL, n=40)
            z += h
            obrot([(rr, -.02), (rr + .03, .05), (rr * .8, .14), (rr * .62, .34), (rr * .5, .52)] if h != .46 else [(rr, -.02), (rr + .03, .05), (rr * .8, .15), (rr * .5, .45), (rr * .22, .9), (.1, 1.15)], NB, 0, 0, z, 56)
            for k in range(40):
                a = 2 * math.pi * k / 40
                L = [(rr + .02, .05), (rr * .8, .155), (rr * .56, .43)] if h != .46 else [(rr + .02, .05), (rr * .8, .165), (rr * .5, .465), (rr * .22, .915)]
                for (p, u), (q, v) in zip(L, L[1:]):
                    rura((p * math.cos(a), p * math.sin(a), z + u), (q * math.cos(a), q * math.sin(a), z + v), .017, '#3d74c9', 4)
            cyl(0, 0, z - .04, rr + .02, .05, ZL, n=56)
            z += .34
        kula(0, 0, z + .95, .2, mat('#eebb45', .2, .5), 1.1); cyl(0, 0, z + .75, .16, .12, ZL, n=16)
    warstwa('c')
    # Czerwona brama z lampionami
    for x in (-6.3, 3.2):
        with at(x, -.1, 0, 0, .95):
            for q in (-.95, .95):
                box(q, 0, 0, .38, .38, .2, '#d6d2ca'); cyl(q, 0, .2, .11, 2.1, CZ, n=16)
            box(0, 0, 1.75, 2.3, .16, .26, '#2f7a86', .01); box(0, -.085, 1.8, 2.1, .02, .16, ZL, 0); box(0, 0, 2.1, 2.5, .2, .14, CZ, .01)
            profil([(-1.5, 2.3), (-1, 2.22), (1, 2.22), (1.5, 2.3), (1.62, 2.46), (1.1, 2.5), (.8, 2.72), (-.8, 2.72), (-1.1, 2.5), (-1.62, 2.46)], 0, .5, mat('#e0a332', .35), .02)
            for q in (-.45, .45):
                lampion(q, -.1, 1.3, .8)
    # Bambus
    for x, n in ((-11.4, 7), (-8, 5), (5.7, 5), (10.8, 8)):
        r = random.Random(x)
        for i in range(n):
            a, b, h = x + r.uniform(-.7, .7), r.uniform(-.2, .6), r.uniform(1.7, 2.9)
            for j in range(int(h / .32)):
                cyl(a + .01 * j, b, j * .32, .05, .3, '#7fb24a' if j % 2 else '#6fa23f', n=8)
            for j in range(9):
                t, u = h * r.uniform(.45, 1), r.uniform(0, 6.3)
                bm = bmesh.new(); L = r.uniform(.3, .5)
                bm.faces.new([bm.verts.new(v) for v in ((0, 0, 0), (L * .5, .06, .03), (L, 0, -.12), (L * .5, -.06, .03))])
                _daj(bm, mat(('#5f9e3e', '#7fbb50')[j % 2], .8), 0, False, Matrix.Translation((a, b, t)) @ Matrix.Rotation(u, 4, 'Z') @ Matrix.Rotation(1, 4, 'X'))
    for x in (-9.4, -4.4, .9, 7.6, 12):
        krzak(x, -.4, .8)
    warstwa('dol')
    trawa('#86b562', -.75, 7); woda('#3f9aa8', -1.75, 1.95); box(0, -.74, -.4, 44, .16, .44, '#cfc8bb', .02)
    warstwa('poj')
    # Dżonka z czerwonymi żaglami
    with at(0, -1.7, -.02, 0, 1.15):
        W, Z = '#8a4f2c', mat('#d8402f', .7)
        profil([(-1.5, .05), (1.2, .05), (1.75, .72), (1.2, .52), (-.8, .5), (-1.2, .82), (-1.75, .86)], 0, .8, W, .05); profil([(-1.7, .78), (-1.15, .74), (-.8, .43), (1.2, .45), (1.72, .66), (1.72, .74), (1.2, .55), (-.75, .53), (-1.15, .84), (-1.75, .88)], -.44, .05, '#e0a332', .01)
        box(-1.15, 0, .8, .75, .7, .36, '#a5623a', .02); profil([(-1.6, 1.14), (-.7, 1.14), (-.82, 1.3), (-1.48, 1.3)], 0, .85, '#e0a332', .02)
        for x, h, s in ((-.25, 2.75, 1), (.85, 2.25, .8)):
            rura((x, 0, .4), (x, 0, h), .04, '#5a3a24', 10)
            pts = [(x - .55 * s, .75), (x + .62 * s, .7), (x + .72 * s, .75 + .7 * s), (x + .6 * s, .75 + 1.35 * s), (x + .18 * s, .75 + 1.95 * s), (x - .42 * s, .75 + 1.6 * s)]
            profil(pts, -.08, .03, Z, .005)
            for i in range(6):
                t = i / 5
                a, b = Vector((x - .55 * s + .13 * s * t, -.11, .75 + 1.6 * s * t)), Vector((x + (.62 + .1 * math.sin(t * 3) - .42 * t * t) * s, -.11, .7 + 1.98 * s * t * (.94 + .06 * t)))
                rura(a, b, .02, '#8a2a20', 5)
        lampion(-1.6, -.3, 1, .5)


# ---------------------------------------------------------------- Czechy
def cs():
    B, D, O, C = '#e9d6ae', '#c9553a', '#4a5670', '#d2b98a'
    warstwa('tlo')
    # Wzgórze z zamkiem i katedrą świętego Wita
    def hr(a, b):
        return min(2.35, 4.6 * max(0, 1 - math.hypot((a + .6) / 11.5, (b - 7.4) / 3.4) ** 2.6)) + .15 * noise.noise(Vector((a, b, 0))) - .06
    teren(-12.5, 11.5, 3.6, 11, hr, (['#6fa060', '#86b26e', '#5d8d54'], lambda z, s, x, y: int(1.5 + 1.8 * noise.noise(Vector((x * 1.2, y * 1.2, 0))))), 130, 40)
    for x, w, h in [(-7.6, 2.4, 1.2), (-5.3, 2.4, 1.35), (2.2, 2.6, 1.3), (4.7, 2.4, 1.15), (6.6, 1.4, .95)]:
        box(x, 6.2, 2.1, w, 1, h, '#f3e4c4', .02); okna(x, 5.7, 2.4, w * .9, h - .4, int(w * 3.4), 2, O, .42, .62); profil([(x - w / 2 - .05, 2.1 + h), (x + w / 2 + .05, 2.1 + h), (x + w / 2 - .2, 2.6 + h), (x - w / 2 + .2, 2.6 + h)], 6.2, 1.1, D, .01)
    S, DS = '#a79c8f', '#4f7f79'
    with at(-1.6, 6.4, 2.4, 9, 1.12):
        box(.3, .6, 0, 4.2, 1.5, 1.5, S); profil([(-1.9, 1.5), (2.5, 1.5), (2.2, 2.5), (-1.7, 2.5)], .6, 1.6, '#5a5f6e', .01); okna(.4, -.15, .3, 3.8, 1.1, 8, 1, O, .4, .9)
        for i in range(9):
            q = -1.6 + i * .5
            box(q, -.25, 0, .1, .3, 1.5, '#b9aea0', .01); ostro(q, -.3, 1.5, .14, .4, '#b9aea0')
        for x in (-2.1, -1.2):
            wieza_ostra(x, 0, 0, .66, 2.75, 1.7, S, '#5a5f6e'); profil(ostroluk(x, 1.6, .26, .9), -.35, .05, O, .005)
        box(1.1, -.1, 0, .9, .9, 3.1, S, .02); profil(ostroluk(1.1, 1.5, .4, 1.1), -.57, .05, O, .005); obrot([(.5, 0), (.52, .1), (.42, .35), (.24, .5), (.22, .75), (.27, .8), (.18, 1.05), (.03, 1.7)], DS, 1.1, -.1, 3.1, 16)
    warstwa('a')
    # Kościół Tyński i kamienice
    with at(7.4, 2, 0, 12, 1.08):
        K, DA = '#cdbfa6', '#3b4150'
        profil([(-.9, 0), (.9, 0), (.9, 3), (0, 4.4), (-.9, 3)], -.2, 1.6, K, .01); profil(ostroluk(0, 1.5, .8, 1.7), -1.02, .06, O, .01)
        for x in (-1.45, 1.45):
            box(x, 0, 0, 1.15, 1.15, 4.6, K, .02)
            for z in (2.1, 3.3):
                profil(ostroluk(x, z, .34, .9), -.59, .05, O, .005); box(x, 0, z - .22, 1.22, 1.22, .06, '#e0d5c0', .01)
            box(x, 0, 4.55, 1.25, 1.25, .1, '#e0d5c0', .01); ostro(x, 0, 4.65, 1.12, 2.7, DA, 4)
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                cyl(x + a * .5, b * .5, 4.6, .1, .35, K, n=8); cyl(x + a * .5, b * .5, 4.95, .13, .85, DA, .005, 8); kula(x + a * .5, b * .5, 5.8, .045, '#e2b23c')
            for a in (0, 90, 180, 270):
                with at(x, 0, 0, a):
                    cyl(0, -.42, 5.35, .08, .25, K, n=8); cyl(0, -.42, 5.6, .1, .6, DA, .005, 8); kula(0, -.42, 6.2, .035, '#e2b23c')
            kula(x, 0, 7.36, .08, '#e2b23c'); cyl(x, 0, 7.4, .02, .4, '#e2b23c', n=6)
    for x, h, k in [(3.35, 2.3, '#f0b9a0'), (4.6, 2.6, '#f4d58c'), (9.9, 2.4, '#a9c9b4'), (11.2, 2.7, '#f0b9a0')]:
        dom(x, 1.1, 1.24, h, 1.3, k, D, O, 3, 3)
    warstwa('b')
    # Most Karola z wieżą
    with at(-4.9, .5, 0, 0, 1):
        otw = []
        for i in range(5):
            x = -5.4 + i * 2.35
            otw.append(luk(x, -.29, 1.7, 1.24, 14))
        for y in (-.62, .62):
            profil([(-8.5, -.3), (6.6, -.3), (6.6, 1.35), (-8.5, 1.35)], y, .16, C, .005, otw)
        for i in range(5):
            x = -5.4 + i * 2.35
            for j in range(14):
                a, b = math.pi * j / 14, math.pi * (j + 1) / 14
                P = [(x + .87 * math.cos(t), .1 + .87 * math.sin(t)) for t in (a, b)]
                bm = bmesh.new(); bm.faces.new([bm.verts.new(v) for v in ((P[0][0], -.6, P[0][1]), (P[1][0], -.6, P[1][1]), (P[1][0], .6, P[1][1]), (P[0][0], .6, P[0][1]))]); _daj(bm, '#a8916a')
                rura((P[0][0], -.71, P[0][1]), (P[1][0], -.71, P[1][1]), .05, '#efe0bd', 5)
        box(-.95, 0, 1.3, 15.1, 1.5, .14, C); box(-.95, -.72, 1.42, 15.1, .1, .24, '#e0cb9d', .01)
        for i in range(7):
            x = -6.58 + i * 2.35
            if i < 6:
                profil([(x - .34, -.3), (x + .34, -.3), (x + .34, .75), (x, 1.05), (x - .34, .75)], -.85, .5, C, .02)
            box(x, -.7, 1.6, .3, .26, .22, '#e0cb9d', .01); cyl(x, -.7, 1.82, .1, .42, '#5d5a55', .06, 10); kula(x, -.7, 2.32, .075, '#5d5a55'); rura((x - .02, -.7, 2.1), (x + .16, -.72, 2.3), .025, '#5d5a55', 6)
        with at(5.2, .1, 0):
            box(0, 0, 0, 1.7, 1.5, 4.1, C, .02); profil(luk(0, 1.4, .85, 1.25), -.77, .06, '#5b4a3a', .01)
            for z in (2.75, 3.95):
                box(0, 0, z, 1.82, 1.62, .09, '#efe0bd', .01)
            for q in (-.45, .45):
                profil(ostroluk(q, 2.95, .32, .8), -.77, .05, O, .005)
            profil([(-.95, 4.1), (.95, 4.1), (.5, 5.9), (-.5, 5.9)], 0, 1.2, '#4a5060', .02); box(0, 0, 5.88, 1.1, .35, .08, '#4a5060', .01)
            for a in (-.78, .78):
                cyl(a, -.62, 4, .15, .6, C, n=10); cyl(a, -.62, 4.6, .19, .95, '#4a5060', .005, 10); kula(a, -.62, 5.56, .05, '#e2b23c')
            for a in (-.4, .4):
                kula(a, 0, 6.1, .06, '#e2b23c'); rura((a, 0, 5.9), (a, 0, 6.4), .015, '#e2b23c', 5)
    warstwa('c')
    for x, s, z in [(1.9, 1.05, 1), (9.2, 1, 3), (10.8, 1.3, 4), (12, 1, 5)]:
        drzewo(x, -.1, s, ('#8fb04f', '#a4bf5c', '#7a9d47'), ziarno=z)
    for x in (2.8, 5.9, 8.4):
        latarnia(x, -.45)
    for x in (4.2, 7.2, 10):
        krzak(x, -.35, .8)
    for i in range(-40, 41):
        box(i * .55, -.72, 0, .05, .05, .42, '#3b4150', .005)
    box(0, -.72, .4, 44, .06, .05, '#3b4150', .005)
    warstwa('dol')
    # Wełtawa po lewej, nabrzeże z torami po prawej
    woda('#4b93b8', .1, 2.9, 44); box(0, 5, -.4, 44, 7, .3, '#7fae62', 0)
    box(12.2, -.2, -.45, 21.4, 2.2, .45, '#86b562', .02); droga('#5a5e67', '#d5cbb8')
    for y in (-1.95, -1.3):
        box(0, y, .0, 44, .06, .02, mat('#aab0ba', .3, .6), 0)
    warstwa('poj')
    with at(0, -1.62, .02):
        tramwaj('#c9202b', '#ffffff', '#f3ead6', 3, 2)


SCENY = {'pl': pl, 'en': en, 'de': de, 'es': es, 'fr': fr, 'ja': ja, 'zh': zh, 'cs': cs}

if __name__ == '__main__':
    kto, kat = sys.argv[1], sys.argv[2]
    start()
    SCENY[kto]()
    if len(sys.argv) > 3 and sys.argv[3].startswith('p='):
        s = bpy.context.scene
        s.render.resolution_percentage, s.cycles.samples = 60, 12
        s.render.filepath = os.path.join(kat, kto + '-podglad.png')
        bpy.ops.render.render(write_still=True)
    else:
        renderuj(os.path.join(kat, kto), sys.argv[3:] or None)
