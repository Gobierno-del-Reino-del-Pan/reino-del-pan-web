"""Variantes: las autovías, supervías y N4 dejan de cruzar el centro de los municipios.

Se ejecuta desde la carpeta de trabajo (con A.npy), después de ferrocarril.py y antes de enlaces.py:
    python3 viario.py
Donde una de esas vías entra en un municipio por un lado y sale por el otro (dos tramos con la
misma referencia que se tocan en el pueblo), el trazado se aparta y rodea el casco por el lado
que queda en tierra. El tramo viejo se guarda en `travesias` y pueblos.py lo dibuja como calle
del pueblo. Los cruces con las carreteras que siguen entrando al pueblo los convierte
enlaces.py en enlaces.
"""
import json, math, os
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
d = json.load(open(T))
A = np.load('A.npy')
HK = 768
CAMPO = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)
def tierra(x, y):
    return ndi.map_coordinates(CAMPO, [[(HK - y) / 0.25], [x / 0.25]], order=1)[0] > 0.5
LAGOS = [Polygon([(x, y) for y, x in l]) for l in d['lagos']]
GRANDES = {'AP', 'SV', 'N4'}

def linea(r): return LineString([(x, y) for y, x in r['pts']])
def a_pts(coords): return [[round(y, 3), round(x, 3)] for x, y in coords]

def chaikin(q, n=3):
    for _ in range(n):
        q = [q[0]] + [p for a, b in zip(q[:-1], q[1:]) for p in
                      ((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]),
                       (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))] + [q[-1]]
    return q

def rumbo(L, s, h=0.3):
    a = L.interpolate(max(0, s - h)); b = L.interpolate(min(L.length, s + h))
    v = np.array([b.x - a.x, b.y - a.y]); return v / (np.linalg.norm(v) or 1)

d['travesias'] = []
hechas = 0
for c in d['ciudades']:
    if c['capital']: continue
    P = Point(c['position'][1], c['position'][0])
    if not tierra(P.x, P.y): continue  # islotes: no hay sitio para rodear nada
    rv = 1.6 if c['size'] >= 2 else 1.2   # radio de la variante
    corte = 2.4 * rv                       # dónde se separa de la vía vieja
    por_ref = {}
    for i, r in enumerate(d['carreteras']):
        if r['clase'] not in GRANDES: continue
        L = linea(r)
        if L.length < 2 * corte: continue
        if Point(L.coords[-1]).distance(P) < 0.05: por_ref.setdefault(r['ref'], []).append((i, 'fin'))
        elif Point(L.coords[0]).distance(P) < 0.05: por_ref.setdefault(r['ref'], []).append((i, 'inicio'))
    for ref, ext in por_ref.items():
        if len(ext) != 2: continue
        # A acaba en el pueblo y B sale de él
        (ia, ea), (ib, eb) = ext
        La, Lb = linea(d['carreteras'][ia]), linea(d['carreteras'][ib])
        if ea == 'inicio': La = LineString(La.coords[::-1])
        if eb == 'fin': Lb = LineString(Lb.coords[::-1])
        a = La.interpolate(La.length - corte); b = Lb.interpolate(corte)
        a0 = La.interpolate(La.length - corte - 0.6); b0 = Lb.interpolate(corte + 0.6)
        tha = math.atan2(a.y - P.y, a.x - P.x); thb = math.atan2(b.y - P.y, b.x - P.x)
        mejor = None
        for giro in (1, -1):  # rodear por un lado o por el otro
            delta = (thb - tha) % (2 * math.pi)
            if giro < 0: delta -= 2 * math.pi
            if abs(delta) < 0.35 or abs(delta) > 2 * math.pi - 0.35: continue
            n = max(8, int(abs(delta) * 10))
            # arco de radio rv; en los extremos se abre hacia la vía vieja
            q = [(a0.x, a0.y), (a.x, a.y)]
            for k in range(1, n):
                t = k / n
                ang = tha + delta * t
                rr = rv * (1 + 0.55 * (1 - math.sin(math.pi * t)))
                q.append((P.x + rr * math.cos(ang), P.y + rr * math.sin(ang)))
            q += [(b.x, b.y), (b0.x, b0.y)]
            arco = LineString(chaikin(q, 4))
            arco = LineString(list(arco.coords)[1:-1])
            en_tierra = np.mean([tierra(*p) for p in arco.coords])
            lejos = arco.distance(P)
            lagos = sum(arco.intersects(l) for l in LAGOS)
            nota = en_tierra - lagos - arco.length / 50
            if mejor is None or nota > mejor[0]: mejor = (nota, arco, lejos, en_tierra)
        if mejor is None: continue
        nota, arco, lejos, en_tierra = mejor
        if en_tierra < 0.97 or lejos < 0.6 * rv:
            print('  sin variante:', c['id'], ref, f'tierra {en_tierra:.2f}, a {lejos:.2f} km'); continue
        nueva_a = list(substring(La, 0, La.length - corte - 0.6).coords) + list(arco.coords)
        nueva_b = list(substring(Lb, corte + 0.6, Lb.length).coords)
        d['carreteras'][ia]['pts'] = a_pts(nueva_a)
        d['carreteras'][ib]['pts'] = a_pts(nueva_b)
        # el tramo viejo, de lado a lado del pueblo, se queda como travesía
        viejo = list(substring(La, La.length - corte, La.length).coords) + list(substring(Lb, 0, corte).coords)[1:]
        d['travesias'].append(dict(ciudad=c['id'], ref=ref, pts=a_pts(viejo)))
        hechas += 1
        print(f"{c['name']}: variante de la {ref}, {arco.length:.1f} km, a {lejos:.2f} km del centro")
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print(hechas, 'variantes')
