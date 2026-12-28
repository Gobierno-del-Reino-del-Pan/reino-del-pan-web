"""Lugares añadidos a mano en dos pueblos: el castillo de Latveria y, en El Pistachar, la
Fábrica Nacional de Pistachos, el campo de pistachos y el bosque de pistachos.

Se ejecuta desde la carpeta de trabajo (con A.npy), después de singulares.py:
    python3 pistachar.py
Dibuja las plantas en el JSON de cada pueblo (edificios, zona industrial, camino, bosque y
árboles), quita las parcelas de cultivo que quedan debajo y da de alta los lugares en
territorio.json para que tengan icono, ficha y búsqueda. Parte siempre de la copia original
de cada pueblo (orig_<id>.json en la carpeta de trabajo), así que se puede repetir.
"""
import json, math, os, random, shutil
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely import affinity

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
DIR = os.path.join(RAIZ, 'public/mapa/ciudades')
d = json.load(open(T))
A = np.load('A.npy')
HK = 768


def altura(x, y):
    return A[int((HK - y) / 0.5), int(x / 0.5)]


# vías del territorio (carreteras y tren), en km (x, y)
VIAS = [LineString([(p[1], p[0]) for p in v['pts']]) for v in d['carreteras'] if len(v['pts']) > 1]
for f in d['ferrocarril']:
    for t in f['tramos']:
        VIAS.append(LineString([(p[1], p[0]) for p in t['pts']]))
VIAS = unary_union(VIAS)


def cod(geom, cx, cy):
    """Anillo en km del territorio → deltas en metros respecto al centro del pueblo."""
    pts = np.asarray(geom.exterior.coords if hasattr(geom, 'exterior') else geom.coords)
    q = np.round((pts - [cx, cy]) * 1000).astype(int)
    return np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()


def decod(delta, cx, cy):
    return np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]


def m(g, cx, cy, ox, oy, escala=1.0, ang=0.0):
    """Planta en metros (centrada en 0,0) → km del territorio, girada y en (ox, oy) km del pueblo."""
    g = affinity.rotate(g, ang, origin=(0, 0))
    g = affinity.scale(g, 0.001 * escala, 0.001 * escala, origin=(0, 0))
    return affinity.translate(g, cx + ox, cy + oy)


def rect(w, h, x0=0, y0=0):
    return box(x0 - w, y0 - h, x0 + w, y0 + h)


def comprobar(nombre, g):
    tierra = all(altura(x, y) > 0 for x, y in g.exterior.coords)
    via = g.distance(VIAS) * 1000
    print(f'  {nombre}: {"en tierra" if tierra else "¡TOCA EL MAR!"}, a {via:.0f} m de la vía más cercana')
    assert tierra, nombre


def cargar(id_):
    f = os.path.join(DIR, id_ + '.json')
    orig = f'orig_{id_}.json'
    if not os.path.exists(orig):
        shutil.copy(f, orig)
    return f, json.load(open(orig))


def quitar_parcelas(j, huella, cx, cy):
    quedan, cult = [], []
    for p, c in zip(j['parcelas'], j['cultivos']):
        if not Polygon(decod(p, cx, cy)).buffer(0).intersects(huella):
            quedan.append(p); cult.append(c)
    print(f'  parcelas quitadas: {len(j["parcelas"]) - len(quedan)}')
    j['parcelas'], j['cultivos'] = quedan, cult


def arboles(zona, paso, r, cx, cy, desorden=0.0, semilla=1):
    rnd = random.Random(semilla)
    x0, y0, x1, y1 = zona.bounds
    out = []
    for x in np.arange(x0, x1, paso):
        for y in np.arange(y0, y1, paso):
            px = x + rnd.uniform(-desorden, desorden) * paso
            py = y + rnd.uniform(-desorden, desorden) * paso
            p = Point(px, py)
            if zona.buffer(-r).contains(p):
                out.append(dict(t='arbol', p=cod(p.buffer(r * (1 + rnd.uniform(-0.25, 0.25)), 3), cx, cy), h=[]))
    return out


def alta(id_, nombre, kind, pos, region):
    d['lugares'] = [l for l in d['lugares'] if l['id'] != id_]
    d['lugares'].append(dict(id=id_, name=nombre, kind=kind,
                             position=[round(pos[1], 3), round(pos[0], 3)], regionId=region))


# ———————————————————————————————————————————— Latveria: el castillo
c = next(c for c in d['ciudades'] if c['id'] == 'latveria')
cy, cx = c['position']
f, j = cargar('latveria')
print('Latveria')
# el punto más alto al norte del pueblo, del mismo lado de la autopista que el pueblo
# (el camino hasta él no cruza ninguna vía) y sin tocar la costa
cerca = VIAS.intersection(box(cx - 4, cy - 2, cx + 3, cy + 5)).buffer(0.02)
mejor = None
for ox in np.arange(-2.5, 0.6, 0.1):
    for oy in np.arange(0.8, 3.2, 0.1):
        p = Point(cx + ox, cy + oy)
        # el castillo con su foso mide unos 600 m de lado
        if p.distance(VIAS) < 0.5 or any(altura(cx + ox + a, cy + oy + b) <= 0
                                         for a in (-0.45, 0, 0.45) for b in (-0.45, 0, 0.45)):
            continue
        if LineString([(p.x, p.y), (cx, cy + 0.15)]).intersects(cerca):
            continue
        h = altura(cx + ox, cy + oy)
        if mejor is None or h > mejor[0]:
            mejor = (h, ox, oy)
_, ox, oy = mejor
E = 3.0
ang = 12
muralla = unary_union([rect(80, 70).difference(rect(68, 58))]
                      + [Point(x, y).buffer(16) for x in (-80, 80) for y in (-70, 70)]
                      + [rect(14, 12, 0, -70)])  # torres de las esquinas y puerta
patio = rect(68, 58)
torre_homenaje = unary_union([rect(24, 24, 22, 14), Point(22, 14).buffer(30).difference(Point(22, 14).buffer(26))])
foso = rect(100, 90).difference(rect(88, 78))
piezas = [('agua', foso), ('plaza', patio), ('castillo', muralla), ('castillo', rect(24, 24, 22, 14))]
geo = [(t, m(g, cx, cy, ox, oy, E, ang)) for t, g in piezas]
huella = unary_union([g for _, g in geo])
comprobar('Castillo de Latveria', huella.convex_hull)
edif = [dict(t=t, p=cod(g, cx, cy), h=[cod(h, cx, cy) for h in g.interiors]) for t, g in geo
        for g in (g.geoms if g.geom_type == 'MultiPolygon' else [g])]
# camino desde la puerta hasta el pueblo
puerta = m(Point(0, -100), cx, cy, ox, oy, E, ang)
camino = LineString([(puerta.x, puerta.y), (cx + ox * 0.5, cy + oy * 0.4), (cx, cy + 0.15)])
j['edificios'] = edif
j.setdefault('vias', {}).setdefault('unclassified', []).append(cod(camino, cx, cy))
quitar_parcelas(j, huella.buffer(0.04), cx, cy)
json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
alta('latveria-castillo', 'Castillo de Latveria', 'Monumento · castillo',
     (huella.centroid.x, huella.centroid.y), c['region'])
print(f'  en ({ox:.1f}, {oy:.1f}) km del pueblo; el camino cruza vías: {camino.intersects(VIAS)}')

# ———————————————————————————————————————————— El Pistachar
c = next(c for c in d['ciudades'] if c['id'] == 'el-pistachar')
cy, cx = c['position']
f, j = cargar('el-pistachar')
print('El Pistachar')
huellas = []

# Fábrica Nacional de Pistachos: en la cuña entre las dos carreteras, al norte del pueblo
E = 2.2
fab = [
    ('plaza', rect(150, 95)),                       # patio de carga
    ('fabrica', rect(70, 32, -30, 30)),             # nave principal
    ('fabrica', rect(48, 26, 70, 36)),              # nave de tostado
    ('edificio', rect(22, 14, -100, -55)),          # oficinas
] + [('silo', Point(x, -45).buffer(11, 8)) for x in (20, 46, 72, 98)]
ang = -8
geo = [(t, m(g, cx, cy, -0.05, 1.95, E, ang)) for t, g in fab]
zona = m(rect(175, 120), cx, cy, -0.05, 1.95, E, ang)
comprobar('Fábrica Nacional de Pistachos', zona)
edif = [dict(t=t, p=cod(g, cx, cy), h=[]) for t, g in geo]
j.setdefault('zonas', {}).setdefault('industrial', []).append(cod(zona, cx, cy))
acceso = LineString([m(Point(0, -120), cx, cy, -0.05, 1.95, E, ang).coords[0], (cx - 0.02, cy + 0.55)])
j.setdefault('vias', {}).setdefault('unclassified', []).append(cod(acceso, cx, cy))
huellas.append(zona)
alta('el-pistachar-fabrica', 'Fábrica Nacional de Pistachos', 'Industria · fábrica',
     (zona.centroid.x, zona.centroid.y), c['region'])

# Campo de pistachos: al oeste de la carretera del noroeste, en filas
campo = affinity.rotate(box(cx - 3.25, cy + 0.75, cx - 1.75, cy + 2.35), 6, origin='centroid')
comprobar('Campo de pistachos', campo)
edif.append(dict(t='huerto', p=cod(campo, cx, cy), h=[]))
# caminos entre los bancales
for k in (1, 2):
    y = cy + 0.75 + k * 1.6 / 3
    L = affinity.rotate(LineString([(cx - 3.25, y), (cx - 1.75, y)]), 6, origin=campo.centroid)
    j['vias']['unclassified'].append(cod(L, cx, cy))
edif += arboles(campo, 0.045, 0.011, cx, cy, desorden=0.05, semilla=7)
huellas.append(campo)
alta('el-pistachar-campo', 'Campo de pistachos', 'Cultivo · pistachos',
     (campo.centroid.x, campo.centroid.y), c['region'])

# Bosque de pistachos: al este de la carretera del noreste, de borde irregular
rnd = random.Random(3)
cxb, cyb = cx + 2.85, cy + 2.35
bosque = Polygon([(cxb + 0.95 * math.cos(t) * (1 + rnd.uniform(-0.12, 0.12)),
                   cyb + 1.15 * math.sin(t) * (1 + rnd.uniform(-0.12, 0.12)))
                  for t in np.linspace(0, 2 * math.pi, 28, endpoint=False)]).buffer(0.06).buffer(-0.06)
comprobar('Bosque de pistachos', bosque)
j['verdes'].append(cod(bosque, cx, cy))
edif += arboles(bosque, 0.07, 0.016, cx, cy, desorden=0.45, semilla=11)
huellas.append(bosque)
alta('el-pistachar-bosque', 'Bosque de pistachos', 'Bosque · pistachos',
     (bosque.centroid.x, bosque.centroid.y), c['region'])

j['edificios'] = edif
quitar_parcelas(j, unary_union(huellas).buffer(0.03), cx, cy)
json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print('árboles y piezas en El Pistachar:', len(edif))
