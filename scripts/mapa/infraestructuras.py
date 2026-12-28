"""Aeropuertos y puertos con geometría propia (pistas, terminales, muelles, espigones...).

Se ejecuta después de ajustes.py y provincias.py, desde la carpeta de trabajo (con A.npy):
    python3 infraestructuras.py
Cada aeropuerto busca, cerca de su marcador, un sitio llano, en tierra, fuera de la ciudad
y sin carreteras dentro del recinto; cada puerto se orienta según la costa. Después el
marcador pasa a la terminal y los ferris salen de la punta de su muelle.
Coordenadas en km; los puntos se guardan como [y, x] igual que el resto del territorio.
"""
import json, os, math
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import Polygon, LineString, box, Point
from shapely import affinity
from skimage.draw import line as trazo

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
d = json.load(open(T))
A = np.load('A.npy')  # 0,5 km por celda, metros sobre el mar en km
HK = 768
CAMPO = ndi.zoom(ndi.gaussian_filter((A > 0).astype(np.float32), 0.9), 2, order=3)  # 0,25 km
ALT = ndi.zoom(A, 2, order=1)

def muestra(m, xs, ys, paso):
    return ndi.map_coordinates(m, [(HK - np.asarray(ys)) / paso, np.asarray(xs) / paso], order=1)

tierra = lambda xs, ys: muestra(CAMPO, xs, ys, 0.25)
altura = lambda xs, ys: muestra(ALT, xs, ys, 0.25)

# Huella urbana (calles de las capitales) y carreteras, a 100 m.
G = 0.1
ocupado = np.zeros((int(HK / G), int(1152 / G)), bool)
def marcar(pts):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        rr, cc = trazo(int((HK - y0) / G), int(x0 / G), int((HK - y1) / G), int(x1 / G))
        ok = (rr >= 0) & (rr < ocupado.shape[0]) & (cc >= 0) & (cc < ocupado.shape[1])
        ocupado[rr[ok], cc[ok]] = True
for c in d['ciudades']:
    f = os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')
    if not os.path.exists(f): continue
    j = json.load(open(f)); cy, cx = j['centro']
    for lista in j['calles'].values():
        for delta in lista:
            a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
            marcar([tuple(p) for p in a])
urbano = ndi.binary_dilation(ocupado, iterations=2)
viario = np.zeros_like(ocupado)
ocupado[:] = False
for r in d['carreteras']:
    marcar([(x, y) for y, x in r['pts']])
viario = ndi.binary_dilation(ocupado, iterations=1)
def en(m, xs, ys):
    rr = np.clip(((HK - np.asarray(ys)) / G).astype(int), 0, m.shape[0] - 1)
    cc = np.clip((np.asarray(xs) / G).astype(int), 0, m.shape[1] - 1)
    return m[rr, cc]

def rect(u0, u1, v0, v1):
    return box(min(u0, u1), min(v0, v1), max(u0, u1), max(v0, v1))

# ——— Aeropuertos: piezas en coordenadas locales (u a lo largo de la pista, v perpendicular) ———
def plan_aeropuerto(tipo):
    P = []
    if tipo == 'internacional':
        P += [('recinto', rect(-2.3, 2.3, -0.35, 2.15))]
        P += [('pista', rect(-1.9, 1.9, -0.03, 0.03)), ('pista', rect(-1.65, 1.65, 1.77, 1.83))]
        P += [('rodaje', rect(-1.75, 1.75, 0.26, 0.3)), ('rodaje', rect(-1.5, 1.5, 1.5, 1.54))]
        for u in (-1.7, -0.7, 0.7, 1.7):
            P += [('rodaje', rect(u - 0.02, u + 0.02, 0, 0.28))]
        for u in (-1.45, -0.5, 0.5, 1.45):
            P += [('rodaje', rect(u - 0.02, u + 0.02, 1.52, 1.8))]
        P += [('plataforma', rect(-1.2, 1.2, 0.42, 1.38))]
        P += [('edificio', rect(-1.0, -0.15, 0.78, 1.02)), ('edificio', rect(0.15, 1.0, 0.78, 1.02))]
        for u in (-0.8, -0.45, 0.35, 0.7):  # pasarelas
            P += [('edificio', rect(u - 0.03, u + 0.03, 0.55, 0.78))]
        P += [('aparcamiento', rect(-2.15, -1.4, 0.55, 1.25)), ('edificio', rect(1.45, 2.05, 0.6, 1.0))]
        P += [('torre', rect(-0.05, 0.05, 1.12, 1.22))]
        terminal, acceso = (0, 0.9), (-2.3, 0.9)
    elif tipo == 'regional':
        P += [('recinto', rect(-1.7, 1.7, -0.3, 1.25))]
        P += [('pista', rect(-1.4, 1.4, -0.023, 0.023)), ('rodaje', rect(-1.3, 1.3, 0.25, 0.28))]
        for u in (-1.28, 0, 1.28):
            P += [('rodaje', rect(u - 0.015, u + 0.015, 0, 0.26))]
        P += [('plataforma', rect(-0.65, 0.65, 0.33, 0.65))]
        P += [('edificio', rect(-0.5, 0.5, 0.65, 0.82)), ('aparcamiento', rect(-0.5, 0.5, 0.88, 1.12))]
        P += [('edificio', rect(0.75, 1.15, 0.4, 0.65)), ('torre', rect(0.6, 0.66, 0.7, 0.76))]
        terminal, acceso = (0, 0.75), (0, 1.25)
    else:  # aeródromo
        P += [('recinto', rect(-0.85, 0.85, -0.15, 0.5))]
        P += [('pista', rect(-0.65, 0.65, -0.015, 0.015)), ('rodaje', rect(-0.02, 0.02, 0, 0.16))]
        P += [('plataforma', rect(-0.25, 0.25, 0.14, 0.32)), ('edificio', rect(-0.2, 0.05, 0.32, 0.42)),
              ('edificio', rect(0.1, 0.22, 0.32, 0.42))]
        terminal, acceso = (0, 0.37), (0, 0.5)
    return P, terminal, acceso

# Escala de dibujo: algo mayores que en la realidad para que se reconozcan junto a las ciudades.
ESCALA_AERO = {'internacional': 1.35, 'regional': 1.25, 'aerodromo': 1.2}
ESCALA_PUERTO = {'grande': 1.9, 'mediano': 1.4, 'pequeno': 1.2}

def escalar(P, k, *puntos):
    P = [(c, affinity.scale(g, k, k, origin=(0, 0))) for c, g in P]
    return [P] + [(u * k, v * k) for u, v in puntos]

def colocar(cx, cy, tipo):
    P, terminal, acceso = plan_aeropuerto(tipo)
    P, terminal, acceso = escalar(P, ESCALA_AERO[tipo], terminal, acceso)
    recinto = P[0][1]
    gu = np.arange(recinto.bounds[0], recinto.bounds[2] + 1e-6, 0.15)
    gv = np.arange(recinto.bounds[1], recinto.bounds[3] + 1e-6, 0.15)
    U, V = [a.ravel() for a in np.meshgrid(gu, gv)]
    alcance = 6 if tipo == 'internacional' else 4.5
    mejor = None
    for ang in range(0, 180, 10):
        t = math.radians(ang); c, s = math.cos(t), math.sin(t)
        for sentido in (1, -1):
            X0 = U * c - sentido * V * s; Y0 = U * s + sentido * V * c
            for dx in np.arange(-alcance, alcance + 1e-6, 0.5):
                for dy in np.arange(-alcance, alcance + 1e-6, 0.5):
                    lejos = math.hypot(dx, dy)
                    if lejos > alcance: continue
                    xs, ys = X0 + cx + dx, Y0 + cy + dy
                    if tierra(xs, ys).min() < 0.6: continue
                    u = en(casco, xs, ys).mean()
                    if u > 0.02: continue
                    v = en(viario, xs, ys).mean()
                    llano = altura(xs, ys).std() * 1000  # metros
                    coste = lejos + v * 60 + u * 100 + llano / 12
                    if mejor is None or coste < mejor[0]:
                        mejor = (coste, ang, sentido, cx + dx, cy + dy)
    if mejor is None:
        return None
    _, ang, sentido, ox, oy = mejor
    def mundo(g):
        g = affinity.scale(g, 1, sentido, origin=(0, 0))
        g = affinity.rotate(g, ang, origin=(0, 0))
        return affinity.translate(g, ox, oy)
    piezas = [(clase, mundo(g)) for clase, g in P]
    term = mundo(Point(terminal)); acc = mundo(Point(acceso))
    return piezas, (term.x, term.y), (acc.x, acc.y), ang

# ——— Puertos: piezas en coordenadas locales (t a lo largo de la costa, n hacia el mar) ———
def plan_puerto(tipo):
    P = []
    if tipo == 'grande':
        P += [('explanada', rect(-1.5, 1.4, -0.55, 0.02))]
        P += [('espigon', LineString([(-1.75, -0.05), (-1.75, 1.05), (1.55, 1.35)]).buffer(0.035, cap_style=2, join_style=2))]
        P += [('espigon', LineString([(1.6, -0.05), (1.6, 0.75)]).buffer(0.03, cap_style=2))]
        P += [('muelle', rect(-1.35, -1.05, 0, 0.75)), ('muelle', rect(-0.75, -0.45, 0, 0.8)),
              ('muelle', rect(-0.12, 0.08, 0, 0.92)), ('muelle', rect(0.3, 1.25, 0, 0.6))]
        n = 0
        for nn in np.arange(0.08, 0.52, 0.085):
            for tt in np.arange(0.36, 1.18, 0.2):
                P += [(f'contenedor{n % 3}', rect(tt, tt + 0.15, nn, nn + 0.05))]; n += 1
        for tt in np.arange(-1.3, -0.2, 0.3):
            P += [(f'contenedor{(n := n + 1) % 3}', rect(tt, tt + 0.22, -0.45, -0.38))]
        P += [('edificio', rect(-0.3, 0.25, -0.3, -0.08)), ('edificio', rect(-1.4, -0.95, -0.3, -0.1))]
        punta, marcador = (-0.02, 0.92), (0, -0.19)
    elif tipo == 'mediano':
        P += [('explanada', rect(-0.75, 0.7, -0.3, 0.02))]
        P += [('espigon', LineString([(-0.85, -0.03), (-0.85, 0.62), (0.6, 0.78)]).buffer(0.03, cap_style=2, join_style=2))]
        P += [('muelle', rect(-0.5, -0.3, 0, 0.5)), ('muelle', rect(0, 0.12, 0, 0.6))]
        for i, tt in enumerate(np.arange(0.2, 0.62, 0.14)):
            P += [(f'contenedor{i % 3}', rect(tt, tt + 0.1, -0.22, -0.17))]
        P += [('edificio', rect(-0.15, 0.15, -0.22, -0.05))]
        punta, marcador = (0.06, 0.6), (0, -0.13)
    else:  # pesquero o deportivo
        P += [('explanada', rect(-0.4, 0.35, -0.18, 0.02))]
        P += [('espigon', LineString([(-0.45, -0.02), (-0.45, 0.4), (0.3, 0.5)]).buffer(0.025, cap_style=2, join_style=2))]
        P += [('muelle', rect(-0.12, -0.04, 0, 0.32)), ('muelle', rect(0.1, 0.16, 0, 0.22))]
        P += [('edificio', rect(-0.3, -0.1, -0.15, -0.04))]
        punta, marcador = (-0.08, 0.32), (0, -0.09)
    return P, punta, marcador

def costa(cx, cy):
    """Punto de costa más cercano y dirección hacia el mar."""
    best = None
    for ang in np.linspace(0, 2 * math.pi, 72, endpoint=False):
        for r in np.arange(0, 3.01, 0.05):
            x, y = cx + r * math.cos(ang), cy + r * math.sin(ang)
            if tierra([x], [y])[0] < 0.5:
                if best is None or r < best[0]: best = (r, x, y)
                break
    _, sx, sy = best
    # normal: media de las direcciones que dan al mar alrededor del punto de costa
    vx = vy = 0
    for ang in np.linspace(0, 2 * math.pi, 48, endpoint=False):
        x, y = sx + 1.2 * math.cos(ang), sy + 1.2 * math.sin(ang)
        if tierra([x], [y])[0] < 0.5: vx += math.cos(ang); vy += math.sin(ang)
    L = math.hypot(vx, vy) or 1
    return sx, sy, vx / L, vy / L

# Pueblos sin plano: un círculo de 0,9 km alrededor del núcleo cuenta como casco urbano.
pueblos = np.zeros_like(urbano)
_rr, _cc = np.mgrid[-9:10, -9:10]
_disco = _rr ** 2 + _cc ** 2 <= 81
for c in d['ciudades']:
    if os.path.exists(os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')): continue
    y, x = c['position']; r0, c0 = int((HK - y) / G), int(x / G)
    pueblos[r0 - 9:r0 + 10, c0 - 9:c0 + 10] |= _disco
casco = urbano | pueblos

def muestras(geo, paso=0.06):
    """Puntos dentro de una pieza (en coordenadas locales) para comprobar dónde cae."""
    x0, y0, x1, y1 = geo.bounds
    pts = [(x, y) for x in np.arange(x0, x1 + 1e-9, paso) for y in np.arange(y0, y1 + 1e-9, paso)
           if geo.buffer(1e-6).contains(Point(x, y))]
    return np.array(pts + list(geo.exterior.coords))

def colocar_puerto(cx, cy, tipo):
    """Busca una posición donde el puerto quede ganado al mar, pegado a la costa y sin
    pisar ninguna ciudad ni pueblo."""
    P, punta, marcador = plan_puerto(tipo)
    P, punta, marcador = escalar(P, ESCALA_PUERTO[tipo], punta, marcador)
    sx, sy, nx, ny = costa(cx, cy)
    M_ = [(c, muestras(g)) for c, g in P]
    fondo = min(g.bounds[1] for _, g in P)  # borde de tierra del puerto (n mínimo)
    mejor = None
    # en las capitales la costa de delante del centro suele estar ya ocupada por calles: se busca
    # a lo largo de varios kilómetros de costa y se deja que el muelle avance más hacia el mar
    largo = 7.2 if tipo == 'grande' else 3.0
    for giro in (-45, -30, -15, 0, 15, 30, 45):
        g = math.radians(giro)
        mx, my = nx * math.cos(g) - ny * math.sin(g), nx * math.sin(g) + ny * math.cos(g)
        tx, ty = -my, mx
        for sentido in (1, -1):
            for corr in np.arange(-largo, largo + 0.01, 0.3):
                for avance in np.arange(-0.2, 1.81, 0.1):
                    ox, oy = sx + tx * corr + mx * (avance - fondo), sy + ty * corr + my * (avance - fondo)
                    mal = 0
                    contacto = False
                    for clase, L in M_:
                        xs = ox + L[:, 0] * sentido * tx + L[:, 1] * mx
                        ys = oy + L[:, 0] * sentido * ty + L[:, 1] * my
                        t = tierra(xs, ys) > 0.5
                        u = en(casco, xs, ys)
                        borde = L[:, 1] <= L[:, 1].min() + 0.08
                        if clase == 'explanada':
                            # solo el borde interior puede tocar el casco: es donde el puerto se une a la ciudad
                            dentro = u[~borde]
                            mal += dentro.mean() * 400 + (dentro.any()) * 20
                        else:
                            # muelles y espigones jamás sobre las calles
                            mal += u.mean() * 400 + u.any() * 20
                        if clase == 'espigon': mal += t.mean() * 3
                        elif clase == 'muelle': mal += t.mean() * 1.5
                        elif clase == 'explanada':
                            # tiene que tocar tierra por su lado interior
                            # (vale tierra o el frente de la ciudad, que a veces gana terreno al mar)
                            contacto = (t | u)[borde].mean() > 0.3
                    if not contacto: mal += 4
                    coste = mal + abs(giro) / 150 + abs(corr) / 6 + abs(avance) / 3
                    if mejor is None or coste < mejor[0]:
                        mejor = (coste, ox, oy, sentido, tx, ty, mx, my)
    coste, ox, oy, sentido, tx, ty, mx, my = mejor
    def M(px, py):
        return ox + px * sentido * tx + py * mx, oy + px * sentido * ty + py * my
    def mundo(g):
        return Polygon([M(*p) for p in g.exterior.coords])
    return [(c, mundo(g)) for c, g in P], M(*punta), M(*marcador), coste

def lineas_de_acceso():
    """Carreteras y calles de todos los planos, para unir cada puerto con la red."""
    out = [LineString([(x, y) for y, x in r['pts']]) for r in d['carreteras'] if len(r['pts']) > 1]
    for c in d['ciudades']:
        f = os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')
        if not os.path.exists(f): continue
        j = json.load(open(f)); cy, cx = j['centro']
        for k, lista in j['calles'].items():
            if k in ('pedestrian', 'living_street'): continue
            for delta in lista:
                q = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
                if len(q) >= 2: out.append(LineString(q))
    return out
ACCESOS = None
def acceso_puerto(explanada):
    """Vial desde la explanada hasta la calle o carretera más cercana (vacío si ya la toca)."""
    global ACCESOS
    if ACCESOS is None:
        from shapely.strtree import STRtree
        L = lineas_de_acceso(); ACCESOS = (STRtree(L), L)
    arbol, L = ACCESOS
    i = arbol.nearest(explanada)
    from shapely.ops import nearest_points
    a, b = nearest_points(explanada, L[i])
    if a.distance(b) < 0.05 or a.distance(b) > 6: return []
    return [[round(a.y, 3), round(a.x, 3)], [round(b.y, 3), round(b.x, 3)]]

def a_json(g):
    return [[round(y, 3), round(x, 3)] for x, y in g.exterior.coords]

infra = []
lugares = {l['id']: l for l in d['lugares']}
CAPITALES = {'pimbolandia-4', 'puerto-vila-croissant', 'puerto-pretzelopolis', 'puerto-chinpan', 'arepa-0'}
con_ferri = set()
for r in d['rutas']:
    for e in (r['pts'][0], r['pts'][-1]):
        for l in d['lugares']:
            if l['kind'] == 'Puerto' and math.hypot(l['position'][0] - e[0], l['position'][1] - e[1]) < 0.3:
                con_ferri.add(l['id'])

for l in d['lugares']:
    y, x = l['position']
    if l['kind'] == 'Aeropuerto':
        tipo = 'internacional' if 'Internacional' in l['name'] else 'aerodromo' if 'Aeródromo' in l['name'] else 'regional'
        r = colocar(x, y, tipo)
        if not r:
            print('sin sitio', l['name']); continue
        piezas, (tx, ty), (ax, ay), ang = r
        # acceso: hasta el punto de carretera más cercano
        mejor = None
        for c in d['carreteras']:
            for py, px in c['pts']:
                dd = math.hypot(px - ax, py - ay)
                if mejor is None or dd < mejor[0]: mejor = (dd, px, py)
        acceso = []
        if mejor and mejor[0] < 8:
            acceso = [[round(ay, 3), round(ax, 3)], [round(mejor[2], 3), round(mejor[1], 3)]]
        infra.append(dict(id=l['id'], tipo='aeropuerto', categoria=tipo,
                          piezas=[dict(c=c, p=a_json(g)) for c, g in piezas], acceso=acceso))
        l['position'] = [round(ty, 3), round(tx, 3)]
        print(f"{l['name']}: {tipo}, rumbo {ang}°, movido {math.hypot(tx - x, ty - y):.1f} km")
    elif l['kind'] == 'Puerto':
        tipo = 'grande' if l['id'] in CAPITALES else 'mediano' if l['id'] in con_ferri else 'pequeno'
        piezas, (px, py), (mx, my), coste = colocar_puerto(x, y, tipo)
        infra.append(dict(id=l['id'], tipo='puerto', categoria=tipo,
                          piezas=[dict(c=c, p=a_json(g)) for c, g in piezas],
                          acceso=acceso_puerto(dict(piezas)['explanada'])))
        viejo = (y, x)
        # el icono va en la punta del muelle, sobre el agua, para no tapar el pueblo
        l['position'] = [round(py, 3), round(px, 3)]
        # los ferris salen de la punta del muelle
        for rt in d['rutas']:
            for i in (0, -1):
                e = rt['pts'][i]
                if math.hypot(e[0] - viejo[0], e[1] - viejo[1]) < 0.3:
                    rt['pts'][i] = [round(py, 3), round(px, 3)]
        print(f"{l['name']}: {tipo}, coste {coste:.2f}")
d['infraestructuras'] = infra
json.dump(d, open(T, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(infra), 'infraestructuras')
