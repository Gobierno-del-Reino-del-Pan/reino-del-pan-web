"""Planos de los municipios (núcleos rurales) y parcelas agrícolas alrededor de todos los núcleos.

Se ejecuta desde la carpeta de trabajo (con A.npy), después de ferrocarril.py y distritos.py:
    python3 pueblos.py
- Cada municipio que no es capital recibe un plano propio (public/mapa/ciudades/<id>.json, con el
  mismo formato que los de las capitales): calle mayor siguiendo la carretera que lo cruza,
  calles transversales y traseras algo irregulares, manzanas, plaza, un parque y, en los
  municipios grandes, un polígono industrial a la salida. Todo recortado a tierra.
- Parcelas: un mosaico de campos en el anillo alrededor de cada núcleo (capitales incluidas),
  solo en terreno llano, lejos de la orilla y fuera de los espacios naturales. Se guardan en el
  plano de cada núcleo como `parcelas` (polígonos) y `cultivos` (tipo de cada una).
Todo es determinista: la semilla es el id del municipio.
"""
import json, math, os, random
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString, Point, Polygon, box, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
DIR = os.path.join(RAIZ, 'public/mapa/ciudades')
d = json.load(open(T))
A = np.load('A.npy')
HK = 768
CAMPO = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)
PEND = np.hypot(*np.gradient(A * 1000, 500))

# contorno exacto (sin suavizar) para los islotes que el suavizado borra
EXACTO = ndi.binary_dilation(A > 0, iterations=1)
ISLOTE = [False]
def tierra(x, y):
    if ISLOTE[0]:
        r, c = int((HK - y) / 0.5), int(x / 0.5)
        return bool(EXACTO[r, c]) if 0 <= r < EXACTO.shape[0] and 0 <= c < EXACTO.shape[1] else False
    return ndi.map_coordinates(CAMPO, [[(HK - y) / 0.25], [x / 0.25]], order=1)[0] > 0.5
# bosques del mapa de fondo (1 km por celda): los campos no se meten en ellos
BOSQUE = ndi.gaussian_filter(np.load('bosque.npy').astype(np.float32), 0.6)
def bosque(x, y):
    return ndi.map_coordinates(BOSQUE, [[HK - y], [x]], order=1)[0] > 0.35
def orilla_ok(x, y):
    # a más de ~300 m del mar en todas direcciones
    return all(tierra(x + 0.3 * math.cos(a), y + 0.3 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 8, endpoint=False))
def pendiente(x, y):
    return ndi.map_coordinates(PEND, [[(HK - y) / 0.5], [x / 0.5]], order=1)[0]

RADIO_NATURAL = {'Parque nacional': 9, 'Reserva natural': 5, 'Reserva natural · lago': 5, 'Parque natural': 6}
NATURALES = [(Point(l['position'][1], l['position'][0]), RADIO_NATURAL[l['kind']]) for l in d['lugares'] if l['kind'] in RADIO_NATURAL]
LAGOS = [Polygon([(x, y) for y, x in l]).buffer(0.3) for l in d['lagos']]

# Idioma de los nombres de las calles mayores, por región.
IDIOMA = {'baguette': 'es', 'pimbo': 'ca', 'croissant': 'fr', 'pretzel': 'en', 'sin-gluten': 'ja', 'pan-plano-arepa': 'es'}
MAYOR = {'es': 'Calle Mayor', 'ca': 'Carrer Major', 'fr': 'Grande Rue', 'en': 'High Street', 'ja': 'Hondōri'}

def cod(pts, cx, cy):
    """km absolutos → metros relativos al centro, con codificación delta."""
    q = np.round((np.asarray(pts) - [cx, cy]) * 1000).astype(int)
    return np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()

def rumbo_carretera(cx, cy):
    """Dirección de la carretera más importante que pasa cerca del centro."""
    ORDEN = ['SV', 'AP', 'N4', 'N', 'CL', 'SA', 'C']
    mejor = None
    for r in d['carreteras']:
        if r['clase'] not in ORDEN: continue
        L = LineString([(x, y) for y, x in r['pts']])
        dist = L.distance(Point(cx, cy))
        if dist > 2.5: continue
        s = L.project(Point(cx, cy))
        a = L.interpolate(max(0, s - 0.4)); b = L.interpolate(min(L.length, s + 0.4))
        clave = (ORDEN.index(r['clase']) + dist, math.atan2(b.y - a.y, b.x - a.x))
        if mejor is None or clave[0] < mejor[0]: mejor = clave
    return mejor[1] if mejor else 0.0

def ondular(pts, rng, amp):
    """Pequeñas curvas: los pueblos no son cuadrículas perfectas."""
    L = LineString(pts)
    n = max(2, int(L.length / 0.06))
    out = []
    fase = rng.uniform(0, 6.28)
    for i in range(n + 1):
        p = L.interpolate(i / n, normalized=True)
        if 0 < i < n:
            t = i / n
            nx, ny = -(pts[-1][1] - pts[0][1]), pts[-1][0] - pts[0][0]
            ln = math.hypot(nx, ny) or 1
            desp = amp * math.sin(t * 3.1 + fase) * math.sin(t * math.pi)
            out.append((p.x + nx / ln * desp, p.y + ny / ln * desp))
        else:
            out.append((p.x, p.y))
    return out

def recortar(pts):
    """Trozos de la línea que quedan en tierra."""
    trozos, actual = [], []
    for x, y in pts:
        if tierra(x, y): actual.append((x, y))
        else:
            if len(actual) >= 2: trozos.append(actual)
            actual = []
    if len(actual) >= 2: trozos.append(actual)
    return trozos

def pueblo(c):
    rng = random.Random(c['id'])
    cy, cx = c['position']
    size = c['size']
    R = {1: 0.55, 2: 1.0}.get(size, 0.55)
    ang = rumbo_carretera(cx, cy)
    ca, sa = math.cos(ang), math.sin(ang)
    def M(u, v):  # local (u a lo largo de la carretera, v transversal) → km absolutos
        return (cx + u * ca - v * sa, cy + u * sa + v * ca)
    calles = {'primary': [], 'secondary': [], 'tertiary': [], 'residential': []}
    # calle mayor
    mayor = ondular([M(-R * 1.25, 0), M(R * 1.25, 0)], rng, 0.03)
    for t in recortar(mayor): calles['primary'].append(t)
    # transversales: cada 110–170 m, más largas cerca del centro
    u = -R
    while u <= R:
        largo = R * (1 - (abs(u) / R) ** 1.6) * rng.uniform(0.6, 1.0) + 0.12
        giro = rng.uniform(-0.25, 0.25)
        p0 = M(u - largo * math.sin(giro), -largo); p1 = M(u + largo * math.sin(giro), largo)
        clase = 'secondary' if abs(u) < 0.08 and size >= 2 else 'residential'
        for t in recortar(ondular([p0, p1], rng, 0.025)): calles[clase].append(t)
        u += rng.uniform(0.075, 0.12)
    # traseras paralelas a la calle mayor
    for v in ([-0.1, 0.1, -0.2, 0.2, -0.31, 0.31, -0.42, 0.42] if size >= 2 else [-0.09, 0.09, -0.19, 0.19, -0.28, 0.28]):
        alcance = R * (1 - (abs(v) / (R + 0.1)) ** 1.5) * rng.uniform(0.75, 1.0)
        if alcance < 0.12: continue
        for t in recortar(ondular([M(-alcance, v), M(alcance, v)], rng, 0.02)): calles['residential'].append(t)
    # carretera de circunvalación corta en los grandes
    if size >= 2:
        for t in recortar(ondular([M(-R * 1.1, -R * 0.55), M(0, -R * 0.75), M(R * 1.1, -R * 0.5)], rng, 0.04)):
            calles['tertiary'].append(t)
    # la travesía: el trazado viejo de la autovía que ahora rodea el pueblo (viario.py)
    # dentro del casco es calle (con casas); fuera, carretera vieja hasta la variante (sin casas)
    vias_fuera = []
    for t in d.get('travesias', []):
        if t['ciudad'] != c['id']: continue
        for tr in recortar([(x, y) for y, x in t['pts']]):
            Lt = LineString(tr); casco = Point(cx, cy).buffer(R + 0.15)
            dentro, fuera = Lt.intersection(casco), Lt.difference(casco)
            for g in getattr(dentro, 'geoms', [dentro]):
                if not g.is_empty and g.length > 0.05: calles['secondary'].append(list(g.coords))
            for g in getattr(fuera, 'geoms', [fuera]):
                if not g.is_empty and g.length > 0.05: vias_fuera.append(list(g.coords))
    lineas = [LineString(t) for lista in calles.values() for t in lista]
    manzanas = unary_union([l.buffer(0.045, cap_style=2) for l in lineas]).buffer(0.03).buffer(-0.03)
    # plaza en el centro, un parque y, en los grandes, un polígono industrial a la salida
    plaza = Polygon([M(-0.035, -0.035), M(0.035, -0.035), M(0.035, 0.035), M(-0.035, 0.035)])
    du = rng.choice([-1, 1])
    parque = Polygon([M(du * 0.18, 0.04), M(du * 0.3, 0.04), M(du * 0.3, 0.13), M(du * 0.18, 0.13)])
    industrial = []
    if size >= 2:
        u0 = du * -(R + 0.15)
        ind = Polygon([M(u0, 0.07), M(u0 - du * 0.45, 0.07), M(u0 - du * 0.45, 0.33), M(u0, 0.33)])
        if all(tierra(*p) for p in ind.exterior.coords):
            industrial.append(ind)
            for vv in (0.2,):
                calles['residential'].append([M(u0, vv), M(u0 - du * 0.45, vv)])
    # y en los grandes, una zona comercial a la salida contraria, al otro lado de la calle mayor
    comercial = []
    if size >= 2:
        u0 = du * (R + 0.1)
        com = Polygon([M(u0, -0.07), M(u0 + du * 0.4, -0.07), M(u0 + du * 0.4, -0.3), M(u0, -0.3)])
        if all(tierra(*p) for p in com.exterior.coords):
            comercial.append(com)
            calles['residential'].append([M(u0, -0.185), M(u0 + du * 0.4, -0.185)])
    agua_ok = lambda g: all(tierra(*p) for p in g.exterior.coords)
    residencial = [g for g in (manzanas.geoms if isinstance(manzanas, MultiPolygon) else [manzanas]) if g.area > 0.002]
    idioma = IDIOMA.get(c['region'], 'es')
    pm = mayor[len(mayor) // 2]
    angd = math.degrees(ang)
    if angd > 90: angd -= 180
    if angd < -90: angd += 180
    return dict(
        id=c['id'], centro=[cy, cx], radio=round(R + (4.5 if vias_fuera else 0.6), 2),
        calles={k: [cod(t, cx, cy) for t in v] for k, v in calles.items() if v},
        vias={'secondary': [cod(t, cx, cy) for t in vias_fuera]} if vias_fuera else {},
        zonas={'residencial': [cod(g.exterior.coords, cx, cy) for g in residencial],
               'industrial': [cod(g.exterior.coords, cx, cy) for g in industrial],
               'comercial': [cod(g.exterior.coords, cx, cy) for g in comercial]},
        agua=[], verdes=[cod(parque.exterior.coords, cx, cy)] if agua_ok(parque) else [],
        plazas=[cod(plaza.exterior.coords, cx, cy)], lugares=[], giro=0,
        distritos=[],
        nombres=[dict(n=MAYOR[idioma], x=round((pm[0] - cx) * 1000 + 160 * math.cos(ang)),
                      y=round((pm[1] - cy) * 1000 + 160 * math.sin(ang)), a=round(angd, 1), k='primary')],
        pueblo=True,
    )

CULTIVOS = ['trigo', 'cebada', 'barbecho', 'prado', 'girasol', 'huerta']
PESOS = [5, 3, 2, 3, 1, 1]

def parcelas(cx, cy, r_in, r_out, semilla, ang):
    """Mosaico de campos en el anillo r_in–r_out: franjas continuas alineadas con la carretera,
    troceadas en parcelas que comparten lindes (sin huecos). Solo el borde exterior se deshilacha."""
    rng = random.Random(semilla)
    polis, tipos = [], []
    ca, sa = math.cos(ang), math.sin(ang)
    v = -r_out
    while v < r_out:
        alto = rng.uniform(0.14, 0.32)
        u = -r_out - rng.uniform(0, 0.5)
        # la franja se tuerce un poco: los campos no son un tablero perfecto
        inclina = rng.uniform(-0.08, 0.08)
        while u < r_out:
            ancho = rng.uniform(0.18, 0.5)
            q = [(u, v + u * inclina), (u + ancho, v + (u + ancho) * inclina),
                 (u + ancho, v + alto + (u + ancho) * inclina), (u, v + alto + u * inclina)]
            pts = [(cx + a * ca - b * sa, cy + a * sa + b * ca) for a, b in q]
            mx, my = np.mean(pts, axis=0)
            dist = math.hypot(mx - cx, my - cy)
            u += ancho
            if not (r_in < dist < r_out): continue
            borde = (dist - r_in) / (r_out - r_in)
            if borde > 0.6 and rng.random() < (borde - 0.6) / 0.4: continue
            if not all(tierra(x, y) for x, y in pts) or not orilla_ok(mx, my): continue
            if pendiente(mx, my) > 0.06 or bosque(mx, my): continue
            P = Polygon(pts)
            if any(P.intersects(l) for l in LAGOS) or any(P.distance(p) < r for p, r in NATURALES): continue
            polis.append(pts); tipos.append(rng.choices(range(len(CULTIVOS)), PESOS)[0])
        v += alto
    return polis, tipos

nuevos = 0
for c in d['ciudades']:
    f = os.path.join(DIR, c['id'] + '.json')
    cy, cx = c['position']
    ISLOTE[0] = ndi.map_coordinates(CAMPO, [[(HK - cy) / 0.25], [cx / 0.25]], order=1)[0] < 0.5
    if c['capital']:
        j = json.load(open(f))
        r_in, r_out = j.get('radio', 9) * 0.75, j.get('radio', 9) + 3
    else:
        j = pueblo(c); nuevos += 1
        base = (1.0 if c['size'] >= 2 else 0.55) + 0.6  # el casco, sin la carretera vieja
        r_in, r_out = base - 0.4, base + 2.2
    ang = rumbo_carretera(cx, cy)
    polis, tipos = ([], []) if ISLOTE[0] else parcelas(cx, cy, r_in, r_out, c['id'], ang)
    # en las capitales, las parcelas no pisan la mancha urbana real
    if c['capital']:
        lineas = []
        for lista in list(j['calles'].values()) + list(j.get('vias', {}).values()):
            for delta in lista:
                a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
                if len(a) >= 2: lineas.append(LineString(a))
        from shapely.strtree import STRtree
        arbol = STRtree(lineas)
        keep = [i for i, p in enumerate(polis) if not len(arbol.query(Polygon(p).buffer(0.08), predicate='intersects'))]
        polis = [polis[i] for i in keep]; tipos = [tipos[i] for i in keep]
    j['parcelas'] = [cod(p + [p[0]], cx, cy) for p in polis]
    j['cultivos'] = tipos
    json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(c['id'], 'plano nuevo' if not c['capital'] else 'capital', len(polis), 'parcelas')
print(nuevos, 'municipios con plano')
