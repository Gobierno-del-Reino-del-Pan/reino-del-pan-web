# Fase VI · 5. Textos

Revisión del 29 de diciembre de 2026. He buscado en el código (web, app, servidor, PDF, notificaciones y bot) y en el texto que se ve de verdad en las 52 páginas de la web, sacado con el navegador: unos 100.000 caracteres.

## Nombre del Estado
- No queda ningún «Reino del Pan» ni «el Reino» en textos de la web, la app, el servidor, los PDF ni el bot.
- **Arreglado:**
  - el correo de ejemplo del acceso a M@SA (`/ePAN`) decía «usuario@reinodelpan…»; ahora dice «usuario@estadopaniense…»;
  - el ejemplo de dirección del panel de TVP decía «acuerdo-ferroviario-reino-pan».
- **Para decidir:** al pie de `/gobierno` aparece «ARTIS PANIS · ~~REINO DEL~~ PAN», con «REINO DEL» tachado a propósito como guiño al cambio de nombre. No lo he tocado. Si prefieres que no salga ni tachado, se cambia por «ESTADO PANIENSE».

## Moneda
- **Arreglado:**
  - el casino del LPB escribía las cantidades en «PND» (24 sitios); ahora usa Ᵽ, como el resto: «Apuesta registrada (500 Ᵽ)»;
  - en el concurso de la Paneda los billetes ponían «Ᵽ100»; ahora ponen «100 Ᵽ»;
  - en FuerzaTech, «Ᵽ 800M» pasa a «800 M Ᵽ».
- No hay importes en euros ni en dólares, ni con coma para los miles.
- Las cantidades de 4 cifras salen sin punto: «2500 Ᵽ», no «2.500 Ᵽ». No es un fallo: es la norma de la RAE y lo que hace el formato español del navegador. A partir de 5 cifras llevan punto: «845.320 Ᵽ».

## Mensajes de error
- **Arreglado:** dos errores del servidor enseñaban el mensaje técnico de la base de datos, en inglés:
  - al emitir la tarjeta de transporte;
  - al publicar una noticia.

  Ahora dicen qué ha pasado en español («No se ha podido emitir la tarjeta. Inténtalo de nuevo en unos minutos.»). El detalle técnico se sigue guardando en el registro del servidor.
- El resto de mensajes del servidor y de BetPan están en español y se entienden.

## Ortografía e inglés
- He buscado palabras que suelen perder la tilde (información, sesión, región, trámite, también, etc.) y textos en inglés (botones, avisos, menús) en todo el texto visible. No ha salido ningún caso real.
