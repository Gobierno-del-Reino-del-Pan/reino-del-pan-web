"""Río Salado Chico: nace tierra adentro, baja por la cuña entre la N4-53 y la TH-11, pasa
al este de la Fábrica Nacional de Pistachos, cruza El Pistachar por el centro y desemboca
en el mar al sur del pueblo.

Se ejecuta desde la carpeta de trabajo (con A.npy), después de pistachar.py:
    python3 rio_salado.py
Escribe el río en territorio.json (con su nombre, para que tenga rótulo), su cauce dentro
del plano del pueblo y los puentes donde lo cruza una carretera. Se puede repetir: el plano
parte de su copia anterior al río y del territorio se borra lo que dejó la vez anterior.
"""
import json, math, os, shutil
import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
F = os.path.join(RAIZ, 'public/mapa/ciudades/el-pistachar.json')
NOMBRE = 'Río Salado Chico'
ANCHO = 1.8        # en el territorio (el resto de ríos sin nombre van de 1 a 3)
ANCHO_CAUCE = 16   # metros, dentro del plano del pueblo
d = json.load(open(T))
# el plano del pueblo se parte siempre de la copia anterior al río (las parcelas quitadas
# por un trazado viejo vuelven); la copia se guarda en la carpeta de trabajo la primera vez
ORIG = 'orig_rio_el-pistachar.json'
if not os.path.exists(ORIG):
    shutil.copy(F, ORIG)
j = json.load(open(ORIG))
A = np.load('A.npy')
HK = 768


def altura(x, y):
    return A[int((HK - y) / 0.5), int(x / 0.5)]


def chaikin(p, n=3):
    p = np.array(p, float)
    for _ in range(n):
        q = 0.75 * p[:-1] + 0.25 * p[1:]
        r = 0.25 * p[:-1] + 0.75 * p[1:]
        p = np.vstack([p[:1], np.column_stack([q, r]).reshape(-1, 2), p[-1:]])
    return p


def decod(delta, cx, cy):
    return np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]


def cod(pts, cx, cy):
    q = np.round((np.asarray(pts) - [cx, cy]) * 1000).astype(int)
    return np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()


c = next(c for c in d['ciudades'] if c['id'] == 'el-pistachar')
cy, cx = c['position']

# lo de la vez anterior, fuera
d['rios'] = [r for r in d['rios'] if r.get('name') != NOMBRE]
d['puentes'] = [b for b in d['puentes'] if b.get('rio') != NOMBRE]
j['cauces'] = [k for k in j.get('cauces', []) if k.get('n') != NOMBRE]

# puntos de paso (x, y en km respecto al centro del pueblo), de la fuente al mar
paso = [(0.9, 10.5), (0.1, 9.2), (0.6, 7.6), (0.0, 6.0), (0.45, 4.6), (0.2, 3.4),
        (0.6, 2.4), (0.68, 1.5), (0.42, 0.75), (0.2, 0.12), (0.05, -0.55), (0.1, -1.2), (0.0, -2.2)]
pts = chaikin([(cx + a, cy + b) for a, b in paso])
rio = LineString(pts)

# comprobaciones
lugares = {l['id']: l for l in d['lugares']}
plano = [Polygon(decod(e['p'], cx, cy)).buffer(0) for e in j['edificios'] if e['t'] in ('fabrica', 'silo', 'plaza', 'edificio', 'huerto')]
assert not rio.buffer(0.05).intersects(unary_union(plano)), 'el río pisa la fábrica o el campo'
verdes = [Polygon(decod(v, cx, cy)).buffer(0) for v in j['verdes']]
print('  zonas verdes que toca:', sum(rio.intersects(v) for v in verdes), '(el parque del centro, por la orilla)')
assert not rio.intersects(max(verdes, key=lambda v: v.area)), 'pisa el bosque de pistachos'
tierra = [altura(x, y) > 0 for x, y in pts]
corte = tierra.index(False) if False in tierra else None
assert corte and corte > len(tierra) // 2 and not any(tierra[corte:]), 'el río debe ir por tierra y acabar en el mar'
otros = unary_union([LineString([(x, y) for y, x in r['pts']]) for r in d['rios'] if len(r['pts']) > 1])
assert not rio.intersects(otros), 'cruza otro río'
# recortar en la costa de detalle (la que se ve de cerca, la del relieve a 0,5 km) y
# dejar 60 m dentro del agua para que la desembocadura se vea. De lejos el mapa suaviza
# la costa y el último tramo queda algo metido en el mar, como un estuario.
s_costa = next(s for s in np.arange(0, rio.length, 0.02) if altura(*rio.interpolate(s).coords[0]) <= 0)
fin = s_costa + 0.06
pts = [p for p in pts if rio.project(Point(p)) < fin] + [rio.interpolate(fin).coords[0]]
rio = LineString(pts)
print(f'  {rio.length:.1f} km hasta la costa')

d['rios'].append(dict(w=ANCHO, name=NOMBRE, pts=[[round(y, 3), round(x, 3)] for x, y in pts]))

# puentes donde lo cruza una carretera o el tren
vias = [(LineString([(p[1], p[0]) for p in r['pts']]), r['clase'], r['ref']) for r in d['carreteras'] if len(r['pts']) > 1]
for f in d['ferrocarril']:
    for t in f['tramos']:
        if t['tipo'] != 'tunel':
            vias.append((LineString([(p[1], p[0]) for p in t['pts']]), f['clase'], f['nombre']))
nuevos = []
for via, clase, ref in vias:
    g = via.intersection(rio)
    for p in ([g] if g.geom_type == 'Point' else list(getattr(g, 'geoms', []))):
        if p.geom_type != 'Point' or any(o['ref'] == ref and math.dist(o['p'], [p.y, p.x]) < 0.3 for o in nuevos):
            continue
        s = via.project(p)
        a, b = via.interpolate(max(0, s - 0.15)), via.interpolate(min(via.length, s + 0.15))
        nuevos.append(dict(p=[round(p.y, 3), round(p.x, 3)], ang=round(math.degrees(math.atan2(b.y - a.y, b.x - a.x)), 1),
                           clase=clase, ref=ref, w=ANCHO, rio=NOMBRE))
d['puentes'] += nuevos
print('  puentes:', ', '.join(f"{b['ref']} ({b['clase']})" for b in nuevos) or 'ninguno')

# cauce dentro del plano del pueblo (las calles pasan por encima: son los puentes)
R = j['radio'] + 2.5   # las parcelas del plano llegan más allá del radio
dentro = [(x, y) for x, y in pts if math.hypot(x - cx, y - cy) <= R]
j['cauces'].append(dict(w=ANCHO_CAUCE, p=cod(dentro, cx, cy), n=NOMBRE))
# parcelas de cultivo que quedan debajo del cauce, fuera
cauce = LineString(dentro).buffer(ANCHO_CAUCE / 2000 + 0.004)
quedan = [(p, k) for p, k in zip(j['parcelas'], j['cultivos']) if not Polygon(decod(p, cx, cy)).buffer(0).intersects(cauce)]
print(f'  parcelas de cultivo bajo el cauce, quitadas: {len(j["parcelas"]) - len(quedan)}')
j['parcelas'], j['cultivos'] = [p for p, _ in quedan], [k for _, k in quedan]
# árboles del bosque que caerían en el agua
antes = len(j['edificios'])
j['edificios'] = [e for e in j['edificios'] if not (e['t'] == 'arbol' and Polygon(decod(e['p'], cx, cy)).intersects(cauce))]
print(f'  árboles quitados del cauce: {antes - len(j["edificios"])}')

json.dump(j, open(F, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
