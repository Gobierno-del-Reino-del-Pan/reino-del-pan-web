"""Quita la línea fina que aparecía en el borde derecho e inferior del plano.

Las teselas de la última columna y la última fila terminan en relleno del color del
fondo. Al comprimirlas en WebP con pérdida, la unión entre el mar y el relleno dejaba
una franja un poco más oscura. Este paso pone el mar abierto de esas teselas
exactamente del color del fondo y las guarda sin pérdida.

Uso: python3 scripts/mapa/bordes.py public/mapa/relieve
"""
import os, sys
import numpy as np
from PIL import Image

FONDO = np.array([84, 137, 182])
raiz = sys.argv[1]
cambiadas = 0
for z in sorted(os.listdir(raiz), key=int):
    xs = sorted(int(x) for x in os.listdir(f'{raiz}/{z}'))
    ys = sorted(int(f[:-5]) for f in os.listdir(f'{raiz}/{z}/{xs[0]}'))
    for x in xs:
        for y in ys:
            if x != xs[-1] and y != ys[-1]:
                continue
            p = f'{raiz}/{z}/{x}/{y}.webp'
            a = np.asarray(Image.open(p).convert('RGB')).astype(int)
            abierto = np.abs(a - FONDO).max(axis=2) <= 6
            a[abierto] = FONDO
            Image.fromarray(a.astype(np.uint8)).save(p, lossless=True, method=6)
            cambiadas += 1
print('teselas de borde:', cambiadas)
