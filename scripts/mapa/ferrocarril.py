"""Red ferroviaria, túneles, viaductos y puentes.

Se ejecuta al final, después de infraestructuras.py, desde la carpeta de trabajo (con A.npy):
    python3 ferrocarril.py
- Las líneas buscan poca pendiente (más aún las de alta velocidad), huyen de la orilla y se
  apartan un poco de las carreteras para no ir dibujadas encima.
- Para cada línea se calcula una rasante suave: donde el terreno queda muy por encima va en
  túnel y donde queda muy por debajo, en viaducto.
- Puentes: cada cruce de una carretera o una vía con un río.
Coordenadas en km; los puntos se guardan como [y, x] igual que el resto del territorio.
"""
import json, os, math
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, MultiPoint, Point
from skimage.draw import line as trazo
from skimage.graph import route_through_array as ruta

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
d = json.load(open(T))
A = np.load('A.npy')  # 0,5 km por celda, altura en km
HK = 768
pend = np.hypot(*np.gradient(A * 1000, 500))
orilla = ndi.distance_transform_edt(A > 0) * 0.5

ocupada = np.zeros(A.shape, bool)
for r in d['carreteras']:
    for (y0, x0), (y1, x1) in zip(r['pts'], r['pts'][1:]):
        rr, cc = trazo(int((HK - y0) / 0.5), int(x0 / 0.5), int((HK - y1) / 0.5), int(x1 / 0.5))
        ok = (rr >= 0) & (rr < A.shape[0]) & (cc >= 0) & (cc < A.shape[1]); ocupada[rr[ok], cc[ok]] = True
cerca_via = ndi.distance_transform_edt(~ocupada) * 0.5

ciudades = {c['id']: c for c in d['ciudades']}
lugares = {l['id']: l for l in d['lugares']}
# En las capitales el tren termina en su estación principal.
ESTACION = {'pantopia': 'pantopia-11', 'pimbolandia': 'pimbolandia-6', 'vila-croissant': 'vila-croissant-4',
            'pretzelopolis': 'pretzelopolis-6', 'chinpan': 'chinpan-6', 'arepa': 'arepa-6'}

LINEAS = [
    ('AV', 'LAV Pantopía – Pimbolandia', ['pantopia', 'pimbolandia']),
    ('AV', 'LAV Pantopía – Vila-Croissant', ['pantopia', 'vila-croissant']),
    ('AV', 'LAV Pantopía – Pretzelópolis', ['pantopia', 'pretzelopolis']),
    ('FC', 'Línea de Levante', ['pretzelopolis', 'new-bagel', 'sant-panet', 'latveria', 'pimbolandia', 'torre-coca']),
    ('FC', 'Línea de Poniente', ['pretzelopolis', 'rye-harbor', 'vila-croissant', 'saint-brioche']),
    ('FC', 'Línea del Sur', ['vila-croissant', 'mendibollo', 'torrehogaza', 'puerto-candeal', 'alcala-masa', 'torre-coca']),
    ('FC', 'Línea Central', ['torrehogaza', 'pantopia', 'pumpernickel']),
    ('FC', 'Línea de Sin Gluten', ['mochimachi', 'yuzuhama', 'chinpan']),
    ('FC', 'Línea de Arepa', ['casabito', 'arepa', 'cachapa', 'puerto-fueguino']),
    ('FC', 'Ramal de Villa Chipa', ['villa-chipa', 'arepa']),
]

def parada(cid):
    if cid in ESTACION:
        y, x = lugares[ESTACION[cid]]['position']
    else:
        y, x = ciudades[cid]['position']
    return x, y

_tr, _tc = np.nonzero(A > 0)
def en_tierra(p):
    """Celda de tierra más cercana (las estaciones de costa pueden caer en una celda de mar)."""
    r, c = int((HK - p[1]) / 0.5), int(p[0] / 0.5)
    if A[r, c] > 0: return r, c
    i = np.argmin((_tr - r) ** 2 + (_tc - c) ** 2)
    return int(_tr[i]), int(_tc[i])

def tramo(p, q, clase):
    peso = 140 if clase == 'AV' else 70
    # Hasta un tope: por encima la vía prefiere el túnel a dar un rodeo enorme.
    coste = 1 + np.minimum(pend * peso, 12 if clase == 'AV' else 8)
    coste += np.where(orilla < 1, 4, 0) + np.where(cerca_via < 0.8, 12, np.where(cerca_via < 1.8, 3, 0))
    coste = np.where(A > 0, coste, 1e6)
    a = en_tierra(p); b = en_tierra(q)
    camino, total = ruta(coste, a, b, fully_connected=True, geometric=True)
    if total > 1e5:
        raise SystemExit(f'La vía cruza el mar: {p} → {q}')
    return [p] + [(c * 0.5, HK - r * 0.5) for r, c in camino[1:-1]] + [q]

def suavizar(q, tol, vueltas=3):
    q = list(LineString(q).simplify(tol).coords)
    for _ in range(vueltas):
        q = [q[0]] + [p for i in range(len(q) - 1) for p in (
            (0.75 * q[i][0] + 0.25 * q[i + 1][0], 0.75 * q[i][1] + 0.25 * q[i + 1][1]),
            (0.25 * q[i][0] + 0.75 * q[i + 1][0], 0.25 * q[i][1] + 0.75 * q[i + 1][1]))] + [q[-1]]
    return q

def altura(xs, ys):
    return ndi.map_coordinates(A, [(HK - np.asarray(ys)) / 0.5, np.asarray(xs) / 0.5], order=1) * 1000

def trozos(linea, clase):
    """Parte la línea en superficie, túnel y viaducto según su rasante."""
    paso = 0.1
    n = max(2, int(linea.length / paso))
    pts = np.array([linea.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)])
    terreno = altura(pts[:, 0], pts[:, 1])
    rasante = ndi.gaussian_filter1d(terreno, (3.0 if clase == 'AV' else 1.5) / paso, mode='nearest')
    dif = terreno - rasante
    tipo = np.where(dif > (30 if clase == 'AV' else 45), 'tunel', np.where(dif < -(22 if clase == 'AV' else 30), 'viaducto', 'superficie'))
    # sin trocitos sueltos: un túnel o viaducto de menos de 400 m se queda en superficie
    minimo = int(0.4 / paso)
    i = 0
    while i < len(tipo):
        j = i
        while j < len(tipo) and tipo[j] == tipo[i]: j += 1
        if tipo[i] != 'superficie' and j - i < minimo: tipo[i:j] = 'superficie'
        i = j
    salida, i = [], 0
    while i < len(tipo):
        j = i
        while j < len(tipo) and tipo[j] == tipo[i]: j += 1
        seg = pts[max(i - 1, 0):j + 1] if i else pts[i:j + 1]
        if len(seg) >= 2:
            salida.append(dict(tipo=str(tipo[i]), pts=[[round(y, 3), round(x, 3)] for x, y in LineString(seg).simplify(0.02).coords]))
        i = j
    return salida

ferrocarril = []
for clase, nombre, paradas in LINEAS:
    pos = [parada(c) for c in paradas]
    pts = []
    for p, q in zip(pos, pos[1:]):
        t = tramo(p, q, clase)
        pts += t if not pts else t[1:]
    linea = LineString(suavizar(pts, 1.2 if clase == 'AV' else 0.8))
    piezas = trozos(linea, clase)
    estaciones = [[round(y, 3), round(x, 3), c] for (x, y), c in zip(pos, paradas)]
    ferrocarril.append(dict(clase=clase, nombre=nombre, tramos=piezas, estaciones=estaciones))
    km_t = sum(LineString(p['pts']).length for p in piezas if p['tipo'] == 'tunel')
    km_v = sum(LineString(p['pts']).length for p in piezas if p['tipo'] == 'viaducto')
    print(f'{nombre}: {linea.length:.0f} km, túneles {km_t:.1f} km, viaductos {km_v:.1f} km')
d['ferrocarril'] = ferrocarril

# Puentes: cruces de carreteras y vías con ríos.
rios = [(LineString([(x, y) for y, x in r['pts']]), r['w']) for r in d['rios'] if len(r['pts']) > 1]
def cruces(pts, clase, ref):
    via = LineString([(x, y) for y, x in pts])
    out = []
    for rio, w in rios:
        if not via.intersects(rio): continue
        g = via.intersection(rio)
        puntos = [g] if g.geom_type == 'Point' else list(getattr(g, 'geoms', []))
        for p in puntos:
            if p.geom_type != 'Point': continue
            s = via.project(p)
            a = via.interpolate(max(0, s - 0.15)); b = via.interpolate(min(via.length, s + 0.15))
            ang = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
            out.append(dict(p=[round(p.y, 3), round(p.x, 3)], ang=round(ang, 1), clase=clase, ref=ref, w=round(w, 2)))
    return out

puentes = []
for r in d['carreteras']:
    puentes += cruces(r['pts'], r['clase'], r['ref'])
for f in ferrocarril:
    for t in f['tramos']:
        if t['tipo'] != 'tunel':
            puentes += cruces(t['pts'], f['clase'], f['nombre'])
# dos cruces casi en el mismo sitio de la misma vía: uno
limpios = []
for b in puentes:
    if not any(o['ref'] == b['ref'] and math.dist(o['p'], b['p']) < 0.3 for o in limpios):
        limpios.append(b)
d['puentes'] = limpios
print(len(limpios), 'puentes')
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
