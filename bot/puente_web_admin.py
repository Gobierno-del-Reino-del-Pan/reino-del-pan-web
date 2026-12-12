"""Puente web ⇄ bot para los comandos de administración.

La Carpeta web encola comandos en la tabla ``admin_comandos`` de Supabase. Este
módulo, cargado dentro de cada bot, los recoge y los ejecuta con el MISMO
código del comando slash: se llama a ``Command._invoke_with_namespace`` igual
que hace discord.py cuando alguien usa el comando en Discord, con sus checks
(``interaction_check`` del cog, ``has_permissions``…) y sus transformadores.
Las respuestas (mensajes, embeds y archivos) se guardan para mostrarlas en la web.

Además publica en ``admin_comandos_catalogo`` la lista de comandos de admin de
este bot con sus parámetros, para que la web dibuje los formularios.

Instalación: ver PUENTE_WEB_ADMIN.md (una línea en cada bot).
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import io
import logging
import os
import traceback
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any, Iterable, Optional

import discord
from discord import app_commands
from discord.enums import AppCommandOptionType as T

log = logging.getLogger("puente_web_admin")

TABLA_COLA = "admin_comandos"
TABLA_CATALOGO = "admin_comandos_catalogo"
INTERVALO = float(os.getenv("PUENTE_INTERVALO", "4"))
ESPERA_RESPUESTA = float(os.getenv("PUENTE_ESPERA_RESPUESTA", "90"))
MAX_ARCHIVO = 6 * 1024 * 1024
RETENCION_DIAS = int(os.getenv("PUENTE_RETENCION_DIAS", "30"))
VIDA_CONTROLES = 15 * 60  # botones/menús pulsables desde la web, como máximo 15 min
COMANDO_COMPONENTE = "__componente__"

# Comandos de admin cuyo permiso se comprueba DENTRO del comando (no con
# default_permissions). Los que sí usan default_permissions se detectan solos.
ADMIN_EXPLICITOS = {
    # Bot de Niveles y Pokémon
    "addxp", "quitxp", "leveldebug", "auditoria-xp", "mensaje_directo", "mensaje_directo_estado",
    "sync", "pokemonestado", "forzar_showdown", "forzar_spawn",
    # Bot del Estado (mainmed y sus módulos)
    "verificacion-panel", "asignar-aleatorio-partido", "asignar-region-aleatoria", "adaptroles",
    "comunicar-sin-dpi", "detener-comunicado-dpi", "probarcertificado", "musica-depurar",
    "incidentes", "revisar-incidente", "bloquear", "desbloquear", "hack", "deshack", "advertir",
    "limpiar-infracciones", "palabra-add", "palabra-del", "palabras", "seguridad-status", "caso",
    "verificar-cadena", "banear", "unban", "silenciar", "expulsar", "expediente",
    "noticias", "noticia-reenviar",
    # Electa (el bot exige además el rol de Notificador)
    "crear-referendum", "crear-elecciones-generales", "crear-elecciones-regionales", "abrir-votacion",
    "cerrar-proceso", "auditar-proceso", "recontar-proceso",
    # CPNP (DPI)
    "regularización", "dpi-crear", "dpi-bienvenida", "dpi-recordatorio",
    # IRENE
    "first-dates", "tpie", "registrar", "retirar", "lista", "arena-estado", "irene-sincronizar",
}
PERMISOS_DE_ADMIN = ("administrator", "manage_guild", "ban_members", "kick_members",
                     "moderate_members", "manage_roles", "manage_channels", "manage_messages")

TIPOS = {
    T.string: "texto", T.integer: "entero", T.number: "decimal", T.boolean: "booleano",
    T.user: "usuario", T.role: "rol", T.channel: "canal", T.mentionable: "mencionable",
    T.attachment: "adjunto",
}


class NoDisponibleEnWeb(Exception):
    """El comando necesita algo que solo existe en Discord (formulario, adjunto…)."""


# ───────────────────────────── Interacción simulada ─────────────────────────────
class _Mensaje:
    """Lo que devuelve followup.send(wait=True) o original_response()."""

    def __init__(self, salida: "_Salida", indice: int, channel):
        self._salida, self._indice, self.channel = salida, indice, channel
        self.id = 0
        self.jump_url = ""
        self.attachments: list = []
        self.embeds: list = []

    async def edit(self, **kw):
        await self._salida.registrar("edicion", **kw)
        return self

    async def delete(self, *a, **kw):
        return None

    async def add_reaction(self, *a, **kw):
        return None

    async def pin(self, *a, **kw):
        return None


class _Salida:
    def __init__(self):
        self.entradas: list[dict] = []
        self.archivos: list[dict] = []
        self.tiene_componentes = False   # hay componentes que la web no puede usar
        self.controles: dict[str, tuple] = {}  # clave -> (vista, componente)
        self.evento = asyncio.Event()

    def _componentes(self, indice: int, view) -> list[dict]:
        """Describe botones y menús para que la web pueda pulsarlos (se ejecutan aquí, en el bot)."""
        out = []
        for n, c in enumerate(view.children):
            clave = f"{indice}:{n}"
            d: dict = {"clave": clave, "deshabilitado": bool(getattr(c, "disabled", False))}
            if isinstance(c, discord.ui.Button):
                if c.url:
                    d.update(tipo="enlace", etiqueta=c.label or "Abrir", url=c.url)
                else:
                    d.update(tipo="boton", etiqueta=c.label or (str(c.emoji) if c.emoji else "Botón"),
                             emoji=str(c.emoji) if c.emoji and c.label else None,
                             estilo=getattr(c.style, "name", "secondary"))
                    self.controles[clave] = (view, c)
            elif isinstance(c, discord.ui.Select) and getattr(c, "options", None) is not None \
                    and getattr(c, "type", None) == discord.ComponentType.string_select:
                d.update(tipo="menu", etiqueta=c.placeholder or "Elige una opción",
                         minimo=c.min_values, maximo=c.max_values,
                         opciones=[{"etiqueta": o.label, "valor": o.value, "descripcion": o.description,
                                    "emoji": str(o.emoji) if o.emoji else None} for o in c.options])
                self.controles[clave] = (view, c)
            else:
                d.update(tipo="otro", etiqueta=type(c).__name__)
                self.tiene_componentes = True
            out.append(d)
        return out

    @staticmethod
    def _embed(e: discord.Embed) -> dict:
        return {
            "titulo": e.title, "descripcion": e.description,
            "campos": [{"nombre": f.name, "valor": f.value} for f in e.fields],
            "pie": e.footer.text if e.footer else None,
            "color": e.colour.value if e.colour else None,
            "url": e.url, "imagen": e.image.url if e.image else None,
        }

    async def _archivo(self, f: discord.File):
        try:
            fp = f.fp
            with contextlib.suppress(Exception):
                fp.seek(0)
            datos = fp.read()
            if isinstance(datos, str):
                datos = datos.encode()
        except Exception:
            datos = b""
        if len(datos) > MAX_ARCHIVO:
            self.archivos.append({"nombre": f.filename, "omitido": "Archivo demasiado grande para la web."})
        else:
            self.archivos.append({"nombre": f.filename, "base64": base64.b64encode(datos).decode()})

    async def registrar(self, tipo: str, content: Any = None, embed=None, embeds=None, file=None,
                        files=None, view=None, attachments=None, **_):
        entrada: dict = {"tipo": tipo}
        if content is not None:
            entrada["contenido"] = str(content)
        lista = list(embeds or []) + ([embed] if embed else [])
        if lista:
            entrada["embeds"] = [self._embed(e) for e in lista if isinstance(e, discord.Embed)]
        for f in list(files or []) + ([file] if file else []) + [a for a in (attachments or []) if isinstance(a, discord.File)]:
            if isinstance(f, discord.File):
                await self._archivo(f)
        if view is not None and getattr(view, "children", None):
            entrada["componentes"] = self._componentes(len(self.entradas), view)
            entrada["caduca"] = (datetime.now(timezone.utc) + timedelta(
                seconds=min(view.timeout or VIDA_CONTROLES, VIDA_CONTROLES))).isoformat()
        self.entradas.append(entrada)
        self.evento.set()
        return len(self.entradas) - 1


class _Respuesta:
    def __init__(self, inter: "InteraccionWeb"):
        self._i = inter
        self._hecho = False
        self.type = None

    def is_done(self) -> bool:
        return self._hecho

    async def defer(self, *a, **kw):
        self._hecho = True

    async def send_message(self, content=None, **kw):
        self._hecho = True
        await self._i._salida.registrar("mensaje", content, **kw)

    async def edit_message(self, content=None, **kw):
        self._hecho = True
        await self._i._salida.registrar("edicion", content, **kw)

    async def send_modal(self, *a, **kw):
        raise NoDisponibleEnWeb("Este comando abre un formulario de Discord: úsalo directamente en Discord.")

    async def autocomplete(self, *a, **kw):
        return None

    async def pong(self):
        return None


class _Followup:
    def __init__(self, inter: "InteraccionWeb"):
        self._i = inter

    async def send(self, content=None, *, wait: bool = False, **kw):
        idx = await self._i._salida.registrar("mensaje", content, **kw)
        return _Mensaje(self._i._salida, idx, self._i.channel)


class InteraccionWeb:
    """Sustituto de discord.Interaction para ejecutar un comando desde la web."""

    def __init__(self, client, guild: discord.Guild, user: discord.Member, channel, command):
        self.client = client
        self.guild = guild
        self.guild_id = guild.id
        self.user = user
        self.author = user
        self.channel = channel
        self.channel_id = getattr(channel, "id", None)
        self.command = command
        self.namespace = SimpleNamespace()
        self.extras: dict = {}
        self.locale = discord.Locale.spain_spanish
        self.guild_locale = guild.preferred_locale
        self.created_at = datetime.now(timezone.utc)
        self.expires_at = self.created_at + timedelta(minutes=15)
        self.id = int(self.created_at.timestamp() * 1000)
        self.application_id = getattr(client, "application_id", None)
        self.message = None
        self.data = {"name": getattr(command, "name", "")}
        self.type = discord.InteractionType.application_command
        self.token = ""
        self._salida = _Salida()
        self.response = _Respuesta(self)
        self.followup = _Followup(self)
        self.permissions = channel.permissions_for(user) if channel else user.guild_permissions
        me = guild.me
        self.app_permissions = channel.permissions_for(me) if channel and me else discord.Permissions.none()
        self.entitlements: list = []
        self.context = None

    def is_expired(self) -> bool:
        return False

    def is_guild_integration(self) -> bool:
        return True

    def is_user_integration(self) -> bool:
        return False

    async def original_response(self):
        return _Mensaje(self._salida, max(0, len(self._salida.entradas) - 1), self.channel)

    async def edit_original_response(self, content=None, **kw):
        await self._salida.registrar("edicion", content, **kw)
        return await self.original_response()

    async def delete_original_response(self):
        return None

    async def translate(self, string, **kw):
        return str(string)


# ───────────────────────────── Puente ─────────────────────────────
class PuenteWebAdmin:
    def __init__(self, client: discord.Client, bot: str, supabase, *, role_admin_ids: Iterable[int] = (),
                 canal_defecto_id: Optional[int] = None, solo_guilds: Iterable[int] = ()):
        self.client = client
        self.bot = bot
        self.sb = supabase
        self.role_admin_ids = {int(r) for r in role_admin_ids if r}
        env_roles = os.getenv("PUENTE_ROLE_ADMIN", "")
        self.role_admin_ids |= {int(x) for x in env_roles.replace(" ", "").split(",") if x.isdigit()}
        self.canal_defecto_id = canal_defecto_id or (int(os.getenv("PUENTE_CANAL_ID")) if os.getenv("PUENTE_CANAL_ID", "").isdigit() else None)
        self.solo_guilds = {int(g) for g in solo_guilds}
        self._tarea: Optional[asyncio.Task] = None
        self._en_curso: set[asyncio.Task] = set()
        self._vivas: dict[int, dict] = {}  # id de ejecución -> salida con botones/menús pulsables

    # Supabase: acepta un cliente normal o el ScopedSupabase del bot de Niveles.
    def _tabla(self, nombre: str, guild_id: Optional[int] = None):
        sb = self.sb
        if callable(sb) and not hasattr(sb, "table"):  # cliente diferido: lambda: modulo.supabase
            sb = sb()
        if sb is None:
            raise RuntimeError("Supabase aún no está disponible")
        clientes = getattr(sb, "_clients", None)
        if clientes:
            cli = clientes.get(int(guild_id)) if guild_id else None
            cli = cli or next(iter(clientes.values()))
            return cli.table(nombre)
        return sb.table(nombre)

    async def _db(self, fn):
        return await asyncio.to_thread(fn)

    def iniciar(self):
        if self._tarea is None:
            self._tarea = asyncio.get_event_loop().create_task(self._bucle(), name=f"puente-web-admin-{self.bot}")
        return self

    # ── Catálogo ──
    def _guilds(self):
        return [g for g in self.client.guilds if not self.solo_guilds or g.id in self.solo_guilds]

    def _comandos(self, guild: discord.Guild):
        tree = self.client.tree
        vistos = {}
        for cmd in list(tree.get_commands(guild=discord.Object(id=guild.id))) + list(tree.get_commands()):
            for c in ([cmd] if isinstance(cmd, app_commands.Command) else list(getattr(cmd, "walk_commands", lambda: [])())):
                if isinstance(c, app_commands.Command) and c.qualified_name not in vistos:
                    vistos[c.qualified_name] = c
        return vistos

    @staticmethod
    def _es_admin_cmd(c: app_commands.Command) -> bool:
        if c.name in ADMIN_EXPLICITOS or c.qualified_name in ADMIN_EXPLICITOS:
            return True
        perms = c.default_permissions
        raiz = c.root_parent
        if perms is None and raiz is not None:
            perms = raiz.default_permissions
        return bool(perms) and any(getattr(perms, p, False) for p in PERMISOS_DE_ADMIN)

    @staticmethod
    def _esquema(c: app_commands.Command) -> list[dict]:
        out = []
        for p in c._params.values():
            d = {
                "nombre": p.display_name, "descripcion": str(p.description or ""),
                "tipo": TIPOS.get(p.type, "texto"), "obligatorio": bool(p.required),
            }
            if p.choices:
                d["opciones"] = [{"nombre": str(ch.name), "valor": ch.value} for ch in p.choices]
            if p.min_value is not None:
                d["min"] = p.min_value
            if p.max_value is not None:
                d["max"] = p.max_value
            if p.autocomplete:
                d["autocompletar"] = True
            if p.channel_types:
                d["tipos_canal"] = [t.name for t in p.channel_types]
            out.append(d)
        return out

    async def publicar_catalogo(self):
        ahora = datetime.now(timezone.utc).isoformat()
        for g in self._guilds():
            filas = []
            for nombre, c in self._comandos(g).items():
                if not self._es_admin_cmd(c):
                    continue
                filas.append({
                    "bot": self.bot, "guild_id": str(g.id), "comando": nombre,
                    "descripcion": str(c.description or ""), "parametros": self._esquema(c),
                    "actualizado": ahora,
                })
            try:
                if filas:
                    await self._db(lambda: self._tabla(TABLA_CATALOGO, g.id).upsert(filas, on_conflict="bot,guild_id,comando").execute())
                # Quita del catálogo los que ya no existen en este bot.
                nombres = {f["comando"] for f in filas}
                prev = await self._db(lambda: self._tabla(TABLA_CATALOGO, g.id).select("comando")
                                      .eq("bot", self.bot).eq("guild_id", str(g.id)).execute())
                sobran = [r["comando"] for r in (prev.data or []) if r["comando"] not in nombres]
                for n in sobran:
                    await self._db(lambda n=n: self._tabla(TABLA_CATALOGO, g.id).delete()
                                   .eq("bot", self.bot).eq("guild_id", str(g.id)).eq("comando", n).execute())
                log.info("Puente web (%s): %s comandos de admin publicados en %s", self.bot, len(filas), g.id)
            except Exception:
                log.exception("Puente web (%s): no se pudo publicar el catálogo", self.bot)

    # ── Bucle ──
    async def _bucle(self):
        await self.client.wait_until_ready()
        await asyncio.sleep(5)  # deja que los cogs terminen de registrar comandos
        proximo_catalogo = 0.0
        ultima_limpieza = 0.0
        while not self.client.is_closed():
            try:
                t = asyncio.get_event_loop().time()
                if t >= proximo_catalogo:
                    proximo_catalogo = t + 60  # si falla, se reintenta en 1 min sin frenar la cola
                    await self.publicar_catalogo()
                    proximo_catalogo = t + 1800
                await self._procesar_pendientes()
                if t - ultima_limpieza > 3600:
                    await self._limpiar()
                    ultima_limpieza = t
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("Puente web (%s): error en el bucle", self.bot)
            await asyncio.sleep(INTERVALO)

    async def _limpiar(self):
        limite = (datetime.now(timezone.utc) - timedelta(days=RETENCION_DIAS)).isoformat()
        with contextlib.suppress(Exception):
            await self._db(lambda: self._tabla(TABLA_COLA).delete().eq("bot", self.bot).lt("creado_en", limite).execute())

    async def _procesar_pendientes(self):
        for g in self._guilds():
            res = await self._db(lambda: self._tabla(TABLA_COLA, g.id).select("*").eq("bot", self.bot)
                                 .eq("guild_id", str(g.id)).eq("estado", "pendiente")
                                 .order("creado_en").limit(5).execute())
            for fila in res.data or []:
                # Reclamar la fila: solo una instancia la ejecuta.
                rec = await self._db(lambda fila=fila: self._tabla(TABLA_COLA, g.id).update(
                    {"estado": "ejecutando", "iniciado_en": datetime.now(timezone.utc).isoformat()})
                    .eq("id", fila["id"]).eq("estado", "pendiente").execute())
                if not rec.data:
                    continue
                tarea = asyncio.get_event_loop().create_task(self._ejecutar(g, fila))
                self._en_curso.add(tarea)
                tarea.add_done_callback(self._en_curso.discard)

    async def _terminar(self, fila, guild_id, estado: str, salida: Optional[_Salida] = None, error: Optional[str] = None):
        if salida is not None and salida.controles:
            self._vivas[int(fila["id"])] = {"salida": salida, "desde": datetime.now(timezone.utc)}
        ahora = datetime.now(timezone.utc)
        for k in [k for k, v in self._vivas.items() if ahora - v["desde"] > timedelta(seconds=VIDA_CONTROLES)]:
            self._vivas.pop(k, None)
        datos = {"estado": estado, "terminado_en": datetime.now(timezone.utc).isoformat()}
        if salida is not None:
            datos["respuesta"] = salida.entradas
            datos["archivos"] = salida.archivos
            datos["requiere_discord"] = salida.tiene_componentes
        if error:
            datos["error"] = error[:2000]
        with contextlib.suppress(Exception):
            await self._db(lambda: self._tabla(TABLA_COLA, guild_id).update(datos).eq("id", fila["id"]).execute())

    async def _resolver(self, guild: discord.Guild, tipo: str, valor: Any):
        if valor is None or valor == "":
            return None
        if tipo in ("usuario", "mencionable"):
            uid = int(str(valor))
            m = guild.get_member(uid)
            if m is None:
                with contextlib.suppress(discord.NotFound):
                    m = await guild.fetch_member(uid)
            if m is None and tipo == "mencionable":
                m = guild.get_role(uid)
            if m is None:
                m = await self.client.fetch_user(uid)
            return m
        if tipo == "rol":
            r = guild.get_role(int(str(valor)))
            if r is None:
                raise ValueError(f"No existe el rol {valor}.")
            return r
        if tipo == "canal":
            cid = int(str(valor))
            ch = guild.get_channel_or_thread(cid)
            if ch is None:
                raise ValueError(f"No existe el canal {cid}.")
            return ch
        if tipo == "entero":
            return int(valor)
        if tipo == "decimal":
            return float(valor)
        if tipo == "booleano":
            return valor in (True, "true", "1", 1, "si", "sí")
        if tipo == "adjunto":
            raise NoDisponibleEnWeb("Este comando necesita adjuntar un archivo: úsalo en Discord.")
        return str(valor)

    async def _ejecutar(self, guild: discord.Guild, fila: dict):
        salida: Optional[_Salida] = None
        try:
            if fila["comando"] == COMANDO_COMPONENTE:
                return await self._pulsar(guild, fila)
            comandos = self._comandos(guild)
            cmd = comandos.get(fila["comando"])
            if cmd is None or not self._es_admin_cmd(cmd):
                raise NoDisponibleEnWeb("Este bot no tiene ese comando de administración.")

            admin = await self._admin(guild, int(fila["admin_id"]))
            req = cmd.default_permissions or (cmd.root_parent.default_permissions if cmd.root_parent else None)
            if req and not admin.guild_permissions.administrator and not (admin.guild_permissions >= req):
                raise PermissionError("Te faltan los permisos de Discord que exige este comando.")

            canal = None
            cid = fila.get("canal_id") or self.canal_defecto_id
            if cid:
                canal = guild.get_channel_or_thread(int(cid))
            canal = canal or guild.system_channel or next(
                (c for c in guild.text_channels if c.permissions_for(guild.me).send_messages), None)

            inter = InteraccionWeb(self.client, guild, admin, canal, cmd)
            salida = inter._salida

            args = fila.get("argumentos") or {}
            ns = {}
            for p in cmd._params.values():
                if p.display_name in args and args[p.display_name] not in (None, ""):
                    valor = await self._resolver(guild, TIPOS.get(p.type, "texto"), args[p.display_name])
                    _validar(p, valor)
                    ns[p.display_name] = valor
                elif p.required:
                    raise ValueError(f"Falta el parámetro obligatorio «{p.display_name}».")
            inter.namespace = SimpleNamespace(**ns)
            namespace = app_commands.Namespace.__new__(app_commands.Namespace)
            namespace.__dict__.update(ns)

            tree = self.client.tree
            if not await tree.interaction_check(inter):
                raise PermissionError("El bot rechazó la ejecución en este servidor.")

            # Igual que Discord: checks del cog y del comando, transformación y llamada.
            # Se ejecuta en una tarea propia (con su copia de contextvars) para que el
            # ámbito de servidor que fija el cog no se mezcle entre ejecuciones.
            ejecucion = asyncio.get_event_loop().create_task(cmd._invoke_with_namespace(inter, namespace))
            done, _ = await asyncio.wait({ejecucion}, timeout=ESPERA_RESPUESTA)
            if ejecucion in done:
                exc = ejecucion.exception()
                if exc:
                    raise exc
                await self._terminar(fila, guild.id, "hecho", salida)
            else:
                # Sigue en marcha (esperando botones, envíos por tandas…): devolvemos lo que hay.
                await self._terminar(fila, guild.id, "en_curso", salida)
                ejecucion.add_done_callback(lambda t: asyncio.get_event_loop().create_task(
                    self._terminar(fila, guild.id, "error" if t.exception() else "hecho", salida,
                                   None if not t.exception() else _texto_error(t.exception()))))
        except Exception as exc:  # noqa: BLE001
            log.warning("Puente web (%s): /%s falló: %s", self.bot, fila.get("comando"), exc)
            await self._terminar(fila, guild.id, "error", salida, _texto_error(exc))


    async def _admin(self, guild: discord.Guild, admin_id: int) -> discord.Member:
        admin = guild.get_member(admin_id) or await guild.fetch_member(admin_id)
        if not (admin.guild_permissions.administrator or any(r.id in self.role_admin_ids for r in admin.roles)):
            raise PermissionError("Quien lo pidió ya no es administrador en Discord.")
        return admin

    async def _pulsar(self, guild: discord.Guild, fila: dict):
        """Pulsa un botón o elige en un menú de una respuesta anterior, como si fuera en Discord."""
        salida: Optional[_Salida] = None
        try:
            args = fila.get("argumentos") or {}
            viva = self._vivas.get(int(args.get("padre") or 0))
            if viva is None:
                raise NoDisponibleEnWeb("Estos botones ya no están activos (caducaron o el bot se reinició). "
                                        "Vuelve a ejecutar el comando.")
            entrada_idx = int(str(args.get("clave", "")).split(":")[0] or 0)
            entrada = viva["salida"].entradas[entrada_idx] if entrada_idx < len(viva["salida"].entradas) else {}
            if entrada.get("caduca") and datetime.fromisoformat(entrada["caduca"]) < datetime.now(timezone.utc):
                raise NoDisponibleEnWeb("Estos botones han caducado. Vuelve a ejecutar el comando.")
            control = viva["salida"].controles.get(str(args.get("clave")))
            if control is None:
                raise NoDisponibleEnWeb("Ese botón ya no existe en la respuesta del bot.")
            vista, item = control
            if getattr(item, "disabled", False):
                raise NoDisponibleEnWeb("Ese botón está desactivado.")
            admin = await self._admin(guild, int(fila["admin_id"]))
            canal = None
            if fila.get("canal_id"):
                canal = guild.get_channel_or_thread(int(fila["canal_id"]))
            canal = canal or guild.system_channel

            inter = InteraccionWeb(self.client, guild, admin, canal, None)
            salida = inter._salida
            inter.type = discord.InteractionType.component
            datos: dict = {"custom_id": item.custom_id, "component_type": item.type.value}
            if isinstance(item, discord.ui.Select):
                valores = [str(v) for v in (args.get("valores") or [])]
                validos = {o.value for o in item.options}
                if not valores or any(v not in validos for v in valores):
                    raise ValueError("Elige una opción de la lista.")
                if not (item.min_values <= len(valores) <= item.max_values):
                    raise ValueError(f"Elige entre {item.min_values} y {item.max_values} opciones.")
                datos["values"] = valores
            inter.data = datos
            inter.message = _Mensaje(viva["salida"], entrada_idx, canal)

            async def ejecutar():
                try:
                    item._refresh_state(inter, datos)
                except TypeError:  # discord.py antiguo: _refresh_state(data)
                    item._refresh_state(datos)
                comprobar = getattr(item, "_run_checks", None)
                if comprobar is not None and not await comprobar(inter):
                    raise PermissionError("El bot no permitió esta acción.")
                if not await vista.interaction_check(inter):
                    raise PermissionError("El bot no permitió esta acción.")
                await item.callback(inter)

            tarea = asyncio.get_event_loop().create_task(ejecutar())
            done, _ = await asyncio.wait({tarea}, timeout=ESPERA_RESPUESTA)
            if tarea in done:
                if tarea.exception():
                    raise tarea.exception()
                await self._terminar(fila, guild.id, "hecho", salida)
            else:
                await self._terminar(fila, guild.id, "en_curso", salida)
                tarea.add_done_callback(lambda t: asyncio.get_event_loop().create_task(
                    self._terminar(fila, guild.id, "error" if t.exception() else "hecho", salida,
                                   None if not t.exception() else _texto_error(t.exception()))))
        except Exception as exc:  # noqa: BLE001
            log.warning("Puente web (%s): acción sobre botón falló: %s", self.bot, exc)
            await self._terminar(fila, guild.id, "error", salida, _texto_error(exc))


def _validar(p, valor) -> None:
    """Las mismas restricciones que Discord comprueba antes de llamar al comando."""
    nombre = p.display_name
    if p.choices and valor not in [c.value for c in p.choices]:
        raise ValueError(f"«{nombre}» debe ser una de las opciones de la lista.")
    if isinstance(valor, str) and p.type == T.string:
        if p.min_value is not None and len(valor) < p.min_value:
            raise ValueError(f"«{nombre}» necesita al menos {p.min_value} caracteres.")
        if p.max_value is not None and len(valor) > p.max_value:
            raise ValueError(f"«{nombre}» admite como mucho {p.max_value} caracteres.")
    elif isinstance(valor, (int, float)) and not isinstance(valor, bool):
        if p.min_value is not None and valor < p.min_value:
            raise ValueError(f"«{nombre}» debe ser como mínimo {p.min_value}.")
        if p.max_value is not None and valor > p.max_value:
            raise ValueError(f"«{nombre}» debe ser como máximo {p.max_value}.")
    if p.channel_types and isinstance(valor, discord.abc.GuildChannel) and valor.type not in p.channel_types:
        raise ValueError(f"«{nombre}» no admite ese tipo de canal.")


def _texto_error(exc: BaseException) -> str:
    original = getattr(exc, "original", None) or getattr(exc, "__cause__", None) or exc
    if isinstance(original, (NoDisponibleEnWeb, PermissionError, ValueError)):
        return str(original)
    if isinstance(exc, app_commands.CheckFailure):
        return "No superas las comprobaciones de permisos del comando."
    if isinstance(original, discord.Forbidden):
        return "Discord no permite la acción (permisos o jerarquía de roles del bot)."
    if isinstance(original, discord.NotFound):
        return "Discord no encuentra el usuario, rol o canal indicado."
    return f"{type(original).__name__}: {str(original)[:400]}"


def instalar_puente(client: discord.Client, bot: str, supabase, **kw) -> Optional[PuenteWebAdmin]:
    """Llamar en setup_hook (o cog_load). Activo salvo con PUENTE_WEB_ADMIN=0."""
    if os.getenv("PUENTE_WEB_ADMIN", "1") == "0":
        log.info("Puente web (%s) desactivado por PUENTE_WEB_ADMIN=0", bot)
        return None
    if supabase is None:
        log.error("Puente web (%s): falta el cliente de Supabase", bot)
        return None
    puente = PuenteWebAdmin(client, bot, supabase, **kw).iniciar()
    client._puente_web_admin = puente
    log.info("Puente web (%s) instalado", bot)
    return puente
