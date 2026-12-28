"""Provincias de cada región y nombres de las vías que dependen de ellas.

Se ejecuta después de ajustes.py, desde la carpeta de trabajo (con A.npy):
    python3 provincias.py
Cada provincia crece desde su capital por el terreno: cruzar sierras y ríos cuesta
más, así que los límites tienden a seguirlos. Luego:
  · regionales (CL)  → código de la región + número  (CL-14 en Pimbo → RP-14)
  · provinciales (SA) → código de la provincia + número
  · corredores (M)    → dos letras de la capital + 30  (Pantopía → PN-30)
"""
import json, os, math
import numpy as np
from scipy import ndimage as ndi
from skimage.draw import polygon as rellenar, line as trazo
from skimage.graph import MCP_Geometric
from skimage.measure import find_contours
from shapely.geometry import Polygon, Point

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
d = json.load(open(T))
A = np.load('A.npy')  # 0,5 km por celda
K = 0.5
H, W = A.shape

CODIGO_REGION = {'baguette': 'RB', 'pimbo': 'RP', 'croissant': 'RC', 'pretzel': 'RZ',
                 'sin-gluten': 'RS', 'pan-plano-arepa': 'RA'}
CORREDOR = {'pantopia': 'PN', 'pimbolandia': 'PB', 'vila-croissant': 'VC',
            'pretzelopolis': 'PZ', 'chinpan': 'CP', 'arepa': 'AR'}
# (id, nombre, código, región, capital)
PROVINCIAS = [
    ('pantopia', 'Pantopía', 'PT', 'baguette', 'pantopia'),
    ('torrehogaza', 'Torrehogaza', 'TH', 'baguette', 'torrehogaza'),
    ('candeal', 'Candeal', 'CD', 'baguette', 'puerto-candeal'),
    ('pimbolandia', 'Pimbolandia', 'PM', 'pimbo', 'pimbolandia'),
    ('sant-panet', 'Sant Panet', 'SP', 'pimbo', 'sant-panet'),
    ('la-coca', 'La Coca', 'TC', 'pimbo', 'torre-coca'),
    ('vila-croissant', 'Vila-Croissant', 'VL', 'croissant', 'vila-croissant'),
    ('saint-brioche', 'Saint-Brioche', 'SB', 'croissant', 'saint-brioche'),
    ('mendibollo', 'Mendibollo', 'MD', 'croissant', 'mendibollo'),
    ('pretzelopolis', 'Pretzelópolis', 'PR', 'pretzel', 'pretzelopolis'),
    ('rye-harbor', 'Rye Harbor', 'RH', 'pretzel', 'rye-harbor'),
    ('new-bagel', 'New Bagel', 'NB', 'pretzel', 'new-bagel'),
    ('chinpan', 'ChinPan', 'CH', 'sin-gluten', 'chinpan'),
    ('mochimachi', 'Mochimachi', 'MC', 'sin-gluten', 'mochimachi'),
    ('islas-arroceras', 'Islas Arroceras', 'IA', 'sin-gluten', 'puerto-arroz'),
    ('arepa', 'Arepa', 'AE', 'pan-plano-arepa', 'arepa'),
    ('villa-chipa', 'Villa Chipa', 'VI', 'pan-plano-arepa', 'villa-chipa'),
    ('fueguina', 'Fueguina', 'FU', 'pan-plano-arepa', 'puerto-fueguino'),
]
ciudades = {c['id']: c for c in d['ciudades']}
celda = lambda y, x: (min(H - 1, max(0, int((768 - y) / K))), min(W - 1, max(0, int(x / K))))

# Coste de paso: pendiente y ríos (los ríos grandes, más).
pend = np.hypot(*np.gradient(A * 1000, 500))
coste = 1 + pend * 60
for r in d['rios']:
    for (y0, x0), (y1, x1) in zip(r['pts'], r['pts'][1:]):
        rr, cc = trazo(*celda(y0, x0), *celda(y1, x1))
        coste[rr, cc] += 4 * min(3, r['w'])

prov_de = np.full((H, W), -1, int)
for rid, polys in d['regiones'].items():
    mask = np.zeros((H, W), bool)
    for poly in polys:
        for k, anillo in enumerate(poly):
            rr, cc = rellenar([(768 - y) / K for y, x in anillo], [x / K for y, x in anillo], (H, W))
            mask[rr, cc] = (k == 0)
    mias = [i for i, p in enumerate(PROVINCIAS) if p[3] == rid]
    c_reg = np.where(mask, coste, np.inf)
    # en cada isla sin capital propia, la provincia más cercana se extiende por mar sin coste extra
    islas, n = ndi.label(mask)
    con_capital = {islas[celda(*ciudades[PROVINCIAS[i][4]]['position'])] for i in mias}
    distancias = []
    for i in mias:
        mcp = MCP_Geometric(np.where(mask | (islas == 0), np.where(mask, c_reg, 30), np.inf))
        cost, _ = mcp.find_costs([celda(*ciudades[PROVINCIAS[i][4]]['position'])])
        distancias.append(cost)
    eleccion = np.argmin(np.stack(distancias), axis=0)
    prov_de[mask] = np.array(mias)[eleccion[mask]]

# Polígonos (contornos suavizados) y límites interiores.
salida = []
for i, (pid, nombre, codigo, rid, cap) in enumerate(PROVINCIAS):
    m = ndi.binary_opening(prov_de == i, iterations=1)
    m = ndi.gaussian_filter(m.astype(float), 1.2)
    polys = []
    for cont in find_contours(np.pad(m, 1), 0.5):
        pts = [(768 - (r - 1) * K, (c - 1) * K) for r, c in cont]
        if len(pts) < 8: continue
        pg = Polygon([(x, y) for y, x in pts])
        if pg.area < 15: continue
        pg = pg.simplify(0.6)
        polys.append([[[round(y, 2), round(x, 2)] for x, y in pg.exterior.coords]])
    # rótulo: el punto más interior de su trozo mayor
    dentro = ndi.distance_transform_edt(prov_de == i)
    rr, cc = np.unravel_index(np.argmax(dentro), dentro.shape)
    salida.append(dict(id=pid, name=nombre, code=codigo, region=rid, capital=cap,
                       label=[round(768 - rr * K, 1), round(cc * K, 1)], polygons=polys))
d['provincias'] = salida

# Límites entre provincias: una línea por cada pareja de provincias vecinas.
def ordenar(P):
    extremo = int(np.argmax(np.hypot(*(P - P.mean(0)).T)))
    orden = [extremo]; libre = set(range(len(P))) - {extremo}
    while libre:
        ult = P[orden[-1]]
        j = min(libre, key=lambda t: (P[t, 0] - ult[0]) ** 2 + (P[t, 1] - ult[1]) ** 2)
        if math.hypot(*(P[j] - ult)) > 2: break
        orden.append(j); libre.remove(j)
    return P[orden]
limites = []
for i in range(len(PROVINCIAS)):
    for j in range(i + 1, len(PROVINCIAS)):
        par = np.zeros((H, W), bool)
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            ys = slice(0, H - dy); yd = slice(dy, H)
            xs = slice(max(0, -dx), W - max(0, dx)); xd = slice(max(0, dx), W - max(0, -dx))
            a_ = prov_de[ys, xs]; b_ = prov_de[yd, xd]
            par[ys, xs] |= ((a_ == i) & (b_ == j)) | ((a_ == j) & (b_ == i))
        if par.sum() < 6: continue
        etiquetas, n = ndi.label(par, structure=np.ones((3, 3)))
        for k in range(1, n + 1):
            ys, xs = np.nonzero(etiquetas == k)
            if len(ys) < 6: continue
            Q = ordenar(np.column_stack([768 - ys * K, xs * K]).astype(float))[::2]
            if len(Q) < 3: continue
            for _ in range(2):
                Q = np.vstack([Q[:1]] + [np.array([0.75 * Q[t] + 0.25 * Q[t + 1], 0.25 * Q[t] + 0.75 * Q[t + 1]]) for t in range(len(Q) - 1)] + [Q[-1:]])
            limites.append([[round(float(y), 2), round(float(x), 2)] for y, x in Q])
d['limites_provinciales'] = limites

# Nombres de las vías.
def mayoria(pts, f):
    votos = {}
    for y, x in pts:
        v = f(y, x)
        if v is not None: votos[v] = votos.get(v, 0) + 1
    return max(votos, key=votos.get) if votos else None
prov_en = lambda y, x: (lambda p: PROVINCIAS[p] if p >= 0 else None)(prov_de[celda(y, x)])
for r in d['carreteras']:
    num = r['ref'].split('-')[-1]
    if r['clase'] == 'CL':
        p = mayoria(r['pts'], prov_en); r['ref'] = f"{CODIGO_REGION[p[3]]}-{num}"
    elif r['clase'] == 'SA':
        p = mayoria(r['pts'], prov_en); r['ref'] = f"{p[2]}-{num}"
    elif r['clase'] == 'M':
        y, x = r['pts'][0]
        cap = min(CORREDOR, key=lambda c: math.hypot(ciudades[c]['position'][0] - y, ciudades[c]['position'][1] - x))
        r['ref'] = f"{CORREDOR[cap]}-30"
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
for p in salida:
    print(p['code'], p['name'], p['region'], 'trozos', len(p['polygons']))
print(sorted({r['ref'] for r in d['carreteras'] if r['clase'] in ('CL', 'SA', 'M')}), 'límites', len(limites))
