"""Mosaicos del relieve: niveles 0-3 (el 3 a 125 m por píxel)."""
import numpy as np, os, shutil
from PIL import Image
from scipy import ndimage as ndi
from base import *
A0 = np.load('A.npy')
F = 4                     # 0.125 km por píxel
KP = KM / F
f32 = np.float32
A = ndi.zoom(A0, F, order=3).astype(f32); h, w = A.shape
def ruido(km, seed):
    """Ruido suave con detalle de unos `km` kilómetros."""
    e = max(1, int(round(km / KP)))
    r = np.random.default_rng(seed); g = r.standard_normal((h // e + 3, w // e + 3)).astype(f32)
    return ndi.zoom(g, e, order=3)[:h, :w]
# máscara de tierra suavizada (la misma que usan los ajustes de puertos)
suelo = ndi.zoom(ndi.gaussian_filter((A0 > 0).astype(f32), 0.9), F, order=3).astype(f32)
tierra = suelo > 0.5
alfa_costa = np.clip((suelo - 0.5) * 6 + 0.5, 0, 1)[..., None]
A = np.where(tierra, np.maximum(A, 0.002), 0).astype(f32)
A = np.where(tierra, A + (0.004 * ruido(1.5, 1) + 0.0009 * ruido(0.75, 2)) * np.clip(A * 4, 0.2, 1.5), 0)
A = np.where(tierra, np.maximum(A, 0.001), 0).astype(f32)
m = ndi.gaussian_filter(A * 1000, 1.2); del A
gy, gx = np.gradient(m, KP * 1000)
az, el = np.radians(315), np.radians(42)
sl = np.arctan(np.hypot(gx, gy) * 5); asp = np.arctan2(-gx, gy)
hs = np.clip(np.sin(el) * np.cos(sl) + np.cos(el) * np.sin(sl) * np.cos(az - asp), 0, 1).astype(f32)
pend = np.hypot(gx, gy).astype(f32); del gx, gy, sl
def ramp(v, stops):
    xs = [s[0] for s in stops]; out = np.zeros(v.shape + (3,), f32)
    for ch in range(3): out[..., ch] = np.interp(v, xs, [s[1][ch] for s in stops])
    return out
humedad = ruido(16, 3) + 0.5 * ruido(4, 4)
base = ramp(m, [(0, (160, 196, 132)), (80, (170, 200, 138)), (300, (182, 204, 144)), (700, (206, 204, 156)), (1200, (196, 174, 138)), (1900, (165, 150, 135)), (2600, (176, 170, 164)), (3200, (236, 236, 238))])
Ykm = (HK - np.arange(h, dtype=f32)[:, None] * KP)
seco = (np.clip((300 - Ykm) / 300, 0, 1) * 0.5 + np.clip(-humedad * 0.3, 0, 0.4))[..., None]
base = base * (1 - seco * 0.25) + np.array([214, 200, 150], f32) * (seco * 0.25); del seco
# cultivos: parcelas rectangulares (0,3-0,9 km) con orientación que cambia por comarcas
yy, xx = np.mgrid[0:h, 0:w].astype(f32) * KP
ang = 0.6 * ruido(40, 31) + 0.25 * ruido(10, 32)
u = xx * np.cos(ang) + yy * np.sin(ang); v = -xx * np.sin(ang) + yy * np.cos(ang); del xx, yy, ang
iu = np.floor(u / 2.2).astype(np.int64); iv = np.floor(v / 1.4).astype(np.int64)
borde_p = ((u / 2.2) % 1 < 0.03) | ((v / 1.4) % 1 < 0.04); del u, v
tono = (((iu * 73856093) ^ (iv * 19349663)) % 997).astype(f32) / 997 - 0.5; del iu, iv
llano = np.clip((350 - m) / 250, 0, 1) * tierra * np.clip(0.8 + 0.6 * ruido(6, 33), 0, 1)
cult = ramp(tono, [(-0.5, (196, 188, 128)), (-0.15, (176, 196, 122)), (0.2, (150, 184, 110)), (0.5, (204, 196, 150))])
k = (llano * 0.55)[..., None]
base = base * (1 - k) + cult * k; del cult
base = base * (1 - (borde_p * llano * 0.04)[..., None]); del borde_p, tono, k
# bosques
dens = humedad * 0.8 + np.clip(pend * 3, 0, 0.6) + np.clip((m - 150) / 900, 0, 0.5) - 0.55 + 0.35 * ruido(0.75, 9) + 0.12 * ruido(0.25, 10)
dens = np.where((m > 20) & (m < 2000), dens, -1); del humedad
fbm_ = np.clip(dens * 2.2, 0, 1); del dens
tex = np.clip(0.5 + 0.5 * ruido(0.15, 6), 0, 1)[..., None]
verde = np.array([92, 132, 84], f32) * (0.86 + 0.26 * tex); del tex
fb = (ndi.gaussian_filter(fbm_, 1.5) * 0.7)[..., None]
base = base * (1 - fb) + verde * fb; del verde, fb
# roca en pendientes fuertes
roca = np.clip((pend - 0.55) * 2, 0, 0.6)[..., None]
base = base * (1 - roca) + np.array([150, 140, 130], f32) * roca; del roca
# nieve solo en cumbres amplias: se mira la altura media del entorno (~1,5 km)
ms = ndi.gaussian_filter(m, 1.5 / KP)
nieve = np.clip((ms - 2500 + np.where(asp > 0, 0, 200)) / 450, 0, 1)
nieve = ndi.gaussian_filter(nieve, 2)[..., None]
base = base * (1 - nieve) + np.array([246, 247, 250], f32) * nieve; del nieve, ms
# playas
dist_mar = ndi.distance_transform_edt(tierra).astype(f32) * KP
playa = (tierra & (dist_mar < 0.5) & (m < 15) & (ruido(2, 7) > 0.2))[..., None] * 0.75
base = base * (1 - playa) + np.array([232, 220, 178], f32) * playa; del playa, dist_mar
img = base * (0.62 + 0.55 * hs)[..., None]; del base, hs
# mar: solo depende de la distancia a la costa; acaba en el color del fondo
FONDO = np.array([84, 137, 182], f32)
dmar = ndi.distance_transform_edt(~tierra).astype(f32) * KP
prof = np.clip(dmar / 75, 0, 1); prof = prof * prof * (3 - 2 * prof)
mar = ramp(prof, [(0, (150, 204, 222)), (0.25, (118, 176, 210)), (0.6, (96, 152, 194)), (1, tuple(FONDO))])
somero = (np.exp(-dmar / 2.0) * 0.45)[..., None]
mar = mar * (1 - somero) + np.array([182, 224, 228], f32) * somero
mar = mar * (1 + (0.02 * ruido(12, 8) + 0.01 * ruido(3, 18))[..., None] * (1 - prof[..., None]))
del dmar, prof, somero
img = img * alfa_costa + mar * (1 - alfa_costa); del mar
# junto al borde del plano el mar llega exactamente al color del fondo: sin marco
H_, W_ = img.shape[:2]
by = np.minimum(np.arange(H_), H_ - 1 - np.arange(H_)).astype(f32) * KP
bx = np.minimum(np.arange(W_), W_ - 1 - np.arange(W_)).astype(f32) * KP
borde = np.clip(np.minimum(by[:, None], bx[None, :]) / 40, 0, 1)
borde = borde * borde * (3 - 2 * borde)
k = ((1 - borde) * (1 - alfa_costa[..., 0] if alfa_costa.ndim == 3 else 1 - alfa_costa))[..., None]
img = img * (1 - k) + FONDO * k; del by, bx, borde, k
# costa: línea fina sobre la máscara de tierra
linea = np.clip(1 - np.abs(suelo - 0.5) * 9, 0, 1)[..., None] * 0.2
img = img * (1 - linea) + np.array([60, 70, 60], f32) * linea
img = np.clip(img, 0, 255).astype(np.uint8)
im = Image.fromarray(img); del img
im.resize((w // 2, h // 2), Image.LANCZOS).save('relieve_full.png')
out = 'tiles'
shutil.rmtree(out, ignore_errors=True)
for z, f in [(3, 1), (2, 2), (1, 4), (0, 8)]:
    I = im if f == 1 else im.resize((w // f, h // f), Image.LANCZOS)
    for ty in range(0, (I.height + 255) // 256):
        for tx in range(0, (I.width + 255) // 256):
            t = Image.new('RGB', (256, 256), tuple(int(v) for v in FONDO)); t.paste(I.crop((tx * 256, ty * 256, min(I.width, tx * 256 + 256), min(I.height, ty * 256 + 256))), (0, 0))
            d = f'{out}/{z}/{tx}'; os.makedirs(d, exist_ok=True); t.save(f'{d}/{ty}.webp', quality=80 if z == 3 else 82, method=6)
    print(z, I.size)
np.save('bosque.npy', (fbm_ > 0.5)[::8, ::8])
