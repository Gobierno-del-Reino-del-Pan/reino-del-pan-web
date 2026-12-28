"""Retoques finales sobre src/pages/mapa/territorio.json.

- Puertos sobre la línea de costa (la misma, suavizada, que pintan los mosaicos).
- Pueblos con puerto a unos 800 m del mar.
Uso: python3 ajustes.py territorio_base.json (se puede repetir: siempre parte de la base).
- Carreteras que llegan hasta su pueblo y entran hasta el borde de cada capital.
- Rutas de ferri que salen de su puerto.
Se ejecuta desde scripts/mapa, después de datos.py y urbano.py.
"""
import json, math, os, numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString
from base import *

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
import sys
# Base: el territorio tal como lo dejó la composición inicial (commit 66a39a7).
BASE = sys.argv[1] if len(sys.argv) > 1 else 'territorio_base.json'
d = json.load(open(BASE))
A = np.load('A.npy')
K = 0.25  # km por píxel de los mosaicos
campo = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)
tierra = campo > 0.5
costa = tierra & ~ndi.binary_erosion(tierra)
cr, cc = np.nonzero(costa)
costa_km = np.column_stack([cc * K, 768 - cr * K])
dist_mar = ndi.distance_transform_edt(tierra) * K

def en_costa(x, y):
    i = np.argmin((costa_km[:, 0] - x) ** 2 + (costa_km[:, 1] - y) ** 2)
    return float(costa_km[i, 0]), float(costa_km[i, 1])

def tierra_adentro(x, y, metros):
    """Punto de tierra a `metros` del mar, el más cercano a (x, y)."""
    r0, c0 = int((768 - y) / K), int(x / K); n = 24
    sub = dist_mar[r0 - n:r0 + n + 1, c0 - n:c0 + n + 1]
    rr, cc_ = np.mgrid[-n:n + 1, -n:n + 1]
    coste = np.abs(sub - metros / 1000) * 4 + np.hypot(rr, cc_) * K + np.where(sub > 0, 0, 99)
    i = np.unravel_index(np.argmin(coste), coste.shape)
    return (c0 + i[1] - n) * K, 768 - (r0 + i[0] - n) * K

ciudades = {c['id']: c for c in d['ciudades']}
lugares = {l['id']: l for l in d['lugares']}
antes = {k: tuple(c['position']) for k, c in ciudades.items()}

# 1) Puertos en la costa; su pueblo justo detrás.
for l in d['lugares']:
    if l['kind'] != 'Puerto' and not l['name'].startswith('Muelle'):
        continue
    y, x = l['position']
    cid = l['id'].removeprefix('puerto-')
    c = ciudades.get(cid)
    if c and not c.get('capital'):
        # el pueblo se acerca al mar y el puerto queda delante de él
        cy, cx = c['position']
        px, py = en_costa(cx, cy)
        tx, ty = tierra_adentro(px, py, 800)
        c['position'] = [round(ty, 2), round(tx, 2)]
        x, y = px, py
    else:
        x, y = en_costa(x, y)
    l['position'] = [round(y, 2), round(x, 2)]

# 1b) Municipios añadidos a mano: (id, nombre, región, x, y aproximados en la costa).
NUEVOS = [('latveria', 'Latveria', 'pimbo', 655.9, 433.1),
          ('el-pistachar', 'El Pistachar', 'baguette', 290.6, 255.6)]
for cid, nombre, region, x, y in NUEVOS:
    if cid in ciudades:
        continue
    px, py = en_costa(x, y)
    tx, ty = tierra_adentro(px, py, 900)
    c = dict(id=cid, name=nombre, region=region, capital=False, size=1, coastal=True,
             position=[round(ty, 2), round(tx, 2)])
    d['ciudades'].append(c); ciudades[cid] = c; antes[cid] = tuple(c['position'])

# 2) Huella real de cada capital: sus calles rasterizadas a 50 m y engordadas.
from skimage.draw import line as trazo
G = 0.05
huella = np.zeros((int(768 / G), int(1152 / G)), bool)
mayor = np.zeros_like(huella)
vert_mayor = []
vert_todas = []
PRINCIPALES = ('motorway', 'trunk', 'primary')
for c in d['ciudades']:
    f = os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')
    # solo las capitales: los municipios también tienen plano (pueblos.py), pero sus
    # carreteras los atraviesan enteras, sin cortarse al entrar
    if not c.get('capital') or not os.path.exists(f):
        continue
    j = json.load(open(f)); cy, cx = j['centro']
    for clase, lista in j['calles'].items():
        for delta in lista:
            a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
            fil = ((768 - a[:, 1]) / G).astype(int); col = (a[:, 0] / G).astype(int)
            vert_todas.append(a)
            if clase in PRINCIPALES: vert_mayor.append(a)
            for i in range(len(a) - 1):
                rr, cc_ = trazo(fil[i], col[i], fil[i + 1], col[i + 1]); huella[rr, cc_] = True
                if clase in PRINCIPALES: mayor[rr, cc_] = True
huella = ndi.binary_closing(ndi.binary_dilation(huella, iterations=1), iterations=4)
huella = ndi.binary_fill_holes(huella)
cerca_mayor = ndi.binary_dilation(mayor, iterations=2)  # a 100 m de una vía principal
from scipy.spatial import cKDTree
arbol_mayor = cKDTree(np.vstack(vert_mayor))
arbol_todas = cKDTree(np.vstack(vert_todas))
def celda(x, y):
    return (min(max(int((768 - y) / G), 0), huella.shape[0] - 1), min(max(int(x / G), 0), huella.shape[1] - 1))

def fuera_de_ciudad(linea):
    """Trozos de la carretera fuera de las capitales. Al entrar en una, la
    carretera sigue por dentro hasta enlazar con la primera vía principal
    real (autovía, vía rápida o avenida) y termina exactamente sobre ella."""
    n = max(2, int(linea.length / G))
    pts = [linea.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]
    dentro = [huella[celda(x, y)] for x, y in pts]
    enlace = [cerca_mayor[celda(x, y)] for x, y in pts]
    MAX = int(4 / G)  # como mucho 4 km de entrada
    def entrar(desde, paso):
        """Desde el primer punto dentro, avanza hasta enlazar; da el índice y el vértice."""
        j = desde
        for _ in range(MAX):
            if not (0 <= j < len(pts)) or not dentro[j]: break
            if enlace[j]:
                _, k = arbol_mayor.query(pts[j]); return j, tuple(arbol_mayor.data[k])
            j += paso
        return None, None
    trozos, actual, i = [], [], 0
    while i < len(pts):
        if not dentro[i]:
            if not actual and i > 0 and dentro[i - 1]:
                # salida de una ciudad: el trozo empieza en el enlace hacia atrás
                j, v = entrar(i - 1, -1)
                if v: actual.append(v)
            actual.append(pts[i]); i += 1; continue
        # entrada en una ciudad
        if actual:
            j, v = entrar(i, 1)
            if v:
                actual.extend(pts[i:j]); actual.append(v)
            trozos.append(LineString(actual)) if len(actual) > 1 else None
            actual = []
        while i < len(pts) and dentro[i]: i += 1
    if len(actual) > 1: trozos.append(LineString(actual))
    return [t.simplify(0.02) for t in trozos]

# 3) Carreteras: originales, recortadas por la huella y unidas a su pueblo.
orig = json.load(open('carreteras.json'))
pueblos = [c for c in d['ciudades'] if not c.get('capital')]
nuevas = []
for r in orig:
    pts = [(x, y) for y, x in r['pts']]
    # los extremos que acababan en un pueblo movido le siguen
    for idx in (0, -1):
        px, py = pts[idx]
        for c in pueblos:
            oy, ox = antes[c['id']]
            if math.hypot(px - ox, py - oy) < 4.5:
                ny, nx = c['position']
                # quita el final viejo que pasaba de largo y llega recto al pueblo
                cerca = lambda q: math.hypot(q[0] - nx, q[1] - ny) < 1.5
                if idx == 0:
                    while len(pts) > 2 and cerca(pts[0]): pts.pop(0)
                    pts.insert(0, (nx, ny))
                else:
                    while len(pts) > 2 and cerca(pts[-1]): pts.pop()
                    pts.append((nx, ny))
                break
    linea = LineString(pts)
    trozos = [linea] if r['clase'] == 'M' else [g for g in fuera_de_ciudad(linea) if g.length >= 0.3]
    for g in trozos:
        nuevas.append(dict(clase=r['clase'], ref=r['ref'],
                           pts=[[round(y, 3), round(x, 3)] for x, y in g.coords]))
# 3b) Vías nuevas trazadas por el terreno (malla de 0,5 km): evitan pendientes y
# la orilla, y al llegar a una capital acaban en una de sus avenidas principales.
from skimage.graph import route_through_array as ruta
pend = np.hypot(*np.gradient(A * 1000, 500))  # desnivel por metro
orilla = ndi.distance_transform_edt(A > 0) * 0.5  # km hasta el mar
NUEVAS_VIAS = [('AP', 'AP-7', ['sant-panet', 'latveria', 'pimbolandia', 'torre-coca', 'puerto-candeal']),
               ('SA', 'SA-11', ['el-pistachar', 'torrehogaza']),
               ('N4', 'N4-53', ['el-pistachar', 'mendibollo'])]

# Celdas ocupadas por las carreteras que ya existen: las vías nuevas no van pegadas a ellas.
ocupada = np.zeros(A.shape, bool)
for r in nuevas:
    for (y0, x0), (y1, x1) in zip(r['pts'], r['pts'][1:]):
        rr, cc_ = trazo(int((768 - y0) / 0.5), int(x0 / 0.5), int((768 - y1) / 0.5), int(x1 / 0.5))
        ok = (rr >= 0) & (rr < A.shape[0]) & (cc_ >= 0) & (cc_ < A.shape[1]); ocupada[rr[ok], cc_[ok]] = True
cerca_via = ndi.distance_transform_edt(~ocupada) * 0.5  # km hasta la carretera más cercana
COSTERAS = {'AP-7'}

def tramo(p, q, peso, costera=False):
    coste = 1 + pend * peso + np.where(orilla < 1.5, 3, 0)
    if costera:  # prefiere la franja de 1,5 a 5 km del mar y se aparta de otras vías
        coste = coste * np.where(orilla < 5, 0.6, 1.4) + np.where(cerca_via < 2, 2.5, 0)
    coste = np.where(A > 0, coste, 1e6)
    a = (int((768 - p[1]) / 0.5), int(p[0] / 0.5)); b = (int((768 - q[1]) / 0.5), int(q[0] / 0.5))
    camino, _ = ruta(coste, a, b, fully_connected=True, geometric=True)
    return [p] + [(c_ * 0.5, 768 - r_ * 0.5) for r_, c_ in camino[1:-1]] + [q]

def suavizar(q, tol):
    q = list(LineString(q).simplify(tol).coords)
    for _ in range(3):
        q = [q[0]] + [p for i in range(len(q) - 1) for p in (
            (0.75 * q[i][0] + 0.25 * q[i + 1][0], 0.75 * q[i][1] + 0.25 * q[i + 1][1]),
            (0.25 * q[i][0] + 0.75 * q[i + 1][0], 0.25 * q[i][1] + 0.75 * q[i + 1][1]))] + [q[-1]]
    return q

for clase, ref, paradas in NUEVAS_VIAS:
    pos = [(ciudades[c]['position'][1], ciudades[c]['position'][0]) for c in paradas]
    pts = []
    for p, q in zip(pos, pos[1:]):
        t = tramo(p, q, 25 if clase in ('AP', 'SV', 'N4') else 40, ref in COSTERAS)
        pts += t if not pts else t[1:]
    linea = LineString(suavizar(pts, 0.8))
    for g in fuera_de_ciudad(linea):
        if g.length >= 0.3:
            nuevas.append(dict(clase=clase, ref=ref, pts=[[round(y, 3), round(x, 3)] for x, y in g.coords]))
    print(ref, ' → '.join(paradas), round(linea.length, 1), 'km')
d['carreteras'] = nuevas

# 4) Ferris: rumbo calculado por el agua (malla de 0,5 km) entre los dos puertos.
from skimage.graph import route_through_array
agua = ~ndi.binary_dilation(tierra[::2, ::2], iterations=1)  # 0,5 km, con margen
coste = np.where(agua, 1.0, 1e6) + np.where(agua & ~ndi.binary_erosion(agua, iterations=3), 2.0, 0)
def a_celda05(x, y): return int((768 - y) / 0.5), int(x / 0.5)
_SUAVE = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)
def en_tierra_suave(x, y):
    """La misma tierra que se ve en el mapa (máscara suavizada a 0,25 km)."""
    return ndi.map_coordinates(_SUAVE, [[(768 - y) / 0.25], [x / 0.25]], order=1)[0] > 0.5
def agua_cerca(x, y):
    r0, c0 = a_celda05(x, y)
    rr, cc_ = np.nonzero(agua[r0 - 12:r0 + 13, c0 - 12:c0 + 13])
    i = np.argmin((rr - 12) ** 2 + (cc_ - 12) ** 2); return r0 - 12 + rr[i], c0 - 12 + cc_[i]
def chaikin(p, n):
    p = np.array(p, float)
    for _ in range(n):
        q = 0.75 * p[:-1] + 0.25 * p[1:]; r = 0.25 * p[:-1] + 0.75 * p[1:]
        p = np.vstack([p[:1], np.column_stack([q, r]).reshape(-1, 2), p[-1:]])
    return p
puertos = [(l['position'][1], l['position'][0]) for l in d['lugares'] if l['kind'] == 'Puerto']
for ruta in d['rutas']:
    ext = []
    for idx in (0, -1):
        y, x = ruta['pts'][idx]
        ext.append(min(puertos, key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2))
    (ax, ay), (bx, by) = ext
    camino, _ = route_through_array(coste, agua_cerca(ax, ay), agua_cerca(bx, by), fully_connected=True, geometric=True)
    bruto = [(c * 0.5, 768 - r * 0.5) for r, c in camino]
    # se simplifica y suaviza lo más que se pueda sin que el barco corte ningún cabo:
    # si algún punto (lejos de los puertos) cae en tierra, se prueba con menos tolerancia
    for tol in (1.0, 0.5, 0.25, 0.1, 0.0):
        medio = list(LineString(bruto).simplify(tol).coords) if tol else bruto
        linea = LineString(chaikin([(ax, ay)] + medio + [(bx, by)], 3)).simplify(0.05)
        n = max(2, int(linea.length / 0.1))
        muestras = [linea.interpolate(i / n, normalized=True) for i in range(n + 1)]
        en_tierra = [p for i, p in enumerate(muestras) if 15 < i < n - 15 and en_tierra_suave(p.x, p.y)]
        if not en_tierra: break
    ruta['pts'] = [[round(y, 2), round(x, 2)] for x, y in linea.coords]

# 5) Lugares: los de las capitales sobre su trama urbana; los naturales, en tierra.
URBANOS = ('Monumento', 'Plaza', 'Estación', 'Hospital', 'Parque urbano', 'Instituciones', 'Estadio')
for l in d['lugares']:
    y, x = l['position']
    if l['kind'] in ('Puerto', 'Aeropuerto', 'Aeródromo'):
        continue
    r, c = int((768 - y) / K), int(x / K)
    en_tierra = tierra[min(max(r, 0), tierra.shape[0] - 1), min(max(c, 0), tierra.shape[1] - 1)]
    if 'lago' in l['kind'].lower():
        continue  # está en un lago interior a propósito
    urbano = l['kind'].startswith(URBANOS)
    if en_tierra and (not urbano or huella[celda(x, y)]):
        continue
    dist, k = arbol_todas.query((x, y))
    if urbano and dist < 8:  # sobre la calle más cercana de su capital
        nx, ny = arbol_todas.data[k]
    elif not en_tierra:
        nx, ny = tierra_adentro(*en_costa(x, y), 600)
    else:
        continue
    l['position'] = [round(float(ny), 3), round(float(nx), 3)]

# 6) Rótulos del mar en aguas abiertas, lejos de nombres de la costa.
MARES = {'Océano Paniense': [300, 70], 'Estrecho de Arroz': [452, 742]}
for m_ in d['mares']:
    if m_['name'] in MARES: m_['position'] = MARES[m_['name']]

json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(nuevas), 'tramos de carretera')
