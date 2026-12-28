"""Parques comerciales y vías de servicio en las afueras de las capitales.

Se ejecuta desde la carpeta de trabajo (con A.npy), al final de todo (después de singulares.py):
    python3 afueras.py
- `comerciales`: junto a los enlaces de autovía que quedan a las puertas de cada capital (entre
  el borde de la ciudad y 4 km más allá), un parque comercial pegado a la vía, en tierra, sin
  pisar calles, bosques ni lagos, con su calle interior. Como mucho dos por capital.
- `servicio`: la vía de servicio que lo une al enlace, paralela a la autovía.
Las parcelas agrícolas que pisaba el parque se quitan.
"""
import json, math, os
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
from shapely.ops import substring

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
DIR = os.path.join(RAIZ, 'public/mapa/ciudades')
d = json.load(open(T))
A = np.load('A.npy')
HK = 768
CAMPO = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)
BOSQUE = ndi.gaussian_filter(np.load('bosque.npy').astype(np.float32), 0.6)
def tierra(x, y): return ndi.map_coordinates(CAMPO, [[(HK - y) / 0.25], [x / 0.25]], order=1)[0] > 0.5
def bosque(x, y): return ndi.map_coordinates(BOSQUE, [[HK - y], [x]], order=1)[0] > 0.35
LAGOS = [Polygon([(x, y) for y, x in l]).buffer(0.2) for l in d['lagos']]
GRANDES = {'AP', 'SV', 'N4'}

def cod(pts, cx, cy):
    q = np.round((np.asarray(pts) - [cx, cy]) * 1000).astype(int)
    return np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()
def decod(delta, cx, cy):
    return np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]

VIAS = [(r['ref'], LineString([(x, y) for y, x in r['pts']])) for r in d['carreteras'] if r['clase'] in GRANDES and len(r['pts']) > 1]
TODAS = STRtree([LineString([(x, y) for y, x in r['pts']]) for r in d['carreteras'] if len(r['pts']) > 1])

for c in d['ciudades']:
    if not c['capital']: continue
    f = os.path.join(DIR, c['id'] + '.json')
    j = json.load(open(f)); cy, cx = c['position']; R = j['radio']
    calles = [LineString(a) for lista in j['calles'].values() for delta in lista
              for a in [decod(delta, cx, cy)] if len(a) >= 2]
    arbol = STRtree(calles)
    centro = Point(cx, cy)
    # enlaces a las puertas de la ciudad, de más cerca a más lejos
    # (y también los puntos donde una autovía entra en la ciudad: allí acaba en una avenida)
    entradas = [dict(p=[L.coords[k][1], L.coords[k][0]], refs=[ref]) for ref, L in VIAS for k in (0, -1)
                if R * 0.5 < math.dist(L.coords[k], (cx, cy)) < R + 1]
    cand = sorted((e for e in d['enlaces'] + entradas if R * 0.5 < math.dist((e['p'][1], e['p'][0]), (cx, cy)) < R + 4),
                  key=lambda e: math.dist((e['p'][1], e['p'][0]), (cx, cy)))
    parques, servicio = [], []
    for e in cand:
        if len(parques) >= 2: break
        p = Point(e['p'][1], e['p'][0])
        if any(p.distance(q) < 3 for q in parques): continue
        via = min((L for ref, L in VIAS if ref == e['refs'][0]), key=lambda L: L.distance(p), default=None)
        if via is None or via.distance(p) > 0.3: continue
        s0 = via.project(p)
        hecho = False
        # a un lado u otro de la vía, antes o después del enlace
        for sentido in (1, -1):
            for lado in (1, -1):
                s1, s2 = sorted((s0 + sentido * 0.35, s0 + sentido * 1.15))
                s1, s2 = max(s1, 0), min(s2, via.length)
                if s2 - s1 < 0.6: continue
                tramo = substring(via, s1, s2)
                cerca = tramo.parallel_offset(0.17, 'left' if lado > 0 else 'right')
                lejos = tramo.parallel_offset(0.53, 'left' if lado > 0 else 'right')
                if cerca.is_empty or lejos.is_empty or cerca.geom_type != 'LineString' or lejos.geom_type != 'LineString': continue
                q = list(cerca.coords) + list(lejos.coords)[::-1] if lado > 0 else list(cerca.coords) + list(lejos.coords)[::-1]
                P = Polygon(q).buffer(0)
                if not P.is_valid or P.area < 0.15: continue
                esquinas = list(P.exterior.coords)
                if not all(tierra(*x) for x in esquinas): continue
                if bosque(P.centroid.x, P.centroid.y) or any(P.intersects(l) for l in LAGOS): continue
                if len(arbol.query(P.buffer(0.03), predicate='intersects')): continue
                if len(TODAS.query(P, predicate='intersects')): continue
                # el parque queda hacia fuera de la ciudad, no entre la vía y las casas
                if P.centroid.distance(centro) < p.distance(centro) - 0.2: continue
                parques.append(P)
                # vía de servicio: del enlace al parque, pegada a la autovía, y una calle interior
                ini = via.interpolate(s0)
                serv = substring(via, min(s0, s1 if sentido > 0 else s2), max(s0, s1 if sentido > 0 else s2))
                serv = serv.parallel_offset(0.11, 'left' if lado > 0 else 'right') if serv.length > 0.05 else None
                if serv is not None and serv.geom_type == 'LineString':
                    servicio.append(list(serv.coords) + list(cerca.coords))
                medio = tramo.parallel_offset(0.35, 'left' if lado > 0 else 'right')
                if medio.geom_type == 'LineString': servicio.append(list(medio.coords))
                print(f"{c['name']}: parque comercial junto al enlace {' · '.join(e['refs'])}")
                hecho = True; break
            if hecho: break
    j['comerciales'] = [cod(P.exterior.coords, cx, cy) for P in parques]
    j['servicio'] = [cod(s, cx, cy) for s in servicio]
    # fuera las parcelas que pisaba
    if parques and j.get('parcelas'):
        keep = [i for i, pz in enumerate(j['parcelas']) if not any(Polygon(decod(pz, cx, cy)).intersects(P.buffer(0.05)) for P in parques)]
        j['parcelas'] = [j['parcelas'][i] for i in keep]
        j['cultivos'] = [j['cultivos'][i] for i in keep]
    json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(c['id'], len(parques), 'parques comerciales')
