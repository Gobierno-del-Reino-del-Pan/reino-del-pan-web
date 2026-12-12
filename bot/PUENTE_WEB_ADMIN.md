# Puente web ↔ bots (Administración de la Carpeta)

La pestaña **Administración** de la Carpeta Ciudadana permite a los administradores
ejecutar **todos los comandos de admin** de los bots desde la web. La web no imita
los comandos: los mete en una cola (`admin_comandos`) y es **el propio bot** quien
los ejecuta con su mismo código, sus mismos checks y su mismo estado.

```
Carpeta (admin) ──POST /api/admin/comandos──▶ admin_comandos (pendiente)
                                                   │  cada 4 s
                          puente_web_admin.py ◀────┘  (dentro de cada bot)
                          ├─ vuelve a comprobar que quien lo pidió es admin en Discord
                          ├─ ejecuta el comando de verdad (_invoke_with_namespace)
                          └─ guarda respuesta, embeds y archivos ──▶ la web los muestra
```

Cada bot publica también en `admin_comandos_catalogo` su lista de comandos de
admin y sus parámetros. Con eso, la web dibuja los formularios y valida lo que se envía.

## 1. Base de datos

La migración `sql/008_admin_comandos_puente.sql` **ya está aplicada** en el
proyecto de Supabase de la web.

Si algún servidor de los bots usa **otro** proyecto de Supabase, ejecútala también
allí. Si no, limita el puente con `solo_guilds=[...]` al servidor de la web.

El puente debe usar la clave **service_role**, porque las tablas tienen RLS y no
son accesibles con la clave anónima. Los bots ya la usan.

## 2. Copiar el archivo

Copia `bot/puente_web_admin.py` junto al código de cada bot:

- en la carpeta de *Niveles* (al lado de `main.py`);
- en la de *watchdog* (al lado de `mainmed.py`, `dpi_bot.py` y `uso.py`).

## 3. Instalar en cada bot

Hay que añadir una línea en el `setup_hook` de cada bot.

### Bot de Niveles y Pokémon (`main.py`)

Añádela dentro de `async def setup_hook():`, al final:

```python
from puente_web_admin import instalar_puente
instalar_puente(bot, "niveles", bot.supabase,
                role_admin_ids=[1559527105509720080, 1538934973548208239])
```

`bot.supabase` es el `ScopedSupabase`. El puente usa el cliente de cada servidor
para su cola.

### Bot del Estado (`mainmed.py`)

Añádela en `ScopedBot.setup_hook`, después de `await super().setup_hook()`:

```python
from puente_web_admin import instalar_puente
instalar_puente(self, "estado", supabase,
                role_admin_ids=[1559527105509720080, 1538934973548208239])
```

`supabase` es la global del módulo, que `init_supabase()` rellena antes de `bot.run`.

### CPNP · DPI (`dpi_bot.py`)

Añádela en `DPIBot.setup_hook`, después de comprobar `engine.supabase`:

```python
from puente_web_admin import instalar_puente
instalar_puente(self, "cpnp", engine.supabase,
                role_admin_ids=[1559527105509720080, 1538934973548208239])
```

### IRENE (`uso.py`, clase `CuartoBot`)

Añádela al final de `CuartoBot.setup_hook`:

```python
import sys
from puente_web_admin import instalar_puente
instalar_puente(self, "irene", lambda: getattr(sys.modules.get("__main__"), "supabase", None),
                role_admin_ids=[1559527105509720080, 1538934973548208239])
```

El `lambda` coge el cliente de Supabase de `mainmed` en el momento de usarlo.

Reinicia los bots. En un minuto, cada uno aparece en la Carpeta como
**Conectado**, con su lista de comandos.

## Notificaciones oficiales por MD (`mainmed.py`)

Cuando un admin firma una notificación en la web, puede marcar **«Enviar también
por MD de Discord»**. El Bot del Estado se la manda al ciudadano por MD con el
PDF firmado adjunto y dos botones: «Abrir en la Carpeta» y «Verificar firma».

1. Copia `bot/notificaciones_dm.py` junto a `mainmed.py`.
2. En `ScopedBot.setup_hook`, debajo de la línea del puente, añade:

```python
from notificaciones_dm import instalar_notificaciones_dm
instalar_notificaciones_dm(self, supabase)
```

3. Reinicia el bot. La migración `sql/011_notificaciones_dm.sql` ya está aplicada.

En la web, en Administración → Notificaciones, cada notificación enviada muestra
si el MD está en cola, entregado o ha fallado, con el motivo. Si falla porque el
ciudadano tiene los MD cerrados, puede abrirlos y pulsar «Reenviar MD».

| Variable | Por defecto | Para qué |
|---|---|---|
| `NOTI_DM` | `1` | `0` desactiva el envío por MD. |
| `NOTI_DM_ADJUNTAR_PDF` | `1` | `0` envía solo el aviso, sin adjuntar el PDF. |
| `NOTI_DM_INTERVALO` | `10` | Segundos entre comprobaciones de la cola. |
| `WEB_URL` | — | Dirección de la web para los botones si la notificación no la trae. |

## 4. Variables opcionales (`.env` de cada bot)

| Variable | Por defecto | Para qué |
|---|---|---|
| `PUENTE_WEB_ADMIN` | `1` | `0` desactiva el puente en ese bot. |
| `PUENTE_ROLE_ADMIN` | — | IDs de roles de admin extra, separados por comas. |
| `PUENTE_CANAL_ID` | canal del sistema | Canal donde se ejecuta un comando si la web no elige ninguno. |
| `PUENTE_INTERVALO` | `4` | Segundos entre comprobaciones de la cola. |
| `PUENTE_ESPERA_RESPUESTA` | `90` | Segundos que se espera la respuesta antes de marcarlo «En marcha». |
| `PUENTE_RETENCION_DIAS` | `30` | Días que se guarda el historial. |

## Qué comandos aparecen

Aparecen dos grupos:

- Los de la lista `ADMIN_EXPLICITOS` de `puente_web_admin.py`: los de Niveles,
  Estado, CPNP e IRENE.
- Además, cualquier comando cuyo `default_permissions` exija un permiso de
  administración. Así, un comando de admin nuevo aparece solo.

## Seguridad

Cada comando pasa por estas comprobaciones, en orden:

1. **Web:** sesión de Discord y rol de admin consultado en vivo a Discord.
   Validación contra el catálogo (tipos, opciones, mínimos y máximos).
   Solo peticiones desde el propio origen.
2. **Puente:** vuelve a comprobar en Discord que la persona sigue siendo admin.
   Después comprueba los `default_permissions` del comando, los checks del árbol
   y de cada cog, y los parámetros otra vez.
3. **Supabase:** las tablas tienen RLS y no son accesibles con la clave anónima.

Todo queda registrado en `admin_comandos`: quién lo pidió, qué argumentos usó y qué respondió el bot.

## Botones y menús

Si el bot responde con botones o menús desplegables (por ejemplo, `/cerrar-proceso`
pide elegir el proceso), la web los muestra y se pueden pulsar desde ella. El clic
lo ejecuta el bot con el mismo código que en Discord, volviendo a comprobar que
quien lo pulsa es admin. Siguen activos lo que diga el propio botón (como mucho
15 minutos) y mientras el bot no se reinicie.

## Elecciones y referéndums

La pestaña Administración tiene una sección propia para convocar referéndums y
elecciones generales o regionales, publicar la papeleta, cerrar y escrutar,
completar recuentos y auditar. Usa los comandos de `Electoral.py` del Bot del
Estado, que además exigen el rol de **Notificador** en Discord.

## Limitaciones

- **Formularios (modales) o adjuntos:** se avisa de que hay que usarlos en Discord.
- **Menús de usuarios, roles o canales** dentro de una respuesta: solo en Discord.
- **Comandos largos** (envíos por tandas, etc.): siguen en segundo plano.
  La web los muestra como «En marcha» hasta que acaban.
