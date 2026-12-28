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

# Espacios que el tren no debe cruzar: lagos (prohibidos) y espacios naturales (muy caros).
from skimage.draw import polygon as relleno_poligono, disk
protegido = np.zeros(A.shape)
for lago in d['lagos']:
    ys, xs = zip(*lago)
    rr, cc = relleno_poligono((HK - np.array(ys)) / 0.5, np.array(xs) / 0.5, A.shape)
    m = np.zeros(A.shape, bool); m[rr, cc] = True
    protegido[ndi.binary_dilation(m, iterations=2)] = 3000
RADIO_NATURAL = {'Parque nacional': 9, 'Reserva natural': 5, 'Reserva natural · lago': 5, 'Parque natural': 6}
for l in d['lugares']:
    if l['kind'] in RADIO_NATURAL:
        y, x = l['position']
        # 1,5 km de margen: el suavizado de la curva no debe meterse dentro
        rr, cc = disk(((HK - y) / 0.5, x / 0.5), (RADIO_NATURAL[l['kind']] + 1.5) / 0.5, shape=A.shape)
        protegido[rr, cc] = np.maximum(protegido[rr, cc], 400)

# ——— Entrada a las capitales: un corredor fino (50 m) por autovías y avenidas hasta la estación ———
CIUDADES_DIR = os.path.join(RAIZ, 'public/mapa/ciudades')
GF = 0.05
def _decod(delta):
    return np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000
_finos = {}
def malla_fina(cid):
    """Coste a 50 m dentro del círculo de la capital: barato por las vías rápidas y avenidas,
    caro por el tejido urbano y prohibido en parques, plazas y agua."""
    if cid in _finos: return _finos[cid]
    j = json.load(open(os.path.join(CIUDADES_DIR, cid + '.json')))
    cy, cx = j['centro']; R = j.get('radio', 9)
    n = int(2 * (R + 1) / GF)
    x0, y1 = cx - (R + 1), cy + (R + 1)
    def rc(xs, ys): return (y1 - ys) / GF, (xs - x0) / GF
    coste = np.ones((n, n))
    urbano = np.zeros((n, n), bool)
    def lineas(lista, valor=None, marca=None):
        for delta in lista:
            a = _decod(delta); r, c = rc(a[:, 0] + cx, a[:, 1] + cy)
            for i in range(len(a) - 1):
                rr, cc = trazo(int(r[i]), int(c[i]), int(r[i + 1]), int(c[i + 1]))
                ok = (rr >= 0) & (rr < n) & (cc >= 0) & (cc < n)
                if marca is not None: marca[rr[ok], cc[ok]] = True
                if valor is not None: coste[rr[ok], cc[ok]] = np.minimum(coste[rr[ok], cc[ok]], valor)
    def poligonos(lista, valor):
        for delta in lista:
            a = _decod(delta); r, c = rc(a[:, 0] + cx, a[:, 1] + cy)
            rr, cc = relleno_poligono(r, c, (n, n)); coste[rr, cc] = valor
    for lista in j['calles'].values(): lineas(lista, marca=urbano)
    urbano = ndi.binary_closing(ndi.binary_dilation(urbano, iterations=2), iterations=3)
    coste[urbano] = 4.0
    poligonos(j.get('zonas', {}).get('industrial', []), 1.6)
    for clase, v in (('motorway', 0.35), ('trunk', 0.35), ('primary', 0.8)):
        lineas(j['calles'].get(clase, []) + j.get('vias', {}).get(clase, []), valor=v)
    for clave in ('verdes', 'plazas', 'agua'):
        poligonos(j.get(clave, []), 1e5)
    # espacios naturales: igual de caros que fuera de la ciudad
    for l in d['lugares']:
        if l['kind'] in RADIO_NATURAL:
            ly, lx = l['position']
            rr, cc = disk(((y1 - ly) / GF, (lx - x0) / GF), RADIO_NATURAL[l['kind']] / GF, shape=(n, n))
            coste[rr, cc] = np.maximum(coste[rr, cc], 400)
    # el mar también fuera
    yy, xx = np.mgrid[0:n, 0:n]
    mar = ndi.map_coordinates(A, [(HK - (y1 - yy * GF)) / 0.5, (x0 + xx * GF) / 0.5], order=1) <= 0
    coste[mar] = 1e5
    _finos[cid] = (coste, x0, y1, n, cx, cy, R)
    return _finos[cid]

def entrada(cid, camino_km, estacion, desde_inicio):
    """Sustituye la parte del camino dentro de la capital por el corredor fino.
    camino_km va de la capital hacia fuera si desde_inicio; si no, al revés."""
    coste, x0, y1, n, cx, cy, R = malla_fina(cid)
    pts = camino_km if desde_inicio else camino_km[::-1]
    k = next((i for i, (x, y) in enumerate(pts) if math.hypot(x - cx, y - cy) > R * 0.85), len(pts) - 1)
    ex, ey = pts[k]
    a = (int((y1 - estacion[1]) / GF), int((estacion[0] - x0) / GF))
    b = (min(n - 1, max(0, int((y1 - ey) / GF))), min(n - 1, max(0, int((ex - x0) / GF))))
    camino, _ = ruta(coste, a, b, fully_connected=True, geometric=True)
    fino = [(x0 + c * GF, y1 - r * GF) for r, c in camino]
    fino = list(LineString(fino).simplify(0.015).coords)
    fino = [estacion] + fino[1:]
    resto = pts[k + 1:]
    junto = fino + list(resto)
    return junto if desde_inicio else junto[::-1], len(fino)

def tramo(p, q, clase):
    peso = 140 if clase == 'AV' else 70
    # Hasta un tope: por encima la vía prefiere el túnel a dar un rodeo enorme.
    coste = 1 + np.minimum(pend * peso, 12 if clase == 'AV' else 8)
    coste += np.where(orilla < 1, 4, 0) + np.where(cerca_via < 0.8, 12, np.where(cerca_via < 1.8, 3, 0))
    coste = np.maximum(coste, protegido)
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
    for (p, cp), (q, cq) in zip(zip(pos, paradas), zip(pos[1:], paradas[1:])):
        t = suavizar(tramo(p, q, clase), 1.2 if clase == 'AV' else 0.8)
        # dentro de las capitales, el corredor fino hasta la estación
        if cp in ESTACION: t, _ = entrada(cp, t, p, True)
        if cq in ESTACION: t, _ = entrada(cq, t, q, False)
        pts += t if not pts else t[1:]
    linea = LineString(suavizar(pts, 0.01, vueltas=1))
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
