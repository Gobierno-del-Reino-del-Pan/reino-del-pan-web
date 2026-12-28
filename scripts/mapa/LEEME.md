# Generador del Mapa Nacional

Scripts que producen el mapa de `/maps`. Se ejecutan en este orden, desde esta carpeta, con Python 3 y `numpy scipy shapely pyproj scikit-image pyarrow`:

1. `relieve.py`: relieve inventado (costas, montañas, volcanes) y escorrentía de los ríos.
2. `regiones.py`, `base.py`: reparto en regiones y ampliación del plano a 1152 × 768 km.
3. `lugares.py`, `carreteras.py`, `rios.py`, `poligonos.py`, `fronteras.py`: ciudades, red viaria, ríos, lagos y fronteras.
4. `mosaicos.py`: mosaicos de imagen en `public/mapa/relieve`, niveles 0 a 3 (el 3 a 125 m por píxel). El mar solo depende de la distancia a la costa y acaba, junto al borde del plano, en el color de fondo exacto (84, 137, 182), para que no se vea ningún marco.
5. `urbes.py` (descarga de Overture Maps, datos de OpenStreetMap) y `urbano.py`: calles reales de cada capital en `public/mapa/ciudades`.
6. `datos.py`: aeropuertos, puertos, monumentos, picos, mares y rutas de ferri.
7. `ajustes.py territorio_base.json`: retoques finales sobre el territorio generado. Lleva los puertos a la costa, hace que las carreteras entren hasta una avenida principal de cada ciudad, traza los ferris por el agua y saca a tierra los lugares que caían en el mar. `territorio_base.json` es el `territorio.json` anterior a los ajustes, así que el paso se puede repetir.

El resultado se reúne en `src/pages/mapa/territorio.json`. Los datos de calles proceden de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) a través de Overture Maps.
