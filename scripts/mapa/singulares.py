"""Edificios singulares y cauces urbanos de las capitales.

Se ejecuta desde la carpeta de trabajo (con A.npy), al final de todo (después de pueblos.py):
    python3 singulares.py
- `edificios`: la planta de cada lugar señalado de la ciudad (estadio con su campo, hospital en
  peine, estación con su marquesina alineada con la vía, palacios con patio, catedrales en cruz,
  torres, fuentes, anfiteatro, teatro...). Se orienta con la calle más cercana y se aparta de las
  avenidas si cae encima.
- `cauces`: los ríos del territorio se cortaban al llegar a la ciudad; ahora siguen por dentro
  hasta el mar o hasta juntarse con otro río, buscando el fondo del valle, los parques y el agua
  que ya hay, y cruzando las avenidas en vez de ir por ellas.
"""
import json, math, os
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity
from shapely.strtree import STRtree
from skimage.graph import MCP_Geometric
from skimage.draw import polygon as rellenar_poli, line as trazar_linea

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
DIR = os.path.join(RAIZ, 'public/mapa/ciudades')
d = json.load(open(T))
A = np.load('A.npy')
HK = 768
CAMPO = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)

def cod(pts, cx, cy):
    q = np.round((np.asarray(pts) - [cx, cy]) * 1000).astype(int)
    return np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()

def decod(delta, cx, cy):
    return np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]

# ---------------------------------------------------------------- edificios
ESCALA = 1.6
def rect(w, h, x0=0, y0=0):
    return Polygon([(x0 - w, y0 - h), (x0 + w, y0 - h), (x0 + w, y0 + h), (x0 - w, y0 + h)])

def elipse(a, b, n=40):
    return Polygon([(a * math.cos(t), b * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)])

def forma(nombre, tipo):
    """Planta en metros, con el eje largo según x. Devuelve [(clase, polígono)]."""
    n = nombre.lower()
    if tipo.startswith('Estadio'):
        return [('grada', elipse(118, 96).difference(rect(56, 38))), ('campo', rect(52, 34))]
    if tipo == 'Hospital':
        g = unary_union([rect(80, 18)] + [rect(14, 45, x, 40) for x in (-60, -20, 20, 60)] + [rect(30, 22, 0, -36)])
        return [('hospital', g)]
    if tipo == 'Estación':
        return [('anden', rect(170, 34)), ('edificio', rect(60, 16, 0, -48))]
    if tipo.startswith('Instituciones'):
        return [('edificio', rect(70, 50).difference(rect(38, 22)))]
    if 'catedral' in n or 'templo' in n:
        return [('templo', unary_union([rect(55, 13), rect(13, 34, 22, 0), Point(-55, 0).buffer(13)]))]
    if 'anfiteatro' in n:
        return [('edificio', elipse(78, 62).difference(elipse(42, 28)))]
    if 'teatro' in n:
        return [('edificio', unary_union([rect(40, 28), Point(40, 0).buffer(28)]))]
    if 'fuente' in n:
        return [('plaza', Point(0, 0).buffer(38)), ('agua', Point(0, 0).buffer(13))]
    if 'obelisco' in n:
        return [('plaza', Point(0, 0).buffer(30)), ('edificio', rect(5, 5))]
    if 'torre' in n:
        return [('plaza', rect(30, 30)), ('edificio', rect(11, 11))]
    if 'puerta' in n:
        return [('edificio', unary_union([rect(8, 16, -14, 0), rect(8, 16, 14, 0), rect(22, 5)]))]
    if 'puente' in n:
        return []
    return [('edificio', rect(30, 22))]

def rumbo_calle(arbol, lineas, p):
    cand = arbol.query(p.buffer(0.3))
    if not len(cand): return 0.0
    L = min((lineas[i] for i in cand), key=lambda L: L.distance(p))
    s = L.project(p); a = L.interpolate(max(0, s - 0.05)); b = L.interpolate(min(L.length, s + 0.05))
    return math.atan2(b.y - a.y, b.x - a.x)

def rumbo_tren(p):
    mejor = (9, 0.0)
    for f in d['ferrocarril']:
        for t in f['tramos']:
            L = LineString([(x, y) for y, x in t['pts']])
            dd = L.distance(p)
            if dd < mejor[0]:
                s = L.project(p); a = L.interpolate(max(0, s - 0.2)); b = L.interpolate(min(L.length, s + 0.2))
                mejor = (dd, math.atan2(b.y - a.y, b.x - a.x))
    return mejor[1]

MOVIDOS = {}
POS = {}
def edificios(j, cx, cy):
    grandes, todas = [], []
    for k, lista in j['calles'].items():
        for delta in lista:
            a = decod(delta, cx, cy)
            if len(a) < 2: continue
            L = LineString(a); todas.append(L)
            if k in ('motorway', 'trunk', 'primary'): grandes.append(L)
    arbol_t, arbol_g = STRtree(todas), STRtree(grandes)
    out, hechos = [], []
    for l in j.get('lugares', []):
        if l['kind'] in ('Plaza', 'Parque urbano', 'Puerto'): continue
        partes = forma(l['name'], l['kind'])
        if not partes: continue
        # la posición buena es la del territorio (la de la estación es donde para el tren)
        if l['name'] in POS:
            l['y'], l['x'] = POS[l['name']]
        p = Point(l['x'], l['y'])
        ang = rumbo_tren(p) if l['kind'] == 'Estación' else rumbo_calle(arbol_t, todas, p)
        def colocar(dx, dy):
            res = []
            for clase, g in partes:
                g = affinity.rotate(g, ang, origin=(0, 0), use_radians=True)
                # algo más grande que en la realidad, como en los mapas impresos: si no, a zoom
                # máximo un estadio mide 40 px y queda bajo su icono
                g = affinity.scale(g, 0.001 * ESCALA, 0.001 * ESCALA, origin=(0, 0))
                res.append((clase, affinity.translate(g, p.x + dx, p.y + dy)))
            return res
        # si pisa una avenida o una autovía, se aparta en perpendicular (la estación no: va sobre la vía)
        mejor = colocar(0, 0)
        if l['kind'] != 'Estación':
            # de más cerca a más lejos, en cualquier dirección, hasta medio kilómetro
            pasos = sorted(((dx, dy) for dx in np.arange(-0.5, 0.51, 0.04) for dy in np.arange(-0.5, 0.51, 0.04)
                            if math.hypot(dx, dy) <= 0.5), key=lambda q: math.hypot(*q))
            for dx, dy in pasos:
                cand = colocar(dx, dy)
                huella = unary_union([g for _, g in cand])
                pisa = len(arbol_g.query(huella.buffer(0.008), predicate='intersects'))
                # dentro del tejido urbano: cada esquina a menos de 150 m de alguna calle (no en el mar)
                fuera = any(not len(arbol_t.query(Point(q).buffer(0.15), predicate='intersects'))
                            for q in huella.convex_hull.exterior.coords)
                fuera = fuera or any(ndi.map_coordinates(CAMPO, [[(HK - q[1]) / 0.25], [q[0] / 0.25]], order=1)[0] < 0.5
                                     for q in huella.convex_hull.exterior.coords)
                choca = any(huella.intersects(h) for h in hechos)
                if not pisa and not choca and not fuera:
                    mejor = cand
                    if math.hypot(dx, dy) > 0.03:
                        # el icono se va con el edificio
                        l['x'] = round(p.x + dx, 3); l['y'] = round(p.y + dy, 3)
                        MOVIDOS[l['name']] = [l['y'], l['x']]
                    break
        hechos.append(unary_union([g for _, g in mejor]))
        for clase, g in mejor:
            for q in (g.geoms if isinstance(g, MultiPolygon) else [g]):
                out.append(dict(t=clase, p=cod(q.exterior.coords, cx, cy),
                                h=[cod(i.coords, cx, cy) for i in q.interiors]))
    return out

# ---------------------------------------------------------------- cauces
PASO = 0.05
def cauces(j, c):
    cy, cx = c['position']; R = j['radio']
    n = int(2 * R / PASO) + 1
    x0, y0 = cx - R, cy - R
    def celda(x, y): return int(round((y - y0) / PASO)), int(round((x - x0) / PASO))
    def punto(r, k): return (x0 + k * PASO, y0 + r * PASO)
    ys = y0 + np.arange(n) * PASO; xs = x0 + np.arange(n) * PASO
    YY, XX = np.meshgrid(ys, xs, indexing='ij')
    mar = ndi.map_coordinates(CAMPO, [(HK - YY) / 0.25, XX / 0.25], order=1) < 0.5
    alt = ndi.map_coordinates(A, [(HK - YY) / 0.5, XX / 0.5], order=1)
    alt = ndi.gaussian_filter(alt, 3)
    rel = (alt - alt[~mar].min()) / max(1e-6, np.ptp(alt[~mar])) if (~mar).any() else alt * 0
    coste = 1 + 6 * rel
    def quemar(lista, valor, ancho=0, poligono=False):
        for delta in lista:
            a = decod(delta, cx, cy)
            rc = np.array([celda(x, y) for x, y in a])
            if poligono and len(rc) >= 3:
                rr, kk = rellenar_poli(rc[:, 0], rc[:, 1], (n, n)); coste[rr, kk] = np.minimum(coste[rr, kk], valor) if valor < 1 else np.maximum(coste[rr, kk], valor)
            else:
                for (r1, k1), (r2, k2) in zip(rc[:-1], rc[1:]):
                    rr, kk = trazar_linea(r1, k1, r2, k2)
                    ok = (rr >= 0) & (rr < n) & (kk >= 0) & (kk < n)
                    coste[rr[ok], kk[ok]] = np.maximum(coste[rr[ok], kk[ok]], valor)
    # ir por las avenidas cuesta: el río las cruza, no las sigue
    for k, v in (('motorway', 30), ('trunk', 30), ('primary', 12), ('secondary', 6)):
        quemar(j['calles'].get(k, []), v)
    quemar(j.get('verdes', []), 0.5, poligono=True)
    quemar(j.get('agua', []), 0.25, poligono=True)
    coste[mar] = 0.2
    extremos = []
    for r in d['rios']:
        for e in (r['pts'][0], r['pts'][-1]):
            dd = math.dist(e, [cy, cx])
            if dd < R - 0.3:
                extremos.append((e, r['w']))
    if not extremos: return []
    destino = np.zeros((n, n), bool)
    if mar.any(): destino |= mar
    else:
        # ciudad de interior: el extremo más bajo es por donde sale el agua
        bajo = min(extremos, key=lambda e: alt[celda(e[0][1], e[0][0])])
        destino[celda(bajo[0][1], bajo[0][0])] = True
    out = []
    for e, w in sorted(extremos, key=lambda e: -e[1]):
        r0, k0 = celda(e[1], e[0])
        if destino[r0, k0]: continue
        m = MCP_Geometric(np.where(destino, 0.01, coste))
        m.find_costs([tuple(x) for x in np.argwhere(destino)])
        ruta = m.traceback((r0, k0))
        pts = [punto(r, k) for r, k in ruta]
        # hasta tocar el mar o el cauce anterior
        L = LineString(pts).simplify(0.02)
        q = list(L.coords)
        for _ in range(2):  # suavizado de Chaikin
            q = [q[0]] + [p for a, b in zip(q[:-1], q[1:]) for p in ((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))] + [q[-1]]
        if LineString(q).length < 0.2: continue
        out.append(dict(w=round(w * 12), p=cod(q, cx, cy)))
        for r, k in ruta: destino[r, k] = True
    return out

for c in d['ciudades']:
    if not c['capital']: continue
    MOVIDOS.clear()
    POS.clear()
    POS.update({l['name']: l['position'] for l in d['lugares'] if l['id'].startswith(c['id'] + '-')})
    f = os.path.join(DIR, c['id'] + '.json')
    j = json.load(open(f))
    cy, cx = c['position']
    j['edificios'] = edificios(j, cx, cy)
    j['cauces'] = cauces(j, c)
    json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    for l in d['lugares']:
        if l['id'].startswith(c['id'] + '-') and l['name'] in MOVIDOS:
            l['position'] = MOVIDOS[l['name']]; print('  icono movido:', l['name'])
    print(c['id'], len(j['edificios']), 'piezas de edificios,', len(j['cauces']), 'cauces',
          [round(LineString(decod(x['p'], cx, cy)).length, 1) for x in j['cauces']])
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
