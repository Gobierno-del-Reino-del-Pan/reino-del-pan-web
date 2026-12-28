"""Enlaces viarios: donde una autovía, supervía o nacional 2+2 se cruza con otra carretera.

Se ejecuta al final (después de ferrocarril.py):
    python3 scripts/mapa/enlaces.py
Guarda en territorio.json `enlaces`: [{p [y, x], ang (grados, de la vía principal), tipo, refs}].
- trébol: cruce entre dos vías de gran capacidad;
- diamante: una vía de gran capacidad con una carretera convencional (también cuando la
  carretera termina sobre ella: enlace en T).
Los cruces a menos de 1,5 km entre sí en la misma vía principal son el mismo enlace.
"""
import json, math, os
from shapely.geometry import LineString, Point

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
d = json.load(open(T))
GRANDES = {'AP', 'SV', 'N4'}
vias = [(r['clase'], r['ref'], LineString([(x, y) for y, x in r['pts']])) for r in d['carreteras'] if len(r['pts']) > 1]

def rumbo(L, p):
    s = L.project(p)
    a = L.interpolate(max(0, s - 0.3)); b = L.interpolate(min(L.length, s + 0.3))
    return math.degrees(math.atan2(b.y - a.y, b.x - a.x))

enlaces = []
def anadir(p, L, ref, otra, grande):
    for e in enlaces:
        cerca = math.dist((e['p'][1], e['p'][0]), (p.x, p.y))
        if ref in e['refs'] and (cerca < 1.5 or (otra in e['refs'] and cerca < 3)):
            if otra not in e['refs']: e['refs'].append(otra)
            if grande: e['tipo'] = 'trebol'
            return
    enlaces.append(dict(p=[round(p.y, 3), round(p.x, 3)], ang=round(rumbo(L, p), 1),
                        tipo='trebol' if grande else 'diamante', refs=[ref, otra]))

def separaciones(L, L2):
    """Puntos donde L2 se separa de L o se junta con ella (pasa de ir pegada a irse lejos),
    más los cruces limpios (en ángulo) entre las dos."""
    n = max(2, int(L2.length / 0.1))
    muestras = [L2.interpolate(k / n, normalized=True) for k in range(n + 1)]
    pegada = [L.distance(q) < 0.2 for q in muestras]
    # si se aparta menos de 3 km y vuelve, sigue contando como pegada (va por el mismo pasillo)
    k = 0
    while k < len(pegada):
        if not pegada[k]:
            j = k
            while j < len(pegada) and not pegada[j]: j += 1
            if k > 0 and j < len(pegada) and (j - k) * L2.length / n < 3:
                for t in range(k, j): pegada[t] = True
            k = j
        else:
            k += 1
    out = []
    for k in range(1, len(muestras)):
        if pegada[k] != pegada[k - 1]:
            q = muestras[k] if pegada[k] else muestras[k - 1]
            out.append(L.interpolate(L.project(q)))
    g = L.intersection(L2)
    for q in ([g] if g.geom_type == 'Point' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Point']):
        d1 = rumbo(L, q); d2 = rumbo(L2, L2.interpolate(L2.project(q)))
        if abs((d1 - d2 + 90) % 180 - 90) >= 30: out.append(q)
    return out

for ci, (clase, ref, L) in enumerate(vias):
    if clase not in GRANDES: continue
    for cj, (clase2, ref2, L2) in enumerate(vias):
        if ref2 == ref or clase2 == 'M': continue
        if clase2 in GRANDES and cj < ci: continue  # cada par de grandes, una vez
        if L.distance(L2) > 0.2: continue
        for p in separaciones(L, L2):
            s = L.project(p)
            if s < 0.4 or s > L.length - 0.4: continue
            anadir(p, L, ref, ref2, clase2 in GRANDES)
d['enlaces'] = enlaces
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(enlaces), 'enlaces:', sum(e['tipo'] == 'trebol' for e in enlaces), 'tréboles')
