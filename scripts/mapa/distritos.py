"""Límites de distrito y nombres de calles de las capitales.

Se ejecuta después de copiar los planos de urbano.py a public/mapa/ciudades:
    python3 scripts/mapa/distritos.py
Añade a cada public/mapa/ciudades/<id>.json:
- distritos: [{nombre, anillos (metros, codificación delta), rotulo [x, y]}]
  Cada distrito crece desde su lugar emblemático por la mancha urbana; cruzar una avenida o
  un río cuesta mucho, así que los límites acaban sobre ellos. Lo que queda a más de unos
  3 km de cualquier ancla no es de ningún distrito (afueras).
- nombres: [{n, x, y, a, k}] rótulos de las calles principales (posición en metros, ángulo en
  grados y clase), varios por calle a lo largo de su recorrido.
Los nombres son inventados, con temática de pan y con el idioma de cada ciudad.
"""
import json, math, os, random
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import box, LineString, Polygon, MultiPolygon
from shapely.ops import unary_union
from skimage.draw import line as trazo, polygon as relleno
from skimage.graph import MCP_Geometric

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CIUDADES = os.path.join(RAIZ, 'public/mapa/ciudades')
T = json.load(open(os.path.join(RAIZ, 'src/pages/mapa/territorio.json')))
LUGARES = {l['name']: l['position'] for l in T['lugares']}

DISTRITOS = {
    'pantopia': [('Centro Real', 'Palacio del Estado'), ('Paseo Nacional', 'Plaza de las Regiones'),
                 ('Parque del Buen Horno', 'Parque del Buen Horno'), ('Distrito Martini', 'Estadio Martini City'),
                 ('Barrio de la Gavilla', 'Torre de la Gavilla')],
    'pimbolandia': [('Ensanche', 'Plaza de Pimbo'), ('La Diagonal', 'Parque del Mosaico'),
                    ('Barrio Viejo', 'Templo de la Masa Madre'), ('Puerto', 'Puerto de Pimbolandia'),
                    ('Anfiteatro', 'Anfiteatro Antiguo')],
    'vila-croissant': [('Los Muelles', 'Puerto de Vila-Croissant'), ('Espejo de Agua', 'Plaza del Espejo de Agua'),
                       ('Santa Hojaldra', 'Catedral de Santa Hojaldra'), ('Casco Viejo', 'Catedral Vieja')],
    'pretzelopolis': [('Centro Alto', 'Torre del Estado'), ('Gran Parque Central', 'Gran Parque Central'),
                      ('Distrito Financiero', 'Plaza de las Luces'), ('Plaza Mayor Dorada', 'Plaza Mayor Dorada')],
    'chinpan': [('Parque Avenida', 'Parque Avenida'), ('Torre del Reloj', 'Torre del Reloj'),
                ('Distrito de los Jardines', 'Palacio de los Jardines'), ('Estación Central del Sur', 'Estación Central del Sur')],
    'arepa': [('Avenida de la República', 'Obelisco de Arepa'), ('Casa Dorada', 'Casa Dorada'),
              ('Barrio del Puerto', 'Estadio del Puerto'), ('Muelle del Fin del Mundo', 'Muelle del Fin del Mundo')],
}

# ——— Nombres de calles: tipo de vía según la clase y un tema de panadería por ciudad ———
TEMAS = {
    'es': ['del Trigo', 'de la Hogaza', 'del Centeno', 'de la Espiga', 'de los Panaderos', 'de la Masa Madre',
           'del Horno', 'de la Levadura', 'de la Molienda', 'del Molino', 'de la Harina', 'de la Miga',
           'de la Corteza', 'del Candeal', 'de la Rosca', 'de la Tahona', 'del Obrador', 'de la Artesa',
           'de la Gavilla', 'de las Eras', 'de los Hornos', 'del Salvado', 'de la Cebada', 'de la Avena',
           'de la Torta', 'del Mollete', 'de la Bollería', 'de la Panera', 'de la Hornacina', 'de la Trilla',
           'de los Molineros', 'de la Simiente', 'del Granero', 'de la Era Alta', 'de la Cosecha', 'de la Siega',
           'del Pan Dulce', 'de la Fermentación', 'del Rodillo', 'de la Pala', 'del Tamiz', 'de la Masera'],
    'ca': ['del Forn', 'del Blat', 'de la Farina', 'de la Coca', 'dels Forners', 'del Molí', 'del Llevat',
           'de la Fleca', 'de la Mola', 'de la Crosta', 'de la Molla', 'del Sègol', 'de les Eres', 'de la Sitja',
           'del Pa de Pagès', 'de la Pastera', 'dels Moliners', 'de la Garba', 'de la Collita', 'de la Panera',
           'del Graner', 'de la Massa Mare', 'de la Llesca', 'de la Coca de Recapte', 'del Panellet', 'de la Pala'],
    'fr': ['du Croissant', 'de la Brioche', 'du Beurre', 'de la Boulangerie', 'du Levain', 'des Meuniers',
           'du Four', 'de la Farine', 'des Viennoiseries', 'de la Baguette', 'du Pain Perdu', 'de la Mie',
           'de la Croûte', 'du Fournil', 'du Moulin', 'des Blés', 'du Seigle', 'de la Fougasse', 'des Glaneurs',
           'de la Gerbe', 'du Pétrin', 'de la Miche', 'des Moissons', 'du Feuilletage', 'de la Galette'],
    'en': ['Rye', 'Bagel', 'Sourdough', 'Pretzel', 'Wheat', 'Mill', 'Oven', 'Yeast', 'Crust', 'Barley', 'Granary',
           'Loaf', 'Muffin', 'Crumpet', 'Bakehouse', 'Harvest', 'Millstone', 'Hearth', 'Biscuit', 'Bun', 'Toast',
           'Bran', 'Flour', 'Kneader', 'Pumpernickel', 'Brioche', 'Cracker', 'Sesame', 'Poppy', 'Malt'],
    'ja': ['Mochi', 'Kome', 'Shokupan', 'Anpan', 'Melonpan', 'Komugi', 'Kamado', 'Sakura', 'Inaho', 'Kinako',
           'Dango', 'Senbei', 'Kurumi', 'Goma', 'Yuzu', 'Matcha', 'Azuki', 'Kurogoma', 'Hokkaido', 'Hoshi',
           'Tsuki', 'Kiri', 'Ume', 'Kaede', 'Momiji', 'Shiro', 'Kaze', 'Hikari'],
    'ar': ['de la Arepa', 'del Maíz', 'del Budare', 'de la Cachapa', 'del Casabe', 'de la Yuca', 'de la Chipa',
           'de la Harina de Maíz', 'del Pilón', 'de la Mazorca', 'del Bollo', 'de la Hallaca', 'del Choclo',
           'de la Empanada', 'de la Torta Frita', 'del Pan de Jamón', 'de la Masa', 'del Fogón', 'del Comal',
           'de la Molienda', 'de los Maizales', 'del Sorgo', 'de la Tortilla', 'del Pan Criollo', 'de la Panela'],
}
IDIOMA = {'pantopia': 'es', 'pimbolandia': 'ca', 'vila-croissant': 'fr', 'pretzelopolis': 'en', 'chinpan': 'ja', 'arepa': 'ar'}

def nombre_calle(idioma, tema, clase):
    grande = clase in ('motorway', 'trunk', 'primary')
    if idioma == 'es': return (('Avenida ' if grande else 'Calle ') + tema)
    if idioma == 'ar': return (('Avenida ' if grande else 'Calle ') + tema)
    if idioma == 'ca': return (('Avinguda ' if grande else 'Carrer ') + tema)
    if idioma == 'fr': return (('Boulevard ' if grande else 'Rue ') + tema)
    if idioma == 'en': return tema + (' Avenue' if grande else ' Street')
    return tema + ('-ōdōri' if grande else '-dōri')

def decod(delta):
    a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0)
    return a  # metros relativos al centro

def cod(pts):
    q = np.round(np.asarray(pts)).astype(int)
    d = np.diff(np.vstack([[0, 0], q]), axis=0)
    return d.ravel().tolist()

G = 50.0  # metros por celda

def procesar(cid):
    f = os.path.join(CIUDADES, cid + '.json')
    j = json.load(open(f))
    cy, cx = j['centro']
    R = (j.get('radio', 9) + 1) * 1000
    n = int(2 * R / G)
    def rc(x, y):  # metros locales → fila, columna
        return ((R - y) / G).astype(int), ((x + R) / G).astype(int)
    calle = np.zeros((n, n), bool)
    barrera = np.zeros((n, n), bool)
    for clase, lista in j['calles'].items():
        for delta in lista:
            a = decod(delta)
            r, c = rc(a[:, 0], a[:, 1])
            for i in range(len(a) - 1):
                rr, cc = trazo(r[i], c[i], r[i + 1], c[i + 1])
                ok = (rr >= 0) & (rr < n) & (cc >= 0) & (cc < n)
                calle[rr[ok], cc[ok]] = True
                if clase in ('motorway', 'trunk', 'primary', 'secondary'):
                    barrera[rr[ok], cc[ok]] = True
    for delta in j['agua']:
        a = decod(delta); r, c = rc(a[:, 0], a[:, 1])
        rr, cc = relleno(r, c, (n, n)); barrera[rr, cc] = True
    # mancha urbana: calles engordadas y huecos rellenos
    mancha = ndi.binary_closing(ndi.binary_dilation(calle, iterations=3), iterations=4)
    mancha = ndi.binary_fill_holes(mancha)
    coste = np.where(mancha, 1.0, np.inf)
    coste = np.where(barrera & mancha, 14.0, coste)
    anclas = []
    for nombre, lugar in DISTRITOS.get(cid, []):
        y, x = LUGARES[lugar]
        lx, ly = (x - cx) * 1000, (y - cy) * 1000
        r, c = int((R - ly) / G), int((lx + R) / G)
        # el ancla, sobre la mancha más cercana
        if not mancha[r, c]:
            rr, cc = np.nonzero(mancha); k = np.argmin((rr - r) ** 2 + (cc - c) ** 2); r, c = rr[k], cc[k]
        anclas.append((nombre, r, c))
    costes = []
    for _, r, c in anclas:
        m = MCP_Geometric(coste)
        cum, _ = m.find_costs([(r, c)])
        costes.append(cum)
    costes = np.stack(costes)
    etiqueta = np.argmin(costes, axis=0)
    LIMITE = 3200 / G * 1.0  # unos 3,2 km de calle sin cruzar avenidas
    dentro = (costes.min(axis=0) < LIMITE) & mancha
    distritos = []
    for i, (nombre, r0, c0) in enumerate(anclas):
        mascara = ndi.binary_opening(dentro & (etiqueta == i), iterations=2)
        lab, k = ndi.label(mascara)
        if k == 0: continue
        # solo la pieza que contiene (o está más cerca de) el ancla
        trozo = lab == (lab[r0, c0] if lab[r0, c0] else np.bincount(lab.ravel())[1:].argmax() + 1)
        cajas = []
        for fila in range(n):
            cols = np.flatnonzero(trozo[fila])
            if not len(cols): continue
            cortes = np.flatnonzero(np.diff(cols) > 1)
            ini = np.r_[cols[0], cols[cortes + 1]]; fin = np.r_[cols[cortes], cols[-1]]
            y1 = R - fila * G; y0 = y1 - G
            for a, b in zip(ini, fin):
                cajas.append(box(a * G - R, y0, (b + 1) * G - R, y1))
        g = unary_union(cajas).buffer(60, join_style=1).buffer(-60, join_style=1).simplify(25)
        polis = [g] if isinstance(g, Polygon) else list(g.geoms) if isinstance(g, MultiPolygon) else []
        anillos = []
        for p in polis:
            if p.area < 0.05e6: continue
            anillos.append(cod(p.exterior.coords))
            for h in p.interiors:
                if Polygon(h).area > 0.05e6: anillos.append(cod(h.coords))
        if not anillos: continue
        pr = g.representative_point()
        distritos.append(dict(nombre=nombre, anillos=anillos, rotulo=[round(pr.x), round(pr.y)]))
    j['distritos'] = distritos
    j['nombres'] = nombres(j, cid)
    json.dump(j, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(cid, [(d['nombre'], len(d['anillos'])) for d in distritos], len(j['nombres']), 'rótulos de calle')

def nombres(j, cid):
    """Une los tramos de las calles principales en calles completas y les pone nombre."""
    idioma = IDIOMA.get(cid, 'es')
    temas = TEMAS[idioma][:]
    random.Random(cid).shuffle(temas)
    tramos = []
    for clase in ('trunk', 'primary', 'secondary'):
        for delta in j['calles'].get(clase, []):
            a = decod(delta)
            if len(a) >= 2: tramos.append((clase, a))
    # grafo por extremos (redondeados a 8 m)
    clave = lambda p: (round(p[0] / 8), round(p[1] / 8))
    usado = [False] * len(tramos)
    por_extremo = {}
    for i, (_, a) in enumerate(tramos):
        por_extremo.setdefault(clave(a[0]), []).append(i)
        por_extremo.setdefault(clave(a[-1]), []).append(i)
    def rumbo(p, q):
        return math.atan2(q[1] - p[1], q[0] - p[0])
    def seguir(pts, clase):
        """Alarga la cadena por su final mientras haya un tramo que siga casi recto."""
        while True:
            fin = pts[-1]; dir0 = rumbo(pts[-2], pts[-1])
            mejor = None
            for i in por_extremo.get(clave(fin), []):
                if usado[i] or tramos[i][0] != clase: continue
                a = tramos[i][1]
                if clave(a[-1]) == clave(fin): a = a[::-1]
                giro = abs((rumbo(a[0], a[1]) - dir0 + math.pi) % (2 * math.pi) - math.pi)
                if giro < math.radians(35) and (mejor is None or giro < mejor[0]): mejor = (giro, i, a)
            if not mejor: return pts
            usado[mejor[1]] = True
            pts = np.vstack([pts, mejor[2][1:]])
    cadenas = []
    for i, (clase, a) in enumerate(tramos):
        if usado[i]: continue
        usado[i] = True
        pts = seguir(a, clase)
        pts = seguir(pts[::-1], clase)[::-1]
        largo = LineString(pts).length
        if largo >= 900: cadenas.append((largo, clase, pts))
    cadenas.sort(key=lambda t: -t[0])
    out = []
    for k, (largo, clase, pts) in enumerate(cadenas[:len(temas)]):
        nombre = nombre_calle(idioma, temas[k], clase)
        linea = LineString(pts)
        # un rótulo cada ~1,6 km, en el tramo más recto a su alrededor
        cuantos = max(1, int(largo // 1600))
        for t in range(cuantos):
            s = largo * (t + 0.5) / cuantos
            p = linea.interpolate(s); a = linea.interpolate(max(0, s - 120)); b = linea.interpolate(min(largo, s + 120))
            ang = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
            if ang > 90: ang -= 180
            if ang < -90: ang += 180
            out.append(dict(n=nombre, x=round(p.x), y=round(p.y), a=round(ang, 1), k=clase))
    return out

for cid in DISTRITOS:
    procesar(cid)
