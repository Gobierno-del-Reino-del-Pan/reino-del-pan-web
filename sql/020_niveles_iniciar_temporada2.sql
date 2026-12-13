-- Niveles · INICIO DE LA TEMPORADA 2. Ejecutar UNA vez, justo al desplegar el
-- AEPT.py nuevo (con el bot de niveles parado mientras se ejecuta).
-- Guarda la clasificación final de la temporada 1 en aept_historico, abre la
-- temporada 2 (curva nueva) y pone a cero la XP, el nivel y los mensajes.
-- Hay que lanzarlo como postgres (editor SQL de Supabase): el contador de
-- mensajes solo se puede reducir con un ajuste registrado.
select public.aept_nueva_temporada(2, 'Temporada 2');
