# Fase VI · 3. Datos y migraciones

Revisión del 28 de diciembre de 2026, hecha con consultas de solo lectura y cifras agregadas.

## `sql/` frente a producción
He comprobado los 171 objetos que crean las migraciones 001–034: tablas, funciones, índices y disparadores. **Todos existen en producción.** El único que la búsqueda no encontraba, `dpi_privado`, es un esquema, no una tabla, y también existe.

## Filas huérfanas
No hay ninguna. He comprobado:
- duplicados en `verificados` (el mismo Discord o el mismo DPI dos veces);
- carnets, cuentas, fotos, trámites y suscripciones push sin DPI verificado;
- vehículos, viviendas, recibos, multas y huchas sin cuenta económica;
- transferencias programadas a nadie;
- mensajes de WhatUP de alguien que no es miembro del chat;
- chats sin miembros;
- documentos del Registro sin trámite.

Hay 55 DPI emitidos en la web que nadie ha vinculado en Discord. Es normal: se crean antes de verificarse.

## Índices
- **Duplicados:** 6 índices son copia exacta de otro, en `capturas`, `electa_partidos`, `electa_procesos` y `electa_votos`. Se borran en `sql/035`.
- **Claves ajenas sin índice:** hay 53. Casi todas están en tablas pequeñas o sin uso (Veinti, citas, padrón), así que por ahora no compensa crearlos.
- **Índices sin usar:** hay 63. Se dejan: muchos son de módulos con poca actividad y pueden hacer falta.

## Funciones con `search_path` sin fijar
20 funciones dependían del `search_path` de quien las llamaba. `sql/035` (**aplicado** el 28/12/2026) lo fija al que ya usaban (`public, extensions`), así que no cambia su comportamiento. Lo he probado en una transacción deshecha:
- ya no queda ninguna sin fijar;
- funcionan `generate_pan_iban`, `aire_ibi_trimestral`, `aire_ivtm_anual` y `electa_participacion`;
- funciona el disparador `updated_at`.

## Para el bloque de rendimiento
- **XP por mensaje:** `aept_sumar_xp` es la consulta que más tiempo total consume. Tarda unos 166 ms de media en más de 10.000 llamadas. En una prueba deshecha, la primera llamada de una conexión tardó 170 ms y la segunda 3,5 ms. El coste está en arrancar la función (sus disparadores son largos), no en los datos. Hay que mirar cómo reutiliza las conexiones el bot.
- **Otras funciones de AEPT:** las de auditoría de mensajes van detrás en tiempo total.
