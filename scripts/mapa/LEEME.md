# Generador del Mapa Nacional

Scripts que producen el mapa de `/maps`. Se ejecutan en este orden, desde esta carpeta, con Python 3 y `numpy scipy shapely pyproj scikit-image pyarrow`:

1. `relieve.py`: relieve inventado (costas, montañas, volcanes) y escorrentía de los ríos.
2. `regiones.py`, `base.py`: reparto en regiones y ampliación del plano a 1152 × 768 km.
3. `lugares.py`, `carreteras.py`, `rios.py`, `poligonos.py`, `fronteras.py`: ciudades, red viaria, ríos, lagos y fronteras.
4. `mosaicos.py`: mosaicos de imagen en `public/mapa/relieve`, niveles 0 a 3 (el 3 a 125 m por píxel). Antes, `suelo_urbano.py` marca como tierra el suelo que ocupan las calles de las capitales (parte siempre de `A_orig.npy`), para que la costa case con la ciudad. Después, `mosaicos4.py` genera el nivel 4 (62,5 m por píxel) por franjas, con las mismas fórmulas y semillas, para que el fondo siga nítido al acercarse; admite `--franjas a b` para repartir el trabajo en varios procesos. El mar solo depende de la distancia a la costa y acaba, junto al borde del plano, en el color de fondo exacto (84, 137, 182), para que no se vea ningún marco. Por último, `bordes.py public/mapa/relieve` deja el mar abierto de la última columna y la última fila de teselas en ese color exacto y las guarda sin pérdida: si no, la compresión dejaba una línea fina en el borde derecho e inferior.
5. `urbes.py` (descarga de Overture Maps, datos de OpenStreetMap) y `urbano.py`: calles reales de cada capital en `public/mapa/ciudades`.
6. `datos.py`: aeropuertos, puertos, monumentos, picos, mares y rutas de ferri.
7. `ajustes.py territorio_base.json`: retoques finales sobre el territorio generado. Lleva los puertos a la costa, hace que las carreteras entren hasta una avenida principal de cada ciudad, traza los ferris por el agua y saca a tierra los lugares que caían en el mar. `territorio_base.json` es el `territorio.json` anterior a los ajustes, así que el paso se puede repetir.

El resultado se reúne en `src/pages/mapa/territorio.json`. Los datos de calles proceden de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) a través de Overture Maps.

## Provincias y nombres de las vías

Después de `ajustes.py`, desde la misma carpeta de trabajo:

    python3 /ruta/al/repo/scripts/mapa/provincias.py

Reparte cada región en provincias (la lista está al principio del script) y renombra las vías:
regionales con el código de su región (RB, RP, RC, RZ, RS, RA), provinciales con el de su provincia
y corredores de ciudad con dos letras de la capital y 30 (PN-30, PB-30…).

## Infraestructuras, ferrocarril y detalle de núcleos

Después de `provincias.py`, desde la misma carpeta de trabajo (la que tiene `A.npy` y `bosque.npy`), en este orden:

1. `infraestructuras.py`: aeropuertos y puertos con su planta, en tierra o ganados al mar, sin pisar calles, cada uno con su vial de acceso.
2. `ferrocarril.py`: líneas de alta velocidad y convencionales, túneles, viaductos y puentes sobre los ríos.
3. `viario.py`: variantes; las autovías, supervías y N4 rodean los municipios en vez de cruzarlos, y el trazado viejo se guarda como travesía.
4. `enlaces.py`: enlaces de autovía (diamante o trébol).
5. `distritos.py` (desde la raíz del repositorio; solo hace falta después de `urbano.py`): límites de distrito y nombres de calles de las capitales.
6. `pueblos.py`: plano de cada municipio (calle mayor, travesía, manzanas, plaza, parque, polígono y zona comercial en los grandes) y parcelas agrícolas alrededor de todos los núcleos.
7. `singulares.py`: planta de los edificios señalados de las capitales y ríos que siguen por dentro de la ciudad.
8. `pistachar.py`: lugares añadidos a mano en pueblos. Dibuja el Castillo de Latveria y, en El Pistachar, la Fábrica Nacional de Pistachos, el campo y el bosque de pistachos, y los da de alta como lugares. Parte de la copia original de cada pueblo, así que se puede repetir.
9. `rio_salado.py`: el Río Salado Chico. Nace tierra adentro, baja entre la N4-53 y la TH-11, pasa al este de la Fábrica Nacional de Pistachos, cruza El Pistachar y desemboca en el mar. Escribe el río (con nombre y rótulo) en `territorio.json`, su cauce en el plano del pueblo y el puente de la TH-11. Se puede repetir.
8. `afueras.py`: parques comerciales junto a los enlaces de entrada a las capitales, con sus vías de servicio.

Cada paso se puede repetir: todos parten de lo que deja `ajustes.py` o de los planos que regenera el paso anterior.

El rumbo de los ferris lo calcula `ajustes.py` por el agua; si al suavizarlo una línea pisara un cabo, se suaviza menos hasta que todo el trayecto queda en el mar.
