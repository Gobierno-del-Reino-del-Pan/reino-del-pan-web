"""Suelo urbano: la costa pasa a casar con las calles reales de las capitales.

Las calles de las capitales vienen de datos reales y la costa del relieve es inventada y
suavizada (malla de 0,5 km), así que en varios frentes marítimos las calles quedaban sobre
el mar y los puertos, el tren o los edificios se colocaban encima de ellas. Este paso marca
como tierra (3 m sobre el mar) cada celda del relieve que las calles cubren en buena parte.

Se ejecuta desde la carpeta de trabajo, antes de mosaicos.py y de ajustes.py:
    python3 suelo_urbano.py
Parte siempre de `A_orig.npy` (la primera vez la crea a partir de `A.npy`), así que se puede repetir.
"""
import json, os, shutil
import numpy as np
from scipy import ndimage as ndi
from skimage.draw import line as trazo

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
T = os.path.join(RAIZ, 'src/pages/mapa/territorio.json')
if not os.path.exists('A_orig.npy'):
    shutil.copy('A.npy', 'A_orig.npy')
A = np.load('A_orig.npy')
HK, G = 768, 0.1
ocupado = np.zeros((int(HK / G), int(1152 / G)), bool)
d = json.load(open(T))
for c in d['ciudades']:
    if not c['capital']: continue
    j = json.load(open(os.path.join(RAIZ, 'public/mapa/ciudades', c['id'] + '.json')))
    cy, cx = j['centro']
    for clase, lista in j['calles'].items():
        if clase in ('pedestrian',): continue  # paseos marítimos y muelles: no ganan tierra
        for delta in lista:
            a = np.cumsum(np.array(delta, float).reshape(-1, 2), axis=0) / 1000 + [cx, cy]
            fil = ((HK - a[:, 1]) / G).astype(int); col = (a[:, 0] / G).astype(int)
            for i in range(len(a) - 1):
                rr, cc = trazo(fil[i], col[i], fil[i + 1], col[i + 1])
                ok = (rr >= 0) & (rr < ocupado.shape[0]) & (cc >= 0) & (cc < ocupado.shape[1])
                ocupado[rr[ok], cc[ok]] = True
# manzanas: las calles engordadas 100 m y cerradas, sin rellenar dársenas ni bahías grandes
urbano = ndi.binary_closing(ndi.binary_dilation(ocupado, iterations=1), iterations=2)
# fracción urbana de cada celda de 0,5 km
k = int(round(0.5 / G))
fr = urbano[:A.shape[0] * k, :A.shape[1] * k].reshape(A.shape[0], k, A.shape[1], k).mean(axis=(1, 3))
nuevo = (fr > 0.3) & (A <= 0)
A2 = np.where(nuevo, 0.003, A).astype(A.dtype)
np.save('A.npy', A2)
print(int(nuevo.sum()), 'celdas de 0,5 km pasan a ser tierra (', round(nuevo.sum() * 0.25, 1), 'km² )')
