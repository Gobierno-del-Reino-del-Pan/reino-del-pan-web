"""Notificaciones oficiales por MD (Bot del Estado · mainmed).

La Carpeta web firma la notificación, guarda el PDF en ``notificaciones_oficiales``
y la deja en cola con ``dm_estado = 'pendiente'``. Este módulo, cargado dentro de
mainmed, la recoge y se la envía al ciudadano por MD: un embed con el asunto, el
expediente y el firmante, el PDF firmado adjunto y botones para abrirla en la
Carpeta y verificarla.

Estados de ``dm_estado``:
  no_solicitado → el admin no pidió MD.
  pendiente     → en cola.
  enviando      → reclamada por el bot (si se queda así más de 10 min, vuelve a la cola).
  enviado       → entregada (``dm_enviada_at``).
  fallido       → MD cerrados, usuario no encontrado o 5 intentos fallidos (``dm_error``).
                  Desde la web se puede reenviar.

Instalación: ver PUENTE_WEB_ADMIN.md, apartado «Notificaciones por MD».
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import io
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import discord

log = logging.getLogger("notificaciones_dm")

TABLA = "notificaciones_oficiales"
INTERVALO = float(os.getenv("NOTI_DM_INTERVALO", "10"))
MAX_INTENTOS = 5
RECLAMO_CADUCA = timedelta(minutes=10)
ADJUNTAR_PDF = os.getenv("NOTI_DM_ADJUNTAR_PDF", "1") != "0"
WEB_DEFECTO = os.getenv("WEB_URL", "").rstrip("/")
COLOR = 0x64406F
MAX_PDF = 8 * 1024 * 1024  # límite de adjuntos de Discord sin boost


def _ahora() -> str:
    return datetime.now(timezone.utc).isoformat()


def _fecha(iso: Optional[str]) -> Optional[datetime]:
    if not iso:
        return None
    with contextlib.suppress(Exception):
        return datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    return None


class NotificacionesDM:
    def __init__(self, client: discord.Client, supabase):
        self.client = client
        self.sb = supabase
        self._tarea: Optional[asyncio.Task] = None

    def _t(self, nombre: str):
        sb = self.sb() if callable(self.sb) and not hasattr(self.sb, "table") else self.sb
        if sb is None:
            raise RuntimeError("Supabase aún no está disponible")
        return sb.table(nombre)

    async def _db(self, fn):
        return await asyncio.to_thread(fn)

    def iniciar(self):
        if self._tarea is None:
            self._tarea = asyncio.get_event_loop().create_task(self._bucle(), name="notificaciones-dm")
        return self

    async def _bucle(self):
        await self.client.wait_until_ready()
        while not self.client.is_closed():
            try:
                await self._rescatar_atascadas()
                await self._procesar()
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("Notificaciones por MD: error en el bucle")
            await asyncio.sleep(INTERVALO)

    async def _rescatar_atascadas(self):
        """Si el bot se reinició a mitad de un envío, la notificación vuelve a la cola."""
        limite = (datetime.now(timezone.utc) - RECLAMO_CADUCA).isoformat()
        await self._db(lambda: self._t(TABLA).update({"dm_estado": "pendiente", "dm_reclamada_at": None})
                       .eq("dm_estado", "enviando").lt("dm_reclamada_at", limite).execute())

    async def _procesar(self):
        # Sin el PDF: puede pesar cientos de KB y aquí solo se mira la cola.
        res = await self._db(lambda: self._t(TABLA)
                             .select("id,csv,discord_id,expediente,titulo,emitida_at,firma_id,dm_intentos,web_origen")
                             .eq("dm_estado", "pendiente").order("emitida_at").limit(10).execute())
        for fila in res.data or []:
            rec = await self._db(lambda fila=fila: self._t(TABLA)
                                 .update({"dm_estado": "enviando", "dm_reclamada_at": _ahora()})
                                 .eq("id", fila["id"]).eq("dm_estado", "pendiente").execute())
            if not rec.data:
                continue  # otra instancia se la ha quedado
            await self._enviar(fila)
            await asyncio.sleep(1.2)  # no saturar los límites de MD de Discord

    async def _terminar(self, fila: dict, **datos):
        datos.setdefault("dm_reclamada_at", None)
        with contextlib.suppress(Exception):
            await self._db(lambda: self._t(TABLA).update(datos).eq("id", fila["id"]).execute())

    async def _enviar(self, fila: dict):
        intentos = int(fila.get("dm_intentos") or 0) + 1
        try:
            usuario = self.client.get_user(int(fila["discord_id"])) or await self.client.fetch_user(int(fila["discord_id"]))
        except discord.NotFound:
            return await self._terminar(fila, dm_estado="fallido", dm_intentos=intentos,
                                        dm_error="Discord no encuentra a ese usuario.")
        except Exception as e:
            return await self._reintentar(fila, intentos, e)

        try:
            firmante = None
            if fila.get("firma_id"):
                r = await self._db(lambda: self._t("firmas_electronicas").select("nombre,cargo")
                                   .eq("id", fila["firma_id"]).limit(1).execute())
                firmante = (r.data or [None])[0]
            archivo = None
            if ADJUNTAR_PDF:
                r = await self._db(lambda: self._t(TABLA).select("pdf").eq("id", fila["id"]).limit(1).execute())
                b64 = ((r.data or [{}])[0] or {}).get("pdf")
                if b64:
                    datos = base64.b64decode(b64)
                    if len(datos) <= MAX_PDF:
                        archivo = discord.File(io.BytesIO(datos), filename=f"{fila['csv']}.pdf",
                                               description=f"Notificación oficial {fila['csv']}")
            embed, vista = self._mensaje(fila, firmante, con_pdf=archivo is not None)
            kw = {"embed": embed}
            if vista is not None:
                kw["view"] = vista
            if archivo is not None:
                kw["file"] = archivo
            await usuario.send(**kw)
        except discord.Forbidden:
            return await self._terminar(fila, dm_estado="fallido", dm_intentos=intentos,
                                        dm_error="El ciudadano tiene los MD cerrados o no comparte servidor con el bot.")
        except Exception as e:
            return await self._reintentar(fila, intentos, e)

        await self._terminar(fila, dm_estado="enviado", dm_intentos=intentos, dm_enviada_at=_ahora(), dm_error=None)
        log.info("Notificación %s enviada por MD a %s", fila["csv"], fila["discord_id"])

    async def _reintentar(self, fila: dict, intentos: int, e: Exception):
        error = f"{type(e).__name__}: {str(e)[:300]}"
        log.warning("Notificación %s: fallo al enviar por MD (intento %s): %s", fila["csv"], intentos, error)
        await self._terminar(fila, dm_estado="fallido" if intentos >= MAX_INTENTOS else "pendiente",
                             dm_intentos=intentos, dm_error=error[:500])

    def _mensaje(self, fila: dict, firmante: Optional[dict], con_pdf: bool):
        web = (fila.get("web_origen") or WEB_DEFECTO or "").rstrip("/")
        emitida = _fecha(fila.get("emitida_at"))
        texto = ("Tienes una **notificación oficial** de la Administración del Estado Paniense."
                 + (" El documento firmado va adjunto en PDF." if con_pdf else "")
                 + "\n\nÁbrela también en tu **Carpeta Ciudadana** para que conste como recibida.")
        e = discord.Embed(title=f"📬 {fila.get('titulo') or 'Notificación oficial'}"[:256], description=texto,
                          color=COLOR, timestamp=emitida)
        if fila.get("expediente"):
            e.add_field(name="Expediente", value=fila["expediente"], inline=True)
        if firmante:
            e.add_field(name="Firmada por", value=f"{firmante.get('nombre')}\n{firmante.get('cargo')}"[:1024], inline=True)
        e.add_field(name="Código de verificación (CSV)", value=f"`{fila['csv']}`", inline=False)
        e.set_footer(text="Estado Paniense · Notificación con firma electrónica verificable")

        if not web.startswith("http"):
            return e, None
        vista = discord.ui.View(timeout=None)
        vista.add_item(discord.ui.Button(label="Abrir en la Carpeta", emoji="📂", url=f"{web}/carpeta?tab=bandeja"))
        vista.add_item(discord.ui.Button(label="Verificar firma", emoji="✅", url=f"{web}/verificar/{fila['csv']}"))
        return e, vista


def instalar_notificaciones_dm(client: discord.Client, supabase) -> Optional[NotificacionesDM]:
    """Llamar en setup_hook. Activo salvo con NOTI_DM=0."""
    if os.getenv("NOTI_DM", "1") == "0":
        log.info("Notificaciones por MD desactivadas por NOTI_DM=0")
        return None
    if supabase is None:
        log.error("Notificaciones por MD: falta el cliente de Supabase")
        return None
    modulo = NotificacionesDM(client, supabase).iniciar()
    client._notificaciones_dm = modulo
    log.info("Notificaciones por MD instaladas")
    return modulo
