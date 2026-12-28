"""Mosaicos del relieve, nivel 4 (62,5 m por píxel), generados por franjas.

El nivel 4 entero no cabe en memoria (18432 × 12288 píxeles), así que se pinta en franjas
de 256 filas con margen. Usa las mismas fórmulas, semillas y ruido que mosaicos.py (niveles
0-3): cada campo se muestrea sobre la misma malla gruesa con la misma interpolación, de modo
que el nivel 4 es el nivel 3 con más detalle y no se nota el salto al acercarse. Añade una
octava fina de ruido en los bordes de bosque y en la textura.

Se ejecuta desde la carpeta de trabajo, después de mosaicos.py:
    python3 mosaicos4.py            (escribe tiles/4/x/y.webp)
    python3 mosaicos4.py --nivel 3 --franjas 10 12   (comprobación contra el nivel 3)
"""
import argparse, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ap = argparse.ArgumentParser()
ap.add_argument('--nivel', type=int, default=4)
ap.add_argument('--franjas', type=int, nargs=2, default=None)
args = ap.parse_args()
S = 2 ** (args.nivel - 3)          # píxeles del nivel pedido por píxel del nivel 3
f32 = np.float32
HK = 768
A0 = np.load('A.npy').astype(f32)
H3, W3 = A0.shape[0] * 4, A0.shape[1] * 4      # nivel 3: 0,125 km por píxel
KP3 = 0.125
KP = KP3 / S
H, W = H3 * S, W3 * S
FONDO = np.array([84, 137, 182], f32)
PAD = 160 * S // 2 + 32

# campos gruesos, prefiltrados una vez (equivalen a ndi.zoom(..., order=3) del nivel 3)
SA = ndi.spline_filter(A0, order=3)
SG = ndi.spline_filter(ndi.gaussian_filter((A0 > 0).astype(f32), 0.9), order=3)
def zoom_coord(o3, n_in, n_out):
    return o3 * (n_in - 1) / (n_out - 1)
_ruidos = {}
def ruido(km, seed, filas, cols):
    """Igual que mosaicos.py: ruido normal en una malla de `e` píxeles del nivel 3, ampliado."""
    e = max(1, int(round(km / KP3)))
    if (km, seed) not in _ruidos:
        r = np.random.default_rng(seed)
        g = r.standard_normal((H3 // e + 3, W3 // e + 3)).astype(f32)
        _ruidos[(km, seed)] = (ndi.spline_filter(g, order=3), g.shape, (g.shape[0] * e, g.shape[1] * e))
    sg, (ni, nj), (no_i, no_j) = _ruidos[(km, seed)]
    fi = zoom_coord(filas, ni, no_i); fj = zoom_coord(cols, nj, no_j)
    FI, FJ = np.meshgrid(fi, fj, indexing='ij')
    return ndi.map_coordinates(sg, [FI, FJ], order=3, prefilter=False, mode='nearest').astype(f32)
def fino(km, seed, filas, cols):
    """Octava extra, solo por encima del nivel 3 (malla en coordenadas de este nivel)."""
    e = max(1, int(round(km / KP)))
    r = np.random.default_rng(seed)
    g = r.standard_normal((H // e + 3, W // e + 3)).astype(f32)
    fi = (filas * S) / e; fj = (cols * S) / e
    FI, FJ = np.meshgrid(fi, fj, indexing='ij')
    return ndi.map_coordinates(g, [FI, FJ], order=3, mode='nearest').astype(f32)
def campo(spl, n_in, filas, cols):
    FI, FJ = np.meshgrid(zoom_coord(filas, n_in[0], H3), zoom_coord(cols, n_in[1], W3), indexing='ij')
    return ndi.map_coordinates(spl, [FI, FJ], order=3, prefilter=False, mode='nearest').astype(f32)
def ramp(v, stops):
    xs = [s[0] for s in stops]; out = np.zeros(v.shape + (3,), f32)
    for ch in range(3): out[..., ch] = np.interp(v, xs, [s[1][ch] for s in stops])
    return out

# distancia al mar (hasta 75 km): global, en el nivel 3, y se muestrea
if not os.path.exists('dmar3.npy'):
    suelo3 = ndi.zoom(ndi.gaussian_filter((A0 > 0).astype(f32), 0.9), 4, order=3) > 0.5
    np.save('dmar3.npy', (ndi.distance_transform_edt(~suelo3) * KP3).astype(f32)); del suelo3
DMAR3 = np.load('dmar3.npy', mmap_mode='r')

def franja(r0, r1):
    """Filas r0..r1 del nivel pedido, con margen PAD, todas las columnas."""
    a, b = max(0, r0 - PAD), min(H, r1 + PAD)
    filas = (np.arange(a, b, dtype=f32) + 0.5) / S - 0.5     # en píxeles del nivel 3
    cols = (np.arange(W, dtype=f32) + 0.5) / S - 0.5
    sh = (b - a, W)
    A = campo(SA, A0.shape, filas, cols)
    suelo = campo(SG, A0.shape, filas, cols)
    tierra = suelo > 0.5
    alfa_costa = np.clip((suelo - 0.5) * 6 + 0.5, 0, 1)[..., None]
    A = np.where(tierra, np.maximum(A, 0.002), 0).astype(f32)
    A = np.where(tierra, A + (0.004 * ruido(1.5, 1, filas, cols) + 0.0009 * ruido(0.75, 2, filas, cols)) * np.clip(A * 4, 0.2, 1.5), 0)
    A = np.where(tierra, np.maximum(A, 0.001), 0).astype(f32)
    m = ndi.gaussian_filter(A * 1000, 1.2 * S); del A
    gy, gx = np.gradient(m, KP * 1000)
    az, el = np.radians(315), np.radians(42)
    sl = np.arctan(np.hypot(gx, gy) * 5); asp = np.arctan2(-gx, gy)
    hs = np.clip(np.sin(el) * np.cos(sl) + np.cos(el) * np.sin(sl) * np.cos(az - asp), 0, 1).astype(f32)
    pend = np.hypot(gx, gy).astype(f32); del gx, gy, sl
    humedad = ruido(16, 3, filas, cols) + 0.5 * ruido(4, 4, filas, cols)
    base = ramp(m, [(0, (160, 196, 132)), (80, (170, 200, 138)), (300, (182, 204, 144)), (700, (206, 204, 156)), (1200, (196, 174, 138)), (1900, (165, 150, 135)), (2600, (176, 170, 164)), (3200, (236, 236, 238))])
    Ykm = (HK - (filas[:, None] + 0.5) * KP3).astype(f32)
    seco = (np.clip((300 - Ykm) / 300, 0, 1) * 0.5 + np.clip(-humedad * 0.3, 0, 0.4))[..., None]
    base = base * (1 - seco * 0.25) + np.array([214, 200, 150], f32) * (seco * 0.25); del seco
    # cultivos (mismas franjas que el nivel 3, en km)
    yy = (filas[:, None] * KP3).astype(f32); xx = (cols[None, :] * KP3).astype(f32)
    ang = 0.6 * ruido(40, 31, filas, cols) + 0.25 * ruido(10, 32, filas, cols)
    u = xx * np.cos(ang) + yy * np.sin(ang); v = -xx * np.sin(ang) + yy * np.cos(ang); del ang
    iu = np.floor(u / 2.2).astype(np.int64); iv = np.floor(v / 1.4).astype(np.int64)
    borde_p = ((u / 2.2) % 1 < 0.03) | ((v / 1.4) % 1 < 0.04); del u, v
    tono = (((iu * 73856093) ^ (iv * 19349663)) % 997).astype(f32) / 997 - 0.5; del iu, iv
    llano = np.clip((350 - m) / 250, 0, 1) * tierra * np.clip(0.8 + 0.6 * ruido(6, 33, filas, cols), 0, 1)
    cult = ramp(tono, [(-0.5, (196, 188, 128)), (-0.15, (176, 196, 122)), (0.2, (150, 184, 110)), (0.5, (204, 196, 150))])
    k = (llano * 0.55)[..., None]
    base = base * (1 - k) + cult * k; del cult
    base = base * (1 - (borde_p * llano * 0.04)[..., None]); del borde_p, tono, k
    # bosques: mismo campo, con una octava fina de borde por encima del nivel 3
    dens = humedad * 0.8 + np.clip(pend * 3, 0, 0.6) + np.clip((m - 150) / 900, 0, 0.5) - 0.55 + 0.35 * ruido(0.75, 9, filas, cols) + 0.12 * ruido(0.25, 10, filas, cols)
    if S > 1: dens = dens + 0.08 * fino(0.19, 11, filas, cols)
    dens = np.where((m > 20) & (m < 2000), dens, -1); del humedad
    fbm_ = np.clip(dens * 2.2, 0, 1); del dens
    tex = np.clip(0.5 + 0.5 * ruido(0.15, 6, filas, cols) + (0.12 * fino(0.125, 12, filas, cols) if S > 1 else 0), 0, 1)[..., None]
    verde = np.array([92, 132, 84], f32) * (0.86 + 0.26 * tex); del tex
    fb = (ndi.gaussian_filter(fbm_, 1.5 * S) * 0.7)[..., None]
    base = base * (1 - fb) + verde * fb; del verde, fb, fbm_
    roca = np.clip((pend - 0.55) * 2, 0, 0.6)[..., None]
    base = base * (1 - roca) + np.array([150, 140, 130], f32) * roca; del roca
    ms = ndi.gaussian_filter(m, 1.5 / KP)
    nieve = np.clip((ms - 2500 + np.where(asp > 0, 0, 200)) / 450, 0, 1)
    nieve = ndi.gaussian_filter(nieve, 2 * S)[..., None]
    base = base * (1 - nieve) + np.array([246, 247, 250], f32) * nieve; del nieve, ms
    dist_mar = ndi.distance_transform_edt(tierra).astype(f32) * KP
    playa = (tierra & (dist_mar < 0.5) & (m < 15) & (ruido(2, 7, filas, cols) > 0.2))[..., None] * 0.75
    base = base * (1 - playa) + np.array([232, 220, 178], f32) * playa; del playa, dist_mar
    img = base * (0.62 + 0.55 * hs)[..., None]; del base, hs
    FI, FJ = np.meshgrid(filas, cols, indexing='ij')
    dmar = ndi.map_coordinates(DMAR3, [np.clip(FI, 0, H3 - 1), np.clip(FJ, 0, W3 - 1)], order=1).astype(f32); del FI, FJ
    prof = np.clip(dmar / 75, 0, 1); prof = prof * prof * (3 - 2 * prof)
    mar = ramp(prof, [(0, (150, 204, 222)), (0.25, (118, 176, 210)), (0.6, (96, 152, 194)), (1, tuple(FONDO))])
    somero = (np.exp(-dmar / 2.0) * 0.45)[..., None]
    mar = mar * (1 - somero) + np.array([182, 224, 228], f32) * somero
    mar = mar * (1 + (0.02 * ruido(12, 8, filas, cols) + 0.01 * ruido(3, 18, filas, cols))[..., None] * (1 - prof[..., None]))
    del dmar, prof, somero
    img = img * alfa_costa + mar * (1 - alfa_costa); del mar
    by = np.minimum(filas, H3 - 1 - filas).astype(f32) * KP3
    bx = np.minimum(cols, W3 - 1 - cols).astype(f32) * KP3
    borde = np.clip(np.minimum(by[:, None], bx[None, :]) / 40, 0, 1)
    borde = borde * borde * (3 - 2 * borde)
    k = ((1 - borde) * (1 - alfa_costa[..., 0]))[..., None]
    img = img * (1 - k) + FONDO * k; del borde, k
    linea = np.clip(1 - np.abs(suelo - 0.5) * 9, 0, 1)[..., None] * 0.2
    img = img * (1 - linea) + np.array([60, 70, 60], f32) * linea
    if S > 1:
        # sin grano de un solo píxel: WebP lo borra en unos mosaicos y lo deja en otros,
        # y a mucho zoom eso se ve como costuras entre mosaicos
        img = ndi.gaussian_filter(img, (0.7, 0.7, 0))
    return np.clip(img[r0 - a: r1 - a], 0, 255).astype(np.uint8)

z = args.nivel
n_fr = H // 256
rango = range(*args.franjas) if args.franjas else range(n_fr)
for ty in rango:
    img = franja(ty * 256, ty * 256 + 256)
    for tx in range(W // 256):
        dd = f'tiles/{z}/{tx}'; os.makedirs(dd, exist_ok=True)
        Image.fromarray(img[:, tx * 256:(tx + 1) * 256]).save(f'{dd}/{ty}.webp', quality=78 if S == 1 else 90, method=6)
    print(f'franja {ty + 1}/{n_fr}', flush=True)
