# Generador del Mapa Nacional

Scripts que producen el mapa de `/maps`. Se ejecutan en este orden, desde esta carpeta, con Python 3 y `numpy scipy shapely pyproj scikit-image pyarrow`:

1. `relieve.py`: relieve inventado (costas, montañas, volcanes) y escorrentía de los ríos.
2. `regiones.py`, `base.py`: reparto en regiones y ampliación del plano a 1152 × 768 km.
3. `lugares.py`, `carreteras.py`, `rios.py`, `poligonos.py`, `fronteras.py`: ciudades, red viaria, ríos, lagos y fronteras.
4. `mosaicos.py`: mosaicos de imagen en `public/mapa/relieve`.
5. `urbes.py` (descarga de Overture Maps, datos de OpenStreetMap) y `urbano.py`: calles reales de cada capital en `public/mapa/ciudades`.
6. `datos.py`: aeropuertos, puertos, monumentos, picos, mares y rutas de ferri.

El resultado se reúne en `src/pages/mapa/territorio.json`. Los datos de calles proceden de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) a través de Overture Maps.
