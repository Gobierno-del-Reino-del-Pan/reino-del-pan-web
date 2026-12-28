"""Retoques finales sobre src/pages/mapa/territorio.json.

- Puertos sobre la línea de costa (la misma, suavizada, que pintan los mosaicos).
- Pueblos con puerto a unos 800 m del mar.
Se ejecuta una sola vez sobre la salida de datos.py (parte de las posiciones originales).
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
d = json.load(open(T))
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

# 2) Huella real de cada capital: sus calles rasterizadas a 50 m y engordadas.
from skimage.draw import line as trazo
G = 0.05
huella = np.zeros((int(768 / G), int(1152 / G)), bool)
for c in d['ciudades']:
    f = os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')
    if not os.path.exists(f):
        continue
    j = json.load(open(f)); cy, cx = j['centro']
    for lista in j['calles'].values():
        for delta in lista:
            a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
            fil = ((768 - a[:, 1]) / G).astype(int); col = (a[:, 0] / G).astype(int)
            for i in range(len(a) - 1):
                rr, cc_ = trazo(fil[i], col[i], fil[i + 1], col[i + 1]); huella[rr, cc_] = True
huella = ndi.binary_closing(ndi.binary_dilation(huella, iterations=1), iterations=4)
huella = ndi.binary_fill_holes(huella)

def fuera_de_ciudad(linea):
    """Trozos de la línea fuera de la huella urbana (muestreo cada 50 m)."""
    n = max(2, int(linea.length / G))
    pts = [linea.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)]
    dentro = [huella[min(max(int((768 - y) / G), 0), huella.shape[0] - 1),
                     min(max(int(x / G), 0), huella.shape[1] - 1)] for x, y in pts]
    trozos, actual = [], []
    for p, den in zip(pts, dentro):
        if den:
            if len(actual) > 1: trozos.append(LineString(actual))
            actual = []
        else:
            actual.append(p)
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
d['carreteras'] = nuevas

# 4) Ferris: salen y llegan a los puertos nuevos.
puertos = [(l['position'][1], l['position'][0]) for l in d['lugares'] if l['kind'] == 'Puerto']
for ruta in d['rutas']:
    for idx in (0, -1):
        y, x = ruta['pts'][idx]
        px, py = min(puertos, key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)
        ruta['pts'][idx] = [round(py, 2), round(px, 2)]
    # fuera los vértices que quedan en tierra junto a los extremos
    medio = [p for p in ruta['pts'][1:-1]
             if not tierra[min(max(int((768 - p[0]) / K), 0), tierra.shape[0] - 1),
                           min(max(int(p[1] / K), 0), tierra.shape[1] - 1)]]
    ruta['pts'] = [ruta['pts'][0]] + medio + [ruta['pts'][-1]]

json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(nuevas), 'tramos de carretera')
