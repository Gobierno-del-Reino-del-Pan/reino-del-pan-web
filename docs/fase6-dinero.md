# Fase VI · 2. Dinero

Revisión del 28 de diciembre de 2026, hecha con consultas de solo lectura y cifras agregadas. Se cuadra cada saldo con sus movimientos y se revisan las funciones que mueven dinero.

## Cuadre de saldos
| Qué | Resultado |
|---|---|
| Banco (`users_economy.bank` frente a `banco_movimientos`) | Las 459 cuentas cuadran. Hay 0 saltos en la cadena de saldos (cada saldo = el anterior + el movimiento). |
| Efectivo (`cash` frente a `efectivo_movimientos`) | Todo cuadra, con 0 saltos en 668 movimientos. |
| Saldos negativos | Ninguno. |
| Huchas | Todo cuadra y no hay saltos. |
| Cuentas de partidos | El saldo y el número de donaciones coinciden con `electa_partido_donaciones`. Cada donación suma exactamente lo del partido más lo del Estado. |
| Recibos (IVTM e IBI) | No hay recibos duplicados para el mismo periodo, y ninguno pagado sin fecha. |
| BuckMe | No hay envíos repetidos en menos de 10 s, importes de 0 o menos, ni envíos a uno mismo. No hay solicitudes pagadas sin su movimiento. |
| BetPan | Ninguna clave de operación repetida. Los 10 «saltos» del libro de BetPan no son errores: el libro solo apunta jugadas, y entre una y otra el efectivo cambia por el trabajo del bot, robos, etc. |

## Funciones que mueven dinero
Todas cumplen lo siguiente:
- **Bloqueo:** bloquean las filas antes de mirar el saldo (`for update`), o descuentan con una condición de saldo en la misma orden. Así, dos peticiones a la vez no pueden gastar el mismo dinero.
- **Permisos:** solo las ejecuta la clave de servicio.

Funciones revisadas: `aire_transferir`, `aire_hucha_*`, `aire_multa_pagar`, `aire_recibo_cobrar`, `aire_partido_donar`, `aire_programadas_diario`, `caixapan_transfer`, `caixapan_pay_invoice` y `betpan_*`.

Más comprobaciones:
- **BetPan:** el resultado de cada jugada lo calcula el servidor, no la app. Cada jugada lleva un `requestId`, así que repetirla no vuelve a tirar los dados. Las apuestas van de 10 a 10.000 Ᵽ, y el premio se limita según el juego.
- **Límites de BuckMe:** 200.000 Ᵽ por envío, 1.000.000 Ᵽ al día y 2.000.000 Ᵽ al mes. Se comprueban en la base de datos, no solo en la app.
- **PIN:** se pide en cada envío.
- **Botón de enviar:** se bloquea mientras se envía.

## Hallazgos
### Medio · BuckMe podía cobrar dos veces el mismo envío
Si el envío llegaba al banco pero la respuesta se perdía (mala cobertura) y la persona lo repetía, el dinero salía dos veces.

**Arreglo:**
- la app manda una clave única por operación;
- `sql/034_buckme_sin_cobros_dobles.sql` hace que la segunda vez devuelva el mismo movimiento sin cobrar. Se ha probado en una transacción deshecha: tras repetir el envío, los saldos quedan en 600/400, que es lo correcto.

**Aplicado** en producción el 28/12/2026, antes de desplegar el servidor.

### Bajo · Los movimientos no dicen de dónde viene el dinero
`banco_movimientos` y `efectivo_movimientos` apuntan **todo** cambio de saldo, porque lo hacen disparadores sobre `users_economy`. Pero no apuntan el motivo: los 668 movimientos de efectivo tienen `motivo` vacío.

El extracto puede deducir algunos motivos cruzando con BuckMe, BetPan, recibos y huchas. Los del bot no se pueden deducir: trabajo, crimen, robos, tienda, recompensas, Pokémon…

**Propuesta:** el disparador leería `current_setting('app.motivo', true)`, y cada función o bot lo fijaría antes de mover dinero. Requiere cambiar los bots.

### Bajo · Saldos anteriores al registro de movimientos
Hay saldos que ya existían antes de que hubiera registro de movimientos, así que no se puede saber de dónde salieron:
- 27 cuentas tienen dinero en el banco sin ningún movimiento (el registro empezó el 14/12);
- 370 tienen efectivo sin ningún movimiento.

No es un error. Si se quiere un extracto completo, se puede añadir un apunte inicial de «Saldo anterior».

### Bajo · Carrera en el contador de fallos del PIN
Si se envían muchas peticiones a la vez con PIN incorrecto, el contador puede sumar menos fallos de los reales. Para eso hace falta la sesión de la propia persona, así que el riesgo es pequeño.
