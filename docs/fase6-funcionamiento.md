# Fase VI · 4. Funcionamiento

Revisión del 28 de diciembre de 2026, sobre la compilación de producción servida en local.

## Qué se ha probado
- **52 páginas de la web** en 4 pantallas: iPhone SE (375 px), Pixel (412 px), iPad (820 px) y ordenador (1366 px). Cada una de dos formas:
  - tema claro;
  - tema oscuro con texto al 125 % y movimiento reducido.

  En total, 416 cargas.
- **26 pantallas de la app** (`/app`) en dos móviles: con datos vacíos, con el servidor respondiendo error 500, en tema claro y en oscuro con texto grande.
- **Modo sin conexión:**
  - la app;
  - la Carpeta;
  - el mapa;
  - una página que nunca se había visitado.
- **Instalación como app:** los dos manifiestos y sus iconos (192, 512 y adaptable).

## Resultados
- **Desbordes horizontales:** ninguno, en ninguna página ni pantalla, tampoco con texto grande.
- **Errores de JavaScript en la web:** ninguno. Solo fallan las peticiones a servicios externos (cotizaciones, el tiempo, PokéAPI), que la prueba no podía alcanzar; las páginas las llevan bien.
- **Servidor con error 500:** las 26 pantallas de la app enseñan su aviso y no se rompen.
- **Instalación:** los manifiestos son correctos y no falta ningún icono.

## Arreglado en esta PR
- **Alto · Una pantalla que falla deja la web o la app en blanco.** No había nada que capturara los errores al dibujar una pantalla. Si llegaba un dato con una forma inesperada, desaparecía todo, también la barra de abajo de la app. Con datos vacíos se rompían 10 pantallas: Inicio, Banco, Pagar, Huchas, Multas, Bienes, Familia, Nivel, Certificado y Electa.
  - Ahora `CapturaFallos` envuelve las rutas de la web y de la app. Enseña «Esta pantalla no se ha podido mostrar» con «Reintentar» e «Ir al inicio», y la barra de navegación sigue funcionando.
  - Si el fallo es que, tras un despliegue, la página pide un archivo que ya no existe, recarga una vez para traer la versión nueva.
- **Alto · Sin conexión, una página no visitada se quedaba en blanco y recargando sin fin.** El service worker no encontraba `/offline.html` porque lo buscaba solo entre las páginas visitadas. Servía la web en su lugar, que volvía a mandar a `/offline.html`, y así en bucle.
  - Ahora busca en todas las copias guardadas y enseña «Estás sin conexión».
  - El service worker pasa a la versión v8.
- **Bajo · Mensajes de diagnóstico en la consola.** `supabaseClient.ts` escribía en la consola todas las variables de entorno en cada carga. Se han quitado.

## Pendiente (menor)
- **Enlaces pequeños:** unos pocos enlaces de texto de la portada, Pandora y FuerzaTech miden 16–20 px de alto, como «Ver cotización» o «Leer íntegro». Lo veremos en el bloque de accesibilidad.
- **Notificaciones push:** el código de recibir y abrir notificaciones está bien, pero no se pueden probar de verdad sin las claves del servidor. Conviene una prueba real desde un móvil.
