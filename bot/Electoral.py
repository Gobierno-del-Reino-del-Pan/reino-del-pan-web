"""
Electoral.py — Módulo Electoral v4.6 (acceso exclusivo con DPI verificado)
=====================================
Cambios v4.6 (sobre v4.5):
  • Roles regionales: se leen de la configuración del servidor (ROLE_BAGUETTE…) con
    REGION_ROLE_IDS como respaldo; antes un ROLE_<REGIÓN> ausente rompía /votar.
  • /transferir-liderazgo: comprueba servidor, bloquea el partido y actualiza de forma
    condicional (líder y partido activo), igual que el resto de comandos de partido.
  • /editar-partido: al cambiar las siglas se actualizan también las candidaturas de
    los procesos abiertos o en recuento (el reparto agrupa por siglas).
  • Sincronización de roles de partidos: una sola consulta de roles por ciclo.
  • Autocompletado de procesos (resultados, participación, auditoría, recuento,
    parlamento) y de siglas en los comandos de partido: ya no hay que copiar IDs.
  • /presentar-candidatura explica que las elecciones nuevas inscriben las listas solas.
  • Enlace a Electa en la web (/votar y /guia-electoral). ELECTORAL_WEB_URL lo cambia.
  • Los errores ya no muestran excepciones internas al usuario.
  • Eliminado /votacion-al33 (no hacía nada) y parámetros sin uso.

Historial v4.5:
  • Ciudadanos habilitados pueden crear, afiliarse, abandonar y gestionar partidos.
  • Tarjeta gráfica opcional de partido en /info-partido (fallback a embed sin Pillow).
  • Crear partidos, afiliarse, presentar candidaturas y votar requieren el rol DPI verificado.
  • Se comprueba el rol vigente contra la API de Discord antes de las escrituras críticas.
  • /votar abre una papeleta privada, /guia-electoral orienta al usuario.
  • Selects electorales soportan hasta 125 candidaturas en bloques de 25.
  • Listas de partido ampliadas hasta MAX_CANDIDATOS_LISTA y reparto parlamentario corregido.
  • /lista-partidos incorpora paginación y /crear-elecciones-regionales usa opciones nativas.
  • Operaciones críticas de Supabase se desplazan a threads para reducir bloqueos del loop.
  • Las nuevas elecciones inscriben a los partidos automáticamente al abrir la urna.
"""

import logging
import asyncio
import io
import os
import re
import json
from urllib.parse import urlsplit
from collections import defaultdict
from datetime import datetime, timezone
from functools import lru_cache
from typing import Optional, TYPE_CHECKING
from uuid import NAMESPACE_OID, uuid5

import aiohttp
import discord
from discord.ext import commands, tasks
from discord import app_commands
from multiserver import config_for
from scoped_supabase_rpc import ejecutar_rpc

try:
    from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageStat
    PIL_AVAILABLE = True
    Image.MAX_IMAGE_PIXELS = 24_000_000
except ImportError:
    Image = ImageDraw = ImageFont = ImageOps = ImageStat = None
    PIL_AVAILABLE = False

if TYPE_CHECKING:
    from supabase import Client

logger = logging.getLogger("electoral")

ESCANOS_TOTALES         = 50
MIN_AFILIADOS_GENERALES = 10
MAX_CANDIDATOS_LISTA    = 50

# ÚNICO rol que habilita operaciones electorales. Los roles ciudadanos
# anteriores (incluido regularización) NO sustituyen al DPI verificado.
ROLE_DPI = int(os.getenv("ELECTORAL_ROLE_DPI", "1559527104339517460"))
DPI_REQUERIDO = (
    "🔐 **Se requiere DPI verificado.** Necesitas el rol "
    f"<@&{ROLE_DPI}> para crear o afiliarte a partidos, presentar candidaturas y votar. "
    "Acude al procedimiento de verificación de DPI del servidor y vuelve a intentarlo."
)
ELECTORAL_WEB_URL    = os.getenv("ELECTORAL_WEB_URL", "https://reino-del-pan-web.vercel.app/electa")
PARTY_FONT_PATH      = os.getenv("ELECTORAL_FONT_PATH", "font/gobierno.otf")
PARTY_CARD_WIDTH     = 1600
PARTY_CARD_HEIGHT    = 900
PARTY_LOGO_MAX_BYTES = 12 * 1024 * 1024
PARTY_LOGO_STORAGE_URL = os.getenv("SUPABASE_URL", "https://vwejghgsnibjbqkuhklv.supabase.co").rstrip("/")
PARTY_CARD_FILENAME = "partido.png"
MAX_PARTIES_PER_PAGE = 6
MAX_SELECT_CANDIDATURAS = 125
MAX_DB_PAGE = 750
OWNER_ELECTORAL_ID = int(os.getenv("ELECTORAL_OWNER_ID", "1396303514120228956"))

# Censo regional oficial: obligatorio en elecciones generales y regionales.
# Respaldo si la configuración del servidor no define ROLE_<REGIÓN>.
# Roles del servidor 1559527103420965016.
REGION_ROLE_IDS = {
    "BAGUETTE": 1559527104339517466,
    "PIMBO": 1559527104339517465,
    "PRETZEL": 1559527104339517464,
    "CROISSANT": 1559527104339517463,
    "SINGLUTEN": 1559527104339517462,
    "PANPLANO": 1559527104339517461,
}
if os.getenv("ELECTORAL_REGION_ROLES_JSON"):
    try:
        _override = {str(k).upper(): int(v) for k, v in json.loads(os.environ["ELECTORAL_REGION_ROLES_JSON"]).items()}
        if set(_override) == set(REGION_ROLE_IDS) and len(set(_override.values())) == len(REGION_ROLE_IDS):
            REGION_ROLE_IDS = _override
        else:
            logger.error("Ignorado ELECTORAL_REGION_ROLES_JSON: deben incluirse las seis regiones con roles distintos")
    except (ValueError, TypeError):
        logger.exception("Ignorado ELECTORAL_REGION_ROLES_JSON inválido")

REGIONES: dict[str, str] = {
    "BAGUETTE":  "Baguette 🥖",
    "PIMBO":     "Pimbo 🍞",
    "PRETZEL":   "Pretzel 🥨",
    "CROISSANT": "Croissant 🥐",
    "SINGLUTEN": "Sin Glúten 🌾",
    "PANPLANO":  "Pan Plano/Arepa 🫓",
}

ESCANOS_POR_REGION: dict[str, int] = {
    "BAGUETTE":  9,
    "PIMBO":     8,
    "PRETZEL":   8,
    "CROISSANT": 9,
    "SINGLUTEN": 8,
    "PANPLANO":  8,
}

ESTADOS_LEGIBLES = {"abierto": "🟢 abierto", "contando": "🟡 contando", "finalizado": "🏁 finalizado"}

# ──────────────────────────────────────────────────────────────
# Utilidades
# ──────────────────────────────────────────────────────────────

def _dhondt(votos: dict[str, int], escanos: int) -> dict[str, int]:
    if not votos or escanos <= 0:
        return {}
    resultado: dict[str, int] = {k: 0 for k in votos}
    import heapq
    cocientes = [(-v, pid) for pid, v in votos.items() if v > 0]
    heapq.heapify(cocientes)
    for _ in range(escanos):
        if not cocientes:
            break
        neg_voto, ganador = heapq.heappop(cocientes)
        resultado[ganador] += 1
        nuevo = votos[ganador] / (resultado[ganador] + 1)
        heapq.heappush(cocientes, (-nuevo, ganador))
    return resultado


def _base_embed(title: str, color: discord.Color = discord.Color.blurple()) -> discord.Embed:
    return discord.Embed(title=title, color=color, timestamp=datetime.now(timezone.utc))


def _truncate(text: str, limit: int = 1020) -> str:
    return text if len(text) <= limit else text[:limit - 3] + "..."


async def _safe_defer(interaction: discord.Interaction, *, ephemeral: bool = False) -> bool:
    """Reconoce la interacción cuanto antes y registra 10062 sin asumir que fue timeout."""
    if interaction.response.is_done():
        return True
    try:
        await interaction.response.defer(ephemeral=ephemeral)
        return True
    except discord.NotFound as e:
        try:
            age = (datetime.now(timezone.utc) - interaction.created_at).total_seconds()
        except Exception:
            age = -1
        hint = "posible sesión/instancia duplicada" if 0 <= age < 2.5 else "posible timeout o interacción inválida"
        logger.warning(
            "Discord rechazó la interacción | id=%s command=%s code=%s age=%.2fs hint=%s",
            getattr(interaction, "id", "?"),
            getattr(getattr(interaction, "command", None), "name", None),
            getattr(e, "code", None),
            age,
            hint,
        )
        return False
    except discord.HTTPException as e:
        logger.warning(
            "No se pudo hacer defer | id=%s code=%s error=%s",
            getattr(interaction, "id", "?"), getattr(e, "code", None), e
        )
        return False


def _parse_uid(raw: str) -> Optional[str]:
    """Extrae el ID numérico de <@123…> o texto puro."""
    raw = raw.strip()
    if raw.startswith("<@") and raw.endswith(">"):
        raw = raw.lstrip("<@").rstrip(">").lstrip("!")
    return raw if raw.isdigit() else None


def _rol_dpi(guild_id: int) -> int:
    """Permite una configuración multiserver sin usar roles de regularización."""
    try:
        valor = getattr(config_for(guild_id), "ROLE_DPI", None)
        if valor is not None:
            return int(valor)
    except (TypeError, ValueError, AttributeError, KeyError):
        logger.warning("ROLE_DPI inválido en la configuración del servidor %s", guild_id)
    return ROLE_DPI


def _roles_regionales(guild_id: int) -> dict[str, int]:
    """ROLE_<REGIÓN> de la configuración del servidor; REGION_ROLE_IDS si falta o es inválido."""
    try:
        cfg = config_for(guild_id)
    except Exception:
        logger.warning("Sin configuración multiserver para %s; se usan los roles regionales por defecto", guild_id)
        cfg = None
    roles: dict[str, int] = {}
    for region, por_defecto in REGION_ROLE_IDS.items():
        valor = getattr(cfg, "ROLE_" + region, None) if cfg is not None else None
        try:
            roles[region] = int(valor) if valor not in (None, "", 0, "0") else por_defecto
        except (TypeError, ValueError):
            logger.warning("ROLE_%s inválido en el servidor %s", region, guild_id)
            roles[region] = por_defecto
    return roles


def _is_eligible_citizen(member: discord.Member | discord.User) -> bool:
    """Solo miembros humanos con DPI verificado, nunca roles alternativos."""
    return (
        isinstance(member, discord.Member)
        and not member.bot
        and any(role.id == _rol_dpi(member.guild.id) for role in member.roles)
    )


async def _miembro_con_dpi_actual(interaction: discord.Interaction) -> discord.Member | None:
    """Consulta Discord en vivo, falla cerrado si no puede verificar el DPI."""
    if not interaction.guild or not isinstance(interaction.user, discord.Member):
        return None
    try:
        member = await interaction.guild.fetch_member(interaction.user.id)
    except (discord.NotFound, discord.Forbidden, discord.HTTPException):
        logger.warning("No se pudo consultar DPI vigente de %s en %s",
                       interaction.user.id, interaction.guild_id, exc_info=True)
        return None
    return member if _is_eligible_citizen(member) else None


def _normalizar_siglas(siglas: str) -> str:
    return re.sub(r"[^A-Z0-9-]", "", str(siglas or "").upper().strip())[:10]


def _normalizar_color(raw: str | None, fallback: str = "5865F2") -> str:
    value = str(raw or "").strip().removeprefix("#").upper()
    return value if re.fullmatch(r"[0-9A-F]{6}", value) else fallback


def _nombre_rol_partido(partido: dict) -> str:
    return str(partido["nombre"]).strip()[:100]


def _afiliados_ids(partido: dict) -> set[str]:
    ids = {
        uid
        for afiliacion in partido.get("afiliaciones") or []
        if isinstance(afiliacion, dict)
        and (uid := _parse_uid(str(afiliacion.get("user_id") or "")))
    }
    lider = _parse_uid(str(partido.get("lider_id") or ""))
    if lider:
        ids.add(lider)
    return ids


def _afiliados_por_antiguedad(partido: dict, lider: str) -> list[str]:
    """Ordena por fecha real y conserva el orden registrado si falta la fecha."""
    afiliaciones = []
    for afiliacion in partido.get("afiliaciones") or []:
        if not isinstance(afiliacion, dict):
            continue
        uid = _parse_uid(str(afiliacion.get("user_id") or ""))
        if not uid or uid == lider:
            continue
        try:
            desde = datetime.fromisoformat(str(afiliacion.get("desde") or "").replace("Z", "+00:00"))
            desde = desde.replace(tzinfo=timezone.utc) if desde.tzinfo is None else desde
        except ValueError:
            desde = datetime.max.replace(tzinfo=timezone.utc)
        afiliaciones.append((desde, uid))
    afiliaciones.sort(key=lambda afiliacion: afiliacion[0])
    return list(dict.fromkeys(uid for _, uid in afiliaciones))


def _url_logo_segura(url: str | None) -> bool:
    """Aceptar únicamente hosts públicos HTTPS, evitando localhost/IP privadas."""
    if not url:
        return True
    try:
        parsed = urlsplit(url.strip())
        if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None or parsed.password is not None:
            return False
        if parsed.port not in (None, 443):
            return False
        host = parsed.hostname.lower().rstrip(".")
        if host == urlsplit(PARTY_LOGO_STORAGE_URL).hostname:
            return parsed.path.startswith(("/storage/v1/object/public/", "/storage/v1/render/image/public/"))
        # Lista cerrada para evitar DNS rebinding y recursos internos vía SSRF.
        permitidos = {"cdn.discordapp.com", "media.discordapp.net", "i.imgur.com"}
        hosts_extra = {h.strip().lower() for h in os.getenv("ELECTORAL_IMAGE_HOSTS", "").split(",") if h.strip()}
        return host in (permitidos | hosts_extra)
    except (ValueError, TypeError):
        return False


@lru_cache(maxsize=32)
def _fuente_tarjeta(size: int, bold: bool = False):
    system = "arialbd.ttf" if bold else "arial.ttf"
    noto = "NotoSans-Bold.ttf" if bold else "NotoSans-Regular.ttf"
    dejavu = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    for path in (PARTY_FONT_PATH, system, noto, dejavu):
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _imagen_tarjeta(data: bytes | None):
    if not data:
        return None
    try:
        with Image.open(io.BytesIO(data)) as original:
            if original.width * original.height <= 24_000_000:
                return ImageOps.exif_transpose(original).convert("RGBA")
    except (OSError, ValueError, Image.DecompressionBombError):
        return None
    return None


def _region_del_elector(member: discord.Member) -> tuple[str | None, str | None]:
    """Circunscripción única comprobada mediante roles de Discord; nunca elegir región manualmente."""
    if not isinstance(member, discord.Member) or member.bot:
        return None, "Solo pueden votar miembros humanos del servidor."
    roles = {role.id for role in member.roles}
    regiones = [region for region, rid in _roles_regionales(member.guild.id).items() if rid in roles]
    if not regiones:
        return None, "No tienes asignado un rol regional. Solicita la corrección del censo."
    if len(regiones) != 1:
        return None, "Tienes más de un rol regional. Debe corregirse antes de votar para evitar conflictos de censo."
    return regiones[0], None


def _region_habilitada(member: discord.Member, region: str | None) -> bool:
    region_elector, error = _region_del_elector(member)
    return error is None and region is not None and region_elector == region


def _participacion_region_valida(member: discord.Member, proceso: dict, candidatura: dict) -> bool:
    region_elector, error = _region_del_elector(member)
    if error or not region_elector:
        return False
    region_candidatura = candidatura.get("region_id")
    if region_candidatura != region_elector:
        return False
    if proceso.get("tipo") == "generales":
        return region_candidatura in REGIONES
    if proceso.get("tipo") == "regionales":
        return proceso.get("region_id") == region_elector
    return False


def _normalizar_titulo(texto: str, *, max_len: int = 110) -> str:
    return " ".join((texto or "").split())[:max_len]


def _es_error_duplicado(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "23505" in msg or "unique" in msg or "duplicate" in msg or "ya ha votado" in msg


# ──────────────────────────────────────────────────────────────
# HELPERS DE VOTOS — tabla electa_votos
# ──────────────────────────────────────────────────────────────

def _registrar_voto_db(
    sb: "Client", proceso_id: str, voter_id: str, opcion: str,
    p_region_id: str | None = None,
) -> None:
    """Voto atómico: el RPC V4.1 cruza la circunscripción acreditada con la candidatura."""
    resultado = ejecutar_rpc(sb, "electa_procesos_electorales", "electa_emitir_voto_seguro", {
        "p_proceso_id": proceso_id, "p_voter_id": voter_id,
        "p_opcion": opcion, "p_region_id": p_region_id,
    })
    if resultado.data is not True and resultado.data != "true":
        raise RuntimeError("La base de datos no confirmó el registro del voto")


def _bloquear_urna_db(sb: "Client", proceso_id: str) -> bool:
    """Pasa abierto → contando bajo el mismo bloqueo de fila usado por el voto."""
    result = ejecutar_rpc(sb, "electa_procesos_electorales", "electa_bloquear_urna", {"p_proceso_id": proceso_id})
    return result.data is True or result.data == "true"


def _finalizar_resultado_db(sb: "Client", proceso_id: str, resultado: dict) -> None:
    """Publica resultado + votos_totales en una transacción al finalizar el recuento."""
    resultado_rpc = ejecutar_rpc(sb, "electa_procesos_electorales", "electa_finalizar_recuento", {
        "p_proceso_id": proceso_id, "p_resultado": resultado,
    })
    if resultado_rpc.data is not True and resultado_rpc.data != "true":
        raise RuntimeError("El proceso no estaba bloqueado para recuento")


def _conteo_completo_db(sb: "Client", proceso_id: str) -> dict[str, int]:
    """Recuento agregado en PostgreSQL, sin el límite de filas de PostgREST."""
    result = ejecutar_rpc(sb, "electa_procesos_electorales", "electa_recuento", {"p_proceso_id": proceso_id})
    data = result.data or {}
    if not isinstance(data, dict):
        raise ValueError("Respuesta de recuento inválida")
    return {str(k): int(v) for k, v in data.items()}


def _contar_votos_referendum(sb: "Client", proceso_id: str) -> dict[str, int]:
    conteo = _conteo_completo_db(sb, proceso_id)
    return {k: conteo.get(k, 0) for k in ("SI", "NO", "ABSTENCION")}


def _contar_votos_partido(sb: "Client", proceso_id: str) -> dict[str, int]:
    return _conteo_completo_db(sb, proceso_id)


# ──────────────────────────────────────────────────────────────
# VISTAS DE VOTACIÓN
# ──────────────────────────────────────────────────────────────

class VotoReferendumView(discord.ui.View):
    """Vista persistente de referéndum con custom_id único por proceso."""
    def __init__(self, proceso_id: str, sb: "Client"):
        super().__init__(timeout=None)
        self.proceso_id = proceso_id
        self.sb = sb
        for label, style, opcion in (
            ("✅ SÍ", discord.ButtonStyle.success, "SI"),
            ("❌ NO", discord.ButtonStyle.danger, "NO"),
            ("⬜ ABSTENCIÓN", discord.ButtonStyle.secondary, "ABSTENCION"),
        ):
            button = discord.ui.Button(
                label=label,
                style=style,
                custom_id=f"electoral:ref:{proceso_id}:{opcion}",
            )
            async def callback(interaction: discord.Interaction, op=opcion):
                await self._registrar_voto(interaction, op)
            button.callback = callback
            self.add_item(button)

    async def _registrar_voto(self, interaction: discord.Interaction, opcion: str) -> None:
        if not interaction.guild or not _is_eligible_citizen(interaction.user):
            await interaction.response.send_message(
                DPI_REQUERIDO, ephemeral=True
            )
            return
        if not await _safe_defer(interaction, ephemeral=True):
            return
        uid = str(interaction.user.id)

        try:
            res = await asyncio.to_thread(
                lambda: self.sb.table("electa_procesos_electorales")
                .select("tipo,estado,guild_id")
                .eq("id", self.proceso_id)
                .limit(1)
                .execute()
            )
            if not res.data:
                await interaction.followup.send("❌ Proceso no encontrado.", ephemeral=True); return
            row = res.data[0]
            if row.get("tipo") != "referendum" or row.get("estado") != "abierto":
                await interaction.followup.send("❌ Esta consulta no está abierta.", ephemeral=True); return
            if not interaction.guild or str(interaction.guild.id) != str(row.get("guild_id")):
                await interaction.followup.send("❌ Esta votación pertenece a otro servidor.", ephemeral=True); return
        except Exception:
            logger.exception("Error verificando referéndum %s", self.proceso_id)
            await interaction.followup.send("❌ No se pudo verificar el proceso. Inténtalo después.", ephemeral=True); return

        if opcion not in {"SI", "NO", "ABSTENCION"}:
            await interaction.followup.send("❌ Opción de voto inválida.", ephemeral=True); return

        if await _miembro_con_dpi_actual(interaction) is None:
            await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
            return
        try:
            await asyncio.to_thread(_registrar_voto_db, self.sb, self.proceso_id, uid, opcion)
            await interaction.followup.send(f"✅ Tu respuesta (**{opcion}**) se ha registrado. La confirmación es solo para ti.", ephemeral=True)
        except Exception as e:
            if _es_error_duplicado(e):
                await interaction.followup.send("⚠️ Ya has emitido tu voto.", ephemeral=True)
            else:
                logger.exception("Error registrando voto de referéndum")
                await interaction.followup.send("❌ No se pudo registrar el voto.", ephemeral=True)


class VotoPartidoSelect(discord.ui.Select):
    def __init__(self, proceso_id: str, candidaturas: list[dict], sb: "Client", chunk_index: int = 0):
        self.proceso_id = proceso_id
        self.sb = sb
        self.candidaturas = candidaturas
        self._cand_map: dict[str, dict] = {c["id"]: c for c in candidaturas}

        options = []
        seen_labels: set[str] = set()
        for c in candidaturas[:25]:
            region_id = c.get("region_id")
            region_str = REGIONES.get(region_id, "") if region_id else "Todas las regiones"
            base_label = c["siglas"].upper()
            label = f"{base_label} — {region_str}" if region_id else base_label
            original, suffix = label, 2
            while label in seen_labels:
                label = f"{original} ({suffix})"
                suffix += 1
            seen_labels.add(label)
            candidato = str(c.get("candidato_user_id") or "—")
            options.append(discord.SelectOption(
                label=label[:100],
                value=c["id"],
                description=f"Candidato: {candidato}"[:100],
            ))

        super().__init__(
            placeholder=("Elige una candidatura…" if chunk_index == 0 else f"Más candidaturas · bloque {chunk_index + 1}"),
            min_values=1,
            max_values=1,
            options=options,
            custom_id=f"electoral:partido:{proceso_id}:{chunk_index}",
            row=min(chunk_index, 4),
        )

    async def callback(self, interaction: discord.Interaction) -> None:
        if not interaction.guild or not _is_eligible_citizen(interaction.user):
            await interaction.response.send_message(
                DPI_REQUERIDO, ephemeral=True
            )
            return
        if not await _safe_defer(interaction, ephemeral=True):
            return
        uid = str(interaction.user.id)
        candidatura_id = self.values[0]
        if candidatura_id not in self._cand_map:
            await interaction.followup.send("❌ Candidatura inválida para este proceso.", ephemeral=True); return
        if not interaction.guild or not isinstance(interaction.user, discord.Member):
            await interaction.followup.send("❌ Debes votar desde el servidor.", ephemeral=True); return
        try:
            actual = await asyncio.to_thread(lambda: self.sb.table("electa_candidaturas")
                .select("id,proceso_id,region_id,validado")
                .eq("id", candidatura_id).eq("proceso_id", self.proceso_id).limit(1).execute())
            current = (actual.data or [None])[0]
            proceso = await asyncio.to_thread(lambda: self.sb.table("electa_procesos_electorales")
                .select("tipo,region_id,estado,guild_id")
                .eq("id", self.proceso_id).limit(1).execute())
            pdata = (proceso.data or [None])[0]
        except Exception:
            logger.exception("Fallo verificando circunscripción")
            await interaction.followup.send("❌ No se pudo comprobar tu circunscripción.", ephemeral=True); return

        if not pdata:
            await interaction.followup.send("❌ Proceso no encontrado.", ephemeral=True); return
        if pdata.get("estado") != "abierto":
            await interaction.followup.send("❌ Votación cerrada.", ephemeral=True); return
        if str(interaction.guild.id) != str(pdata.get("guild_id")):
            await interaction.followup.send("❌ Esta votación pertenece a otro servidor.", ephemeral=True); return
        if not current or current.get("validado") is False or not _participacion_region_valida(interaction.user, pdata, current):
            await interaction.followup.send("❌ Candidatura cerrada o no correspondiente a tu circunscripción.", ephemeral=True); return

        member_actual = await _miembro_con_dpi_actual(interaction)
        if member_actual is None:
            await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
            return
        region_elector, error_region = _region_del_elector(member_actual)
        if error_region or not region_elector or not _participacion_region_valida(member_actual, pdata, current):
            await interaction.followup.send(f"❌ {error_region or 'Esta candidatura no corresponde a tu circunscripción.'}", ephemeral=True)
            return

        try:
            await asyncio.to_thread(
                _registrar_voto_db, self.sb, self.proceso_id, uid, candidatura_id,
                p_region_id=region_elector,
            )
        except Exception as e:
            if _es_error_duplicado(e):
                await interaction.followup.send("⚠️ Ya has votado.", ephemeral=True)
            else:
                logger.exception("Error registrando voto electoral")
                await interaction.followup.send("❌ Error registrando voto.", ephemeral=True)
            return

        # No publicar resultados parciales: el recuento se consolida al cerrar la urna.
        nombre_p = self._cand_map[candidatura_id].get("siglas", "partido seleccionado")
        await interaction.followup.send(f"✅ Voto registrado para **{nombre_p}**. ¡Gracias!", ephemeral=True)
        # ← NO llamar self.view.stop(): la view es persistente (timeout=None)
        #   para que otros usuarios puedan seguir votando.


class VotoPartidoView(discord.ui.View):
    """Selects de 25 candidaturas; persistente para papeletas antiguas u ocasionalmente temporal."""
    def __init__(self, proceso_id: str, candidaturas: list[dict], sb: "Client", *, timeout: float | None = None):
        super().__init__(timeout=timeout)
        bloques = [candidaturas[i:i + 25] for i in range(0, min(len(candidaturas), 125), 25)]
        for idx, bloque in enumerate(bloques[:5]):
            if bloque:
                self.add_item(VotoPartidoSelect(proceso_id, bloque, sb, idx))


async def _abrir_papeleta_privada(interaction: discord.Interaction, proceso_id: str, sb: "Client") -> None:
    """Papeleta consultada al momento, circunscripción automática y privacidad total."""
    if not _is_eligible_citizen(interaction.user):
        await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True)
        return
    if not await _safe_defer(interaction, ephemeral=True):
        return
    member = await _miembro_con_dpi_actual(interaction)
    if member is None:
        await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
        return
    try:
        p_res = await asyncio.to_thread(
            lambda: sb.table("electa_procesos_electorales")
            .select("id,tipo,estado,region_id,guild_id,titulo,descripcion")
            .eq("id", proceso_id).limit(1).execute()
        )
        proceso = (p_res.data or [None])[0]
        if (not proceso or proceso.get("estado") != "abierto"
                or str(proceso.get("guild_id")) != str(interaction.guild_id)):
            await interaction.followup.send("🔒 Esta urna no está abierta en este servidor.", ephemeral=True)
            return

        if proceso.get("tipo") == "referendum":
            embed = _base_embed(f"🗳️ {str(proceso.get('titulo') or 'Referéndum')[:220]}", discord.Color.blue())
            embed.description = (
                f"{_truncate(str(proceso.get('descripcion') or 'Marca tu respuesta.'), 2000)}\n\n"
                "**Tu respuesta será privada.** Solo se permite un voto por proceso."
            )
            await interaction.followup.send(embed=embed, view=VotoReferendumView(proceso_id, sb), ephemeral=True)
            return

        if proceso.get("tipo") not in {"generales", "regionales"}:
            await interaction.followup.send("❌ Este tipo de votación no está disponible.", ephemeral=True)
            return
        region, error = _region_del_elector(member)
        if error:
            await interaction.followup.send(f"❌ {error} Usa `/censo-electoral` para más detalles.", ephemeral=True)
            return
        if proceso["tipo"] == "regionales" and proceso.get("region_id") != region:
            await interaction.followup.send(
                f"❌ Esta elección es de **{REGIONES.get(proceso.get('region_id'), 'otra región')}**, "
                f"pero tu circunscripción es **{REGIONES[region]}**.", ephemeral=True
            )
            return
        res = await asyncio.to_thread(
            lambda: sb.table("electa_candidaturas")
            .select("id,siglas,region_id,validado,candidato_user_id")
            .eq("proceso_id", proceso_id).eq("region_id", region)
            .order("siglas").limit(MAX_SELECT_CANDIDATURAS + 1).execute()
        )
        candidaturas = [c for c in (res.data or []) if c.get("validado") is not False]
        if not candidaturas:
            await interaction.followup.send("ℹ️ Tu circunscripción todavía no tiene candidaturas válidas.", ephemeral=True)
            return
        if len(candidaturas) > MAX_SELECT_CANDIDATURAS:
            await interaction.followup.send("⚠️ Hay más candidaturas de las que admite este panel. Avisa al equipo electoral.", ephemeral=True)
            return
        embed = _base_embed(f"🗳️ Papeleta privada · {REGIONES[region]}", discord.Color.gold())
        embed.description = (
            f"**{_truncate(str(proceso.get('titulo') or 'Elecciones'), 250)}**\n"
            f"Circunscripción: **{REGIONES[region]}** · "
            f"Candidaturas: **{len(candidaturas)}**\n\n"
            "Selecciona **una candidatura**. Solo puedes votar una vez en todo el proceso. "
            "Nadie verá tu selección en el canal."
        )
        await interaction.followup.send(
            embed=embed, view=VotoPartidoView(proceso_id, candidaturas, sb, timeout=180), ephemeral=True
        )
    except Exception:
        logger.exception("Error abriendo papeleta privada %s", proceso_id)
        await interaction.followup.send("❌ No se pudo consultar tu papeleta. Inténtalo de nuevo.", ephemeral=True)


class UrnaPorCircunscripcionView(discord.ui.View):
    """Botón persistente que abre exclusivamente la papeleta privada del votante."""

    def __init__(self, proceso_id: str, sb: "Client"):
        super().__init__(timeout=None)
        self.proceso_id = proceso_id
        self.sb = sb
        boton = discord.ui.Button(
            label="🗳️ Abrir mi papeleta privada", style=discord.ButtonStyle.primary,
            custom_id=f"electoral:urna:region:{proceso_id}",
        )
        boton.callback = self._mostrar_papeleta
        self.add_item(boton)
        # Enlace a la web (los botones de enlace no necesitan custom_id ni callback).
        if ELECTORAL_WEB_URL:
            self.add_item(discord.ui.Button(label="Votar en la web", style=discord.ButtonStyle.link, url=ELECTORAL_WEB_URL))

    async def _mostrar_papeleta(self, interaction: discord.Interaction) -> None:
        await _abrir_papeleta_privada(interaction, self.proceso_id, self.sb)


class MisUrnasView(discord.ui.View):
    """Selector privado, paginado y limitado al miembro que utilizó /votar."""

    def __init__(self, procesos: list[dict], sb: "Client", user_id: int):
        super().__init__(timeout=180)
        self.procesos = procesos
        self.sb = sb
        self.user_id = user_id
        self.page = 0
        self._render()

    @property
    def pages(self) -> int:
        return max(1, (len(self.procesos) + 24) // 25)

    async def interaction_check(self, interaction: discord.Interaction) -> bool:
        if interaction.user.id == self.user_id:
            return True
        await interaction.response.send_message("❌ Este menú pertenece a otra persona. Usa `/votar`.", ephemeral=True)
        return False

    def _render(self) -> None:
        self.clear_items()
        procesos = self.procesos[self.page * 25:(self.page + 1) * 25]
        etiquetas = {"referendum": "Referéndum", "generales": "Generales", "regionales": "Regionales"}
        opciones = [discord.SelectOption(
            label=str(p.get("titulo") or "Proceso electoral")[:100], value=str(p["id"]),
            description=(etiquetas.get(p.get("tipo"), "Elección") +
                         (" · " + REGIONES.get(p.get("region_id"), "") if p.get("region_id") else ""))[:100],
        ) for p in procesos]
        selector = discord.ui.Select(placeholder="🗳️ Elige una votación abierta…", options=opciones, row=0)
        selector.callback = self._abrir
        self.add_item(selector)
        if self.pages > 1:
            anterior = discord.ui.Button(label="◀ Anterior", style=discord.ButtonStyle.secondary,
                                         disabled=self.page == 0, row=1)
            siguiente = discord.ui.Button(label="Siguiente ▶", style=discord.ButtonStyle.secondary,
                                          disabled=self.page == self.pages - 1, row=1)
            anterior.callback = self._anterior
            siguiente.callback = self._siguiente
            self.add_item(anterior)
            self.add_item(siguiente)

    async def _abrir(self, interaction: discord.Interaction) -> None:
        proceso_id = (interaction.data or {}).get("values", [None])[0]
        if proceso_id not in {str(p["id"]) for p in self.procesos}:
            await interaction.response.send_message("❌ Selección no válida.", ephemeral=True)
            return
        await _abrir_papeleta_privada(interaction, proceso_id, self.sb)

    async def _anterior(self, interaction: discord.Interaction) -> None:
        self.page = max(0, self.page - 1)
        self._render()
        await interaction.response.edit_message(view=self)

    async def _siguiente(self, interaction: discord.Interaction) -> None:
        self.page = min(self.pages - 1, self.page + 1)
        self._render()
        await interaction.response.edit_message(view=self)


# ──────────────────────────────────────────────────────────────
# VISTAS PARA SELECCIONAR PROCESO (abrir/cerrar sin teclear ID)
# ──────────────────────────────────────────────────────────────

class SeleccionProcesoParaCerrarView(discord.ui.View):
    """Muestra los procesos abiertos y cierra el seleccionado."""

    def __init__(self, procesos: list[dict], cog: "ElectoralCog"):
        super().__init__(timeout=120)
        self.cog = cog

        options = [
            discord.SelectOption(
                label=p["titulo"][:100],
                value=p["id"],
                description=f"{p['tipo'].capitalize()} — inicio: {str(p.get('fecha_inicio', ''))[:10]}",
            )
            for p in procesos[:25]
        ]
        select = discord.ui.Select(
            placeholder="Selecciona el proceso a cerrar…",
            min_values=1,
            max_values=1,
            options=options,
        )
        select.callback = self._on_selected
        self.add_item(select)

    async def _on_selected(self, interaction: discord.Interaction):
        proceso_id = interaction.data["values"][0]
        if not await _safe_defer(interaction, ephemeral=True):
            return
        self.stop()

        if not self.cog._puede_organizar(interaction):
            await interaction.followup.send("❌ Ya no tienes autorización para gestionar elecciones.", ephemeral=True); return
        proceso = await self.cog._get_proceso(proceso_id)
        if not proceso:
            await interaction.followup.send("❌ Proceso no encontrado.", ephemeral=True); return
        if proceso["estado"] != "abierto":
            await interaction.followup.send("⚠️ Ya está cerrado.", ephemeral=True); return

        guild_obj = self.cog.bot.get_guild(self.cog.config.GUILD_ID)
        try:
            bloqueado = await asyncio.to_thread(_bloquear_urna_db, self.cog.sb, proceso_id)
        except Exception:
            logger.exception("No se pudo bloquear la urna")
            await interaction.followup.send("❌ No se pudo bloquear la urna. Comprueba la migración SQL V4.", ephemeral=True); return
        if not bloqueado:
            await interaction.followup.send("⚠️ El proceso ya no estaba abierto. No se ha duplicado el recuento.", ephemeral=True); return
        tipo = proceso["tipo"]
        try:
            if tipo == "referendum":
                embed = await self.cog._cerrar_referendum(proceso)
            elif tipo in ("generales", "regionales"):
                embed = await self.cog._cerrar_elecciones(proceso, guild_obj)
            else:
                raise ValueError(f"Tipo desconocido: {tipo}")
        except Exception:
            logger.exception("La urna está bloqueada, pero el cierre falló: %s", proceso_id)
            await interaction.followup.send(
                "⚠️ La urna quedó bloqueada en `contando`. No se admitirán nuevos votos. "
                "Revisa el error y utiliza `/recontar-proceso` para completarlo.", ephemeral=True)
            return

        if ELECTORAL_WEB_URL:
            embed.add_field(name="Resultados en la web", value=ELECTORAL_WEB_URL, inline=False)
        canal = await self.cog._canal_general()
        if canal:
            try:
                await canal.send(embed=embed)
            except Exception as e:
                logger.warning(f"SeleccionProcesoParaCerrarView canal: {e}")
        await interaction.followup.send(embed=embed)


class SeleccionProcesoParaAbrirVotacionView(discord.ui.View):
    """Muestra los procesos abiertos y publica los botones de voto del seleccionado."""

    def __init__(self, procesos: list[dict], cog: "ElectoralCog"):
        super().__init__(timeout=120)
        self.cog = cog

        options = [
            discord.SelectOption(
                label=p["titulo"][:100],
                value=p["id"],
                description=f"{p['tipo'].capitalize()} — inicio: {str(p.get('fecha_inicio', ''))[:10]}",
            )
            for p in procesos[:25]
        ]
        select = discord.ui.Select(
            placeholder="Selecciona el proceso para abrir votación…",
            min_values=1,
            max_values=1,
            options=options,
        )
        select.callback = self._on_selected
        self.add_item(select)

    async def _on_selected(self, interaction: discord.Interaction):
        proceso_id = interaction.data["values"][0]
        if not await _safe_defer(interaction, ephemeral=True):
            return
        self.stop()

        if not self.cog._puede_organizar(interaction):
            await interaction.followup.send("❌ Ya no tienes autorización para publicar una votación.", ephemeral=True); return
        proceso = await self.cog._get_proceso(proceso_id)
        if not proceso or proceso.get("estado") != "abierto":
            await interaction.followup.send("❌ Proceso no encontrado o cerrado.", ephemeral=True); return

        try:
            candidaturas = [] if proceso["tipo"] == "referendum" else await self.cog._get_candidaturas(proceso_id, strict=True)
        except Exception:
            await interaction.followup.send("❌ No se pudieron consultar las candidaturas. Inténtalo de nuevo.", ephemeral=True)
            return
        if proceso["tipo"] == "generales":
            candidaturas = [c for c in candidaturas if c.get("region_id") in REGIONES and c.get("validado") is not False]
        elif proceso["tipo"] == "regionales":
            candidaturas = [c for c in candidaturas if c.get("region_id") == proceso.get("region_id") and c.get("validado") is not False]
        if not candidaturas and proceso["tipo"] != "referendum":
            await interaction.followup.send("❌ Sin candidaturas registradas.", ephemeral=True); return
        if any(sum(c.get("region_id") == region for c in candidaturas) > MAX_SELECT_CANDIDATURAS for region in REGIONES):
            await interaction.followup.send("❌ Alguna circunscripción supera las 125 candidaturas que admite el panel de voto. No se publicó una urna incompleta.", ephemeral=True)
            return

        tipo = proceso["tipo"]
        if tipo == "referendum":
            embed = _base_embed(f"🗳️ VOTACIÓN ABIERTA — {proceso['titulo']}", discord.Color.blue())
            embed.description = proceso.get("descripcion") or proceso["titulo"]
            embed.set_footer(text="Adelante con la votación.")
            view = VotoReferendumView(proceso_id, self.cog.sb)
        else:
            embed = _base_embed(f"🗳️ VOTACIÓN ABIERTA — {proceso['titulo']}", discord.Color.gold())
            embed.description = (
                "Cada ciudadano vota exclusivamente en su **circunscripción electoral**.\n\n"
                "Pulsa **Abrir mi papeleta privada** para recibir las listas "
                "que se presentan en tu región. No puedes seleccionar una región distinta a la "
                "que figura en tus roles y únicamente se permite un voto por proceso. "
                "**Necesitas el DPI verificado.** También puedes usar `/votar` o votar en la web."
            )
            if tipo == "regionales":
                embed.add_field(name="Circunscripción", value=REGIONES.get(proceso.get("region_id"), "—"), inline=False)
            else:
                resumen = [f"• {REGIONES[r]}: {sum(c.get('region_id') == r for c in candidaturas)} lista(s)" for r in REGIONES]
                embed.add_field(name="Listas por circunscripción", value="\n".join(resumen), inline=False)
            embed.set_footer(text="Solo con DPI verificado y un único rol regional. También puedes usar /votar.")
            view = UrnaPorCircunscripcionView(proceso_id, self.cog.sb)

        canal = await self.cog._canal_general()
        if canal is None:
            await interaction.followup.send("❌ No se encontró el canal general configurado.", ephemeral=True)
            return
        ping = os.getenv("ELECTORAL_PING_VOTACION", "0") == "1"
        try:
            await canal.send(
                content=("@everyone " if ping else "") + "🗳️ **¡Las urnas están abiertas!**",
                embed=embed,
                view=view,
                allowed_mentions=discord.AllowedMentions(everyone=ping, roles=False, users=False),
            )
        except discord.HTTPException:
            logger.exception("No se pudo publicar la votación %s", proceso_id)
            await interaction.followup.send("❌ No se pudo publicar la urna en el canal general.", ephemeral=True)
            return
        await interaction.followup.send("✅ Votación publicada.", ephemeral=True)


# ──────────────────────────────────────────────────────────────
# FLUJO DE PRESENTAR CANDIDATURA (multi-paso con Views + Modal)
# Solo para procesos con inscripción manual (opciones.candidaturas_automaticas = false).
# ──────────────────────────────────────────────────────────────

class SeleccionProcesoView(discord.ui.View):
    def __init__(self, procesos: list[dict], partido: dict, sb: "Client", config):
        super().__init__(timeout=120)
        self.partido = partido
        self.sb      = sb
        self.config  = config
        self._procesos_por_id = {p["id"]: p for p in procesos}

        options = [
            discord.SelectOption(
                label=p["titulo"][:100],
                value=p["id"],
                description=f"{p['tipo'].capitalize()} — inicio: {str(p.get('fecha_inicio', ''))[:10]}",
            )
            for p in procesos[:25]
        ]
        select = discord.ui.Select(
            placeholder="Selecciona el proceso electoral…",
            min_values=1,
            max_values=1,
            options=options,
        )
        select.callback = self._on_proceso_selected
        self.add_item(select)

    async def _on_proceso_selected(self, interaction: discord.Interaction):
        if not _is_eligible_citizen(interaction.user):
            await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True)
            return
        proceso_id = interaction.data["values"][0]
        proceso = self._procesos_por_id.get(proceso_id)
        if not proceso or proceso.get("estado") != "abierto":
            await interaction.response.send_message("❌ Proceso inválido o cerrado.", ephemeral=True)
            return
        tipo = proceso["tipo"]
        if tipo == "generales" and len(_afiliados_ids(self.partido)) < MIN_AFILIADOS_GENERALES:
            await interaction.response.send_message(
                f"❌ Se requieren al menos {MIN_AFILIADOS_GENERALES} afiliados.", ephemeral=True)
            return
        if tipo == "generales":
            view = SeleccionRegionView(proceso, self.partido, self.sb, self.config)
            embed = _base_embed("📍 Elige la circunscripción", discord.Color.gold())
            embed.description = "Selecciona una región o TODAS. Cada circunscripción realiza su propio reparto d'Hondt."
            await interaction.response.edit_message(embed=embed, view=view)
        else:
            rk = proceso.get("region_id") if tipo == "regionales" else None
            await interaction.response.send_modal(CandidatosModal(proceso, self.partido, [rk], self.sb, self.config))
        self.stop()


class SeleccionRegionView(discord.ui.View):
    def __init__(self, proceso: dict, partido: dict, sb: "Client", config):
        super().__init__(timeout=120)
        self.proceso = proceso
        self.partido = partido
        self.sb      = sb
        self.config  = config

        options = [
            discord.SelectOption(
                label="🌍 TODAS",
                value="TODAS",
                description="Presenta candidatura en las 6 circunscripciones a la vez",
            )
        ] + [
            discord.SelectOption(label=nombre, value=clave)
            for clave, nombre in REGIONES.items()
        ]
        select = discord.ui.Select(
            placeholder="Elige circunscripción…",
            min_values=1,
            max_values=1,
            options=options,
        )
        select.callback = self._on_region_selected
        self.add_item(select)

    async def _on_region_selected(self, interaction: discord.Interaction):
        if not _is_eligible_citizen(interaction.user):
            await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True)
            return
        valor    = interaction.data["values"][0]
        regiones = list(REGIONES.keys()) if valor == "TODAS" else [valor]
        modal    = CandidatosModal(self.proceso, self.partido, regiones, self.sb, self.config)
        await interaction.response.send_modal(modal)
        self.stop()


class CandidatosModal(discord.ui.Modal, title="Candidatos de la candidatura"):
    presidente = discord.ui.TextInput(
        label="Presidente — Discord ID o @mención",
        placeholder="ej. 123456789012345678 o @NombreUsuario",
        required=True,
        max_length=32,
    )
    vicepresidente = discord.ui.TextInput(
        label="Vicepresidente — ID o @mención (opcional)",
        placeholder="Deja vacío si no hay vicepresidente",
        required=False,
        max_length=32,
    )
    lista_adicional = discord.ui.TextInput(
        label="Lista adicional — IDs o menciones (opcional)",
        placeholder="Separa candidatos por espacios, comas o saltos de línea",
        required=False,
        max_length=1800,
        style=discord.TextStyle.paragraph,
    )

    def __init__(self, proceso: dict, partido: dict, regiones: list[Optional[str]], sb: "Client", config):
        super().__init__()
        self.proceso = proceso
        self.partido = partido
        self.regiones = regiones
        self.sb = sb
        self.config = config

    async def on_submit(self, interaction: discord.Interaction) -> None:
        if not await _safe_defer(interaction, ephemeral=True):
            return
        if not _is_eligible_citizen(interaction.user):
            await interaction.followup.send(DPI_REQUERIDO, ephemeral=True); return

        try:
            fresh_proceso = await asyncio.to_thread(lambda: self.sb.table("electa_procesos_electorales")
                .select("id,estado,tipo,region_id,guild_id,opciones")
                .eq("id", self.proceso["id"]).limit(1).execute())
            fresh_partido = await asyncio.to_thread(lambda: self.sb.table("electa_partidos")
                .select("id,lider_id,afiliaciones,activo,guild_id")
                .eq("id", self.partido["id"]).limit(1).execute())
            p = (fresh_proceso.data or [None])[0]
            party = (fresh_partido.data or [None])[0]
            if (not p or p.get("estado") != "abierto" or not party or not party.get("activo")
                or str(p.get("guild_id")) != str(interaction.guild_id)
                or str(party.get("guild_id")) != str(interaction.guild_id)
                or str(interaction.user.id) not in _afiliados_ids(party)):
                await interaction.followup.send("❌ El proceso o la afiliación han cambiado. Vuelve a iniciar la candidatura.", ephemeral=True); return
            if (p.get("opciones") or {}).get("candidaturas_automaticas"):
                await interaction.followup.send("ℹ️ Las candidaturas de esta elección se inscribieron al abrir la urna.", ephemeral=True)
                return
            if p.get("tipo") == "generales" and len(_afiliados_ids(party)) < MIN_AFILIADOS_GENERALES:
                await interaction.followup.send("❌ El partido ya no alcanza el mínimo de afiliados.", ephemeral=True); return
            if p.get("tipo") == "regionales" and self.regiones != [p.get("region_id")]:
                await interaction.followup.send("❌ Región incorrecta.", ephemeral=True); return
            if await _miembro_con_dpi_actual(interaction) is None:
                await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
                return
            self.partido = {**self.partido, **party}
        except Exception:
            logger.exception("Error revalidando candidatura")
            await interaction.followup.send("❌ No se pudo validar el proceso electoral.", ephemeral=True); return

        uid_pres = _parse_uid(self.presidente.value)
        if not uid_pres:
            await interaction.followup.send("❌ El ID del Presidente no es válido.", ephemeral=True); return

        uid_vice: Optional[str] = None
        if self.vicepresidente.value.strip():
            uid_vice = _parse_uid(self.vicepresidente.value)
            if not uid_vice:
                await interaction.followup.send("❌ El ID del Vicepresidente no es válido.", ephemeral=True); return
            if uid_vice == uid_pres:
                await interaction.followup.send("❌ Presidente y Vicepresidente no pueden ser la misma persona.", ephemeral=True); return

        miembros_validos = _afiliados_ids(self.partido)
        if uid_pres not in miembros_validos:
            await interaction.followup.send(f"❌ <@{uid_pres}> no pertenece a **{self.partido['siglas']}**.", ephemeral=True); return
        if uid_vice and uid_vice not in miembros_validos:
            await interaction.followup.send(f"❌ <@{uid_vice}> no pertenece a **{self.partido['siglas']}**.", ephemeral=True); return

        if not interaction.guild:
            await interaction.followup.send("❌ Debes presentar la candidatura desde el servidor.", ephemeral=True); return
        for candidato_id in filter(None, (uid_pres, uid_vice)):
            try:
                member = interaction.guild.get_member(int(candidato_id)) or await interaction.guild.fetch_member(int(candidato_id))
            except (discord.NotFound, discord.Forbidden, discord.HTTPException):
                member = None
            if not member or not _is_eligible_citizen(member):
                await interaction.followup.send("❌ Presidente y vicepresidente deben tener el DPI verificado en este servidor.", ephemeral=True); return

        adicionales: list[str] = []
        invalidos: list[str] = []
        raw_extra = str(self.lista_adicional.value or "").strip()
        if raw_extra:
            for token in re.split(r"[,;\s]+", raw_extra):
                if not token.strip():
                    continue
                uid = _parse_uid(token)
                if not uid:
                    invalidos.append(token[:25]); continue
                if uid in {uid_pres, uid_vice} or uid in adicionales:
                    continue
                if uid not in miembros_validos:
                    invalidos.append(f"<@{uid}>"); continue
                adicionales.append(uid)

        if invalidos:
            await interaction.followup.send(
                "❌ Hay candidatos inválidos o no afiliados: " + ", ".join(invalidos[:8]), ephemeral=True
            ); return

        max_extra = MAX_CANDIDATOS_LISTA - (2 if uid_vice else 1)
        if len(adicionales) > max_extra:
            await interaction.followup.send(
                f"❌ La lista admite como máximo **{MAX_CANDIDATOS_LISTA}** candidatos.", ephemeral=True
            ); return

        if adicionales:
            limite = asyncio.Semaphore(5)
            async def comprobar_dpi_candidato(uid: str) -> tuple[str, bool]:
                async with limite:
                    try:
                        # La decisión la toma la respuesta ACTUAL de Discord, no la caché.
                        miembro = await interaction.guild.fetch_member(int(uid))
                    except (discord.NotFound, discord.Forbidden, discord.HTTPException):
                        return uid, False
                    return uid, _is_eligible_citizen(miembro)
            estados = await asyncio.gather(*(comprobar_dpi_candidato(uid) for uid in adicionales))
            sin_dpi = [uid for uid, valido in estados if not valido]
            if sin_dpi:
                await interaction.followup.send(
                    "❌ Todos los candidatos deben tener DPI verificado. "
                    + "Sin verificar: " + ", ".join(f"<@{uid}>" for uid in sin_dpi[:8]),
                    ephemeral=True,
                )
                return

        candidatos_json = [{"user_id": uid_pres, "rol": "Presidente", "posicion": 1}]
        pos = 2
        if uid_vice:
            candidatos_json.append({"user_id": uid_vice, "rol": "Vicepresidente", "posicion": pos})
            pos += 1
        for uid in adicionales:
            candidatos_json.append({"user_id": uid, "rol": "Candidato", "posicion": pos})
            pos += 1

        insertadas: list[dict] = []
        errores: list[str] = []
        for rk in self.regiones:
            rkn = REGIONES.get(rk, "todas las regiones") if rk else "todas las regiones"
            try:
                def comprobar():
                    q = self.sb.table("electa_candidaturas").select("id").eq("proceso_id", self.proceso["id"]).eq("partido_id", self.partido["id"])
                    q = q.is_("region_id", "null") if rk is None else q.eq("region_id", rk)
                    return q.execute()
                dup = await asyncio.to_thread(comprobar)
                if dup.data:
                    errores.append(f"⚠️ Ya existe candidatura en **{rkn}**.")
                    continue
            except Exception:
                logger.exception("Error comprobando candidatura duplicada (%s)", rk)
                errores.append(f"❌ No se pudo comprobar si ya había candidatura en {rkn}.")
                continue

            row = {
                "proceso_id": self.proceso["id"],
                "partido_id": self.partido["id"],
                "siglas": self.partido["siglas"].upper(),
                "candidato_user_id": uid_pres,
                "vicepresidente_user_id": uid_vice,
                "region_id": rk,
                "candidatos": candidatos_json,
                "votos_totales": 0,
                "validado": True,
                "presentado_por": str(interaction.user.id),
            }
            try:
                res = await asyncio.to_thread(lambda row=row: self.sb.table("electa_candidaturas").insert(row).execute())
                if res.data:
                    insertadas.append(res.data[0])
            except Exception:
                logger.exception("Error insertando candidatura (%s)", rk)
                errores.append(f"❌ No se pudo registrar la candidatura en {rkn}.")

        if not insertadas and not errores:
            await interaction.followup.send("❌ No se insertó ninguna candidatura.", ephemeral=True); return

        embed = _base_embed(
            f"📋 Candidatura presentada — {self.partido['siglas'].upper()}",
            discord.Color.green() if insertadas else discord.Color.orange(),
        )
        embed.add_field(name="Proceso", value=self.proceso["titulo"], inline=False)
        resumen_cands = [f"👤 **Presidente:** <@{uid_pres}>"]
        if uid_vice:
            resumen_cands.append(f"👤 **Vicepresidente:** <@{uid_vice}>")
        if adicionales:
            resumen_cands.append(f"🏛️ **Lista adicional:** {len(adicionales)} candidato(s)")
        embed.add_field(name=f"Candidatos ({len(candidatos_json)})", value="\n".join(resumen_cands), inline=False)
        if insertadas:
            regiones_ok = [REGIONES.get(r.get("region_id"), "🌍 TODAS") if r.get("region_id") else "🌍 TODAS" for r in insertadas]
            embed.add_field(name="✅ Registrada en", value=_truncate("\n".join(regiones_ok)), inline=False)
        if errores:
            embed.add_field(name="⚠️ Avisos", value=_truncate("\n".join(errores)), inline=False)
        embed.set_footer(text=f"Presentado por: {interaction.user.display_name}")
        await interaction.followup.send(ephemeral=True, embed=embed)


class PartidosPaginatorView(discord.ui.View):
    def __init__(self, cog: "ElectoralCog", partidos: list[dict], requester_id: int):
        super().__init__(timeout=180)
        self.cog = cog
        self.partidos = partidos
        self.requester_id = requester_id
        self.page = 0
        self._refresh_buttons()

    @property
    def pages(self) -> int:
        return max(1, (len(self.partidos) + MAX_PARTIES_PER_PAGE - 1) // MAX_PARTIES_PER_PAGE)

    def _refresh_buttons(self):
        self.prev.disabled = self.page <= 0
        self.next.disabled = self.page >= self.pages - 1

    async def interaction_check(self, interaction: discord.Interaction) -> bool:
        if interaction.user.id != self.requester_id:
            await interaction.response.send_message("❌ Solo quien abrió la lista puede navegarla.", ephemeral=True)
            return False
        return True

    async def refresh(self, interaction: discord.Interaction):
        self.page = max(0, min(self.page, self.pages - 1))
        self._refresh_buttons()
        await interaction.response.edit_message(embed=self.cog._partidos_list_embed(self.partidos, self.page), view=self)

    @discord.ui.button(label="◀", style=discord.ButtonStyle.secondary)
    async def prev(self, interaction: discord.Interaction, button: discord.ui.Button):
        self.page -= 1
        await self.refresh(interaction)

    @discord.ui.button(label="▶", style=discord.ButtonStyle.secondary)
    async def next(self, interaction: discord.Interaction, button: discord.ui.Button):
        self.page += 1
        await self.refresh(interaction)

    @discord.ui.button(label="Actualizar", style=discord.ButtonStyle.primary)
    async def actualizar(self, interaction: discord.Interaction, button: discord.ui.Button):
        if not await _safe_defer(interaction):
            return
        try:
            self.partidos = await self.cog._get_all_parties(strict=True)
        except Exception:
            await interaction.followup.send("No se pudo actualizar el registro de partidos.", ephemeral=True)
            return
        self.page = min(self.page, self.pages - 1)
        self._refresh_buttons()
        await interaction.edit_original_response(embed=self.cog._partidos_list_embed(self.partidos, self.page), view=self)


class PartidoInfoView(discord.ui.View):
    def __init__(self, cog: "ElectoralCog", partido_id: str):
        super().__init__(timeout=300)
        self.cog = cog
        self.partido_id = partido_id

    @discord.ui.button(label="Actualizar ficha", style=discord.ButtonStyle.secondary)
    async def actualizar(self, interaction: discord.Interaction, button: discord.ui.Button):
        if not await _safe_defer(interaction):
            return
        try:
            partido = await self.cog._get_partido_por_id(self.partido_id)
        except Exception:
            logger.exception("No se pudo actualizar la ficha del partido %s", self.partido_id)
            await interaction.followup.send("No se pudo actualizar la ficha del partido.", ephemeral=True)
            return
        if partido is None:
            await interaction.edit_original_response(
                content="Este partido ya no figura como activo.", embed=None, attachments=[], view=None
            )
            return
        embed, card = await self.cog._ficha_partido(partido, interaction.guild)
        await interaction.edit_original_response(embed=embed, attachments=[card] if card else [], view=self)


# ──────────────────────────────────────────────────────────────
# COG
# ──────────────────────────────────────────────────────────────

class ElectoralCog(commands.Cog, name="Electoral"):
    def __init__(self, bot: commands.Bot, config, supabase, my_guild: discord.Object):
        self.bot      = bot
        self.config   = config
        self.sb       = supabase
        self.my_guild = my_guild
        self._party_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._party_create_lock = asyncio.Lock()
        self._http_session: aiohttp.ClientSession | None = None
        self._register_commands()

    def _register_commands(self):
        guild = self.my_guild
        cmds = [
            self._cmd_crear_partido(),
            self._cmd_votar(),
            self._cmd_guia_electoral(),
            self._cmd_afiliarse_partido(),
            self._cmd_salir_partido(),
            self._cmd_editar_partido(),
            self._cmd_transferir_liderazgo(),
            self._cmd_disolver_partido(),
            self._cmd_crear_referendum(),
            self._cmd_cerrar_proceso(),
            self._cmd_crear_generales(),
            self._cmd_crear_regionales(),
            self._cmd_presentar_candidatura(),
            self._cmd_abrir_votacion(),
            self._cmd_mis_candidaturas(),
            self._cmd_procesos_abiertos(),
            self._cmd_info_partido(),
            self._cmd_lista_partidos(),
            self._cmd_simular_reparto(),
            self._cmd_auditar_proceso(),
            self._cmd_recontar_proceso(),
            self._cmd_mi_participacion(),
            self._cmd_resultados_electorales(),
            self._cmd_censo_electoral(),
            self._cmd_sincronizar_parlamento(),
        ]
        self._registered_command_names = [cmd.name for cmd in cmds]
        for cmd in cmds:
            self.bot.tree.add_command(cmd, guild=guild, override=True)
        # /votacion-al33 se eliminó en v4.6: quitarlo también del árbol si seguía publicado.
        self.bot.tree.remove_command("votacion-al33", guild=guild)

    # ── Autocompletado ─────────────────────────────────────────

    def _ac_procesos(self, estados: tuple[str, ...]):
        """Sugerencias de procesos por título; el valor enviado es el ID."""
        async def autocompletar(interaction: discord.Interaction, current: str) -> list[app_commands.Choice[str]]:
            if not self.sb:
                return []
            try:
                res = await asyncio.to_thread(
                    lambda: self.sb.table("electa_procesos_electorales")
                    .select("id,titulo,tipo,estado,region_id")
                    .eq("guild_id", str(self.config.GUILD_ID)).in_("estado", list(estados))
                    .order("fecha_inicio", desc=True).limit(50).execute()
                )
            except Exception:
                logger.warning("Autocompletado de procesos no disponible", exc_info=True)
                return []
            texto = (current or "").lower()
            opciones = []
            for p in res.data or []:
                titulo = str(p.get("titulo") or "Proceso")
                if texto and texto not in titulo.lower() and not str(p["id"]).startswith(texto):
                    continue
                region = f" · {REGIONES.get(p.get('region_id'), '')}" if p.get("region_id") else ""
                nombre = f"{titulo}{region} ({ESTADOS_LEGIBLES.get(p.get('estado'), p.get('estado'))})"
                opciones.append(app_commands.Choice(name=nombre[:100], value=str(p["id"])))
            return opciones[:25]
        return autocompletar

    def _ac_siglas(self, solo_mios: bool = False):
        """Sugerencias de partidos activos; con solo_mios, los del usuario."""
        async def autocompletar(interaction: discord.Interaction, current: str) -> list[app_commands.Choice[str]]:
            partidos = await self._get_all_parties()
            if solo_mios:
                uid = str(interaction.user.id)
                partidos = [p for p in partidos if uid in _afiliados_ids(p)]
            texto = (current or "").upper()
            opciones = [
                app_commands.Choice(name=f"{p.get('siglas', '?')} · {p.get('nombre', '')}"[:100], value=str(p.get("siglas", "")))
                for p in partidos
                if not texto or texto in str(p.get("siglas", "")).upper() or texto in str(p.get("nombre", "")).upper()
            ]
            return opciones[:25]
        return autocompletar

    # ── Helpers ────────────────────────────────────────────────

    async def cog_load(self):
        """Restaura las views persistentes de procesos abiertos tras un reinicio."""
        logger.info("Electoral v4.6 cargado | pid=%s | bot=%s", os.getpid(), getattr(self.bot.user, "id", None))
        if not self.sb:
            return
        if not self.sincronizar_roles_partidos.is_running():
            self.sincronizar_roles_partidos.start()
        try:
            procesos = await self._get_procesos_abiertos()
            for proceso in procesos:
                pid = proceso.get("id")
                if not pid:
                    continue
                if proceso.get("tipo") == "referendum":
                    self.bot.add_view(VotoReferendumView(pid, self.sb))
                elif proceso.get("tipo") in {"generales", "regionales"}:
                    candidaturas = await self._get_candidaturas(pid)
                    candidaturas = [c for c in candidaturas if c.get("validado") is not False and (c.get("region_id") in REGIONES if proceso.get("tipo") == "generales" else c.get("region_id") == proceso.get("region_id"))]
                    # Nuevo botón persistente, que presenta la papeleta de cada región al pulsarlo.
                    self.bot.add_view(UrnaPorCircunscripcionView(pid, self.sb))
                    # Compatibilidad con mensajes de urna V4 publicados antes de la actualización.
                    if candidaturas and len(candidaturas) <= MAX_SELECT_CANDIDATURAS:
                        self.bot.add_view(VotoPartidoView(pid, candidaturas, self.sb))
            logger.info("Electoral v4.6: restauradas views persistentes para %s procesos", len(procesos))
        except Exception:
            logger.exception("No se pudieron restaurar las views electorales persistentes")

    async def cog_unload(self):
        self.sincronizar_roles_partidos.cancel()
        # El módulo registra comandos directamente en tree: evitar comandos huérfanos al recargar.
        for name in getattr(self, "_registered_command_names", []):
            self.bot.tree.remove_command(name, guild=self.my_guild)
        if self._http_session and not self._http_session.closed:
            await self._http_session.close()

    def _is_ciudadano(self, member: discord.Member) -> bool:
        return _is_eligible_citizen(member) and str(member.guild.id) == str(self.config.GUILD_ID)

    def _puede_organizar(self, interaction: discord.Interaction) -> bool:
        return bool(interaction.guild and str(interaction.guild_id) == str(self.config.GUILD_ID)
                    and isinstance(interaction.user, discord.Member)
                    and (interaction.user.id == OWNER_ELECTORAL_ID or self._is_notificador(interaction.user)))

    async def _get_all_parties(self, *, strict: bool = False) -> list[dict]:
        if not self.sb:
            if strict:
                raise RuntimeError("Supabase no configurado")
            return []
        try:
            res = await asyncio.to_thread(
                lambda: self.sb.table("electa_partidos").select("*")
                .eq("guild_id", str(self.config.GUILD_ID))
                .eq("activo", True)
                .order("creado_at", desc=False).execute()
            )
            return res.data or []
        except Exception:
            logger.exception("Error obteniendo partidos")
            if strict:
                raise
            return []

    async def _parties_for_user(self, user_id: int) -> list[dict]:
        uid = str(user_id)
        return [p for p in await self._get_all_parties() if uid in _afiliados_ids(p)]

    def _party_discord_color(self, party: dict) -> discord.Color:
        try:
            return discord.Color(int(_normalizar_color(party.get("color_hex")), 16))
        except Exception:
            return discord.Color.blurple()

    async def _download_bytes(self, url: str | None) -> bytes | None:
        if not url or not _url_logo_segura(url):
            return None
        if self._http_session is None or self._http_session.closed:
            self._http_session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10))
        try:
            async with self._http_session.get(url.strip(), allow_redirects=False) as resp:
                if resp.status != 200 or (resp.content_length or 0) > PARTY_LOGO_MAX_BYTES:
                    host = urlsplit(url).hostname
                    logger.warning("Logo de partido no disponible | host=%s | HTTP=%s", host, resp.status)
                    return None
                data = bytearray()
                async for chunk in resp.content.iter_chunked(64 * 1024):
                    if len(data) + len(chunk) > PARTY_LOGO_MAX_BYTES:
                        logger.warning("Logo de partido supera el tamaño máximo")
                        return None
                    data.extend(chunk)
                return bytes(data)
        except (aiohttp.ClientError, asyncio.TimeoutError) as e:
            logger.warning("No se pudo descargar un logo de partido | %s", type(e).__name__)
        return None

    def _compose_party_card(self, party: dict, leader_name: str, avatar_bytes: bytes | None, logo_bytes: bytes | None) -> bytes | None:
        if not PIL_AVAILABLE:
            return None
        try:
            accent = self._party_discord_color(party).to_rgb()
            paper, ink = "#F7F6F2", "#171C25"
            muted, line = "#505866", "#DADCD9"
            base = Image.new("RGBA", (PARTY_CARD_WIDTH, PARTY_CARD_HEIGHT), paper)
            draw = ImageDraw.Draw(base)
            draw.rectangle((0, 0, 1599, 13), fill=accent)
            draw.rectangle((0, 14, 535, 899), fill="#EDEDEA")
            draw.line((535, 14, 535, 899), fill=line, width=2)

            def ellipsis(value: str, font, width: int) -> str:
                if draw.textlength(value, font=font) <= width:
                    return value
                while value and draw.textlength(value.rstrip() + "…", font=font) > width:
                    value = value[:-1]
                return value.rstrip() + "…"

            def wrap(value: str, font, width: int, max_lines: int) -> list[str]:
                pending = " ".join(value.split())
                lines = []
                while pending and len(lines) < max_lines:
                    if len(lines) == max_lines - 1:
                        lines.append(ellipsis(pending, font, width))
                        break
                    end = len(pending)
                    while end > 1 and draw.textlength(pending[:end], font=font) > width:
                        end -= 1
                    if end < len(pending):
                        space = pending.rfind(" ", 0, end + 1)
                        if space > 0:
                            end = space
                    lines.append(pending[:end].strip())
                    pending = pending[end:].strip()
                return lines

            def label(x: int, y: int, value: str):
                draw.text((x, y), value, font=_fuente_tarjeta(24, True), fill=muted, anchor="lt")

            def block(x: int, y: int, lines: list[str], font, gap: int):
                for i, text in enumerate(lines):
                    draw.text((x, y + i * gap), text, font=font, fill=ink, anchor="lt")

            siglas = str(party.get("siglas") or "?").upper()
            draw.text((68, 66), "ESTADO PANIENSE", font=_fuente_tarjeta(25, True), fill=ink, anchor="lt")
            draw.text((68, 113), "Registro de partidos", font=_fuente_tarjeta(27), fill=muted, anchor="lt")

            logo_box = (68, 181, 466, 579)
            logo = _imagen_tarjeta(logo_bytes)
            if logo is not None:
                bounds = logo.getchannel("A").point(lambda alpha: 255 if alpha >= 16 else 0).getbbox()
                logo = logo.crop(bounds) if bounds else None
            matte = "#FCFCFA"
            if logo is not None:
                luminance = ImageStat.Stat(logo.convert("L"), mask=logo.getchannel("A")).median[0]
                if luminance >= 186:
                    matte = "#202631"
            draw.rounded_rectangle(logo_box, radius=28, fill=matte, outline=line, width=2)
            if logo is not None:
                logo = ImageOps.contain(logo, (334, 334), Image.Resampling.LANCZOS)
                base.alpha_composite(logo, (267 - logo.width // 2, 380 - logo.height // 2))
            else:
                size = 62
                while size > 34 and draw.textlength(siglas, font=_fuente_tarjeta(size, True)) > 334:
                    size -= 4
                font = _fuente_tarjeta(size, True)
                draw.text((267, 380), ellipsis(siglas, font, 334), font=font, fill=ink, anchor="mm")

            label(68, 631, "LIDERAZGO")
            avatar = _imagen_tarjeta(avatar_bytes)
            if avatar is not None:
                avatar = ImageOps.fit(avatar, (82, 82), Image.Resampling.LANCZOS)
                mask = Image.new("L", (82, 82))
                ImageDraw.Draw(mask).ellipse((0, 0, 81, 81), fill=255)
                base.paste(avatar, (68, 677), mask)
            leader_x = 172 if avatar is not None else 68
            font = _fuente_tarjeta(31, True)
            block(leader_x, 683, wrap(leader_name, font, 466 - leader_x, 2), font, 37)
            draw.line((68, 793, 466, 793), fill=line, width=2)
            draw.text((68, 822), f"COLOR DEL PARTIDO  #{_normalizar_color(party.get('color_hex'))}",
                      font=_fuente_tarjeta(20, True), fill=muted, anchor="lt")
            draw.rounded_rectangle((428, 816, 466, 854), radius=8, fill=accent, outline=line, width=2)

            left, right, width = 600, 1532, 932
            label(left, 66, ellipsis(siglas, _fuente_tarjeta(24, True), width))
            title = str(party.get("nombre") or "").strip() or "Partido"
            for size in (66, 60, 54, 48, 42):
                font = _fuente_tarjeta(size, True)
                title_lines = wrap(title, font, width, 3)
                if not title_lines[-1].endswith("…"):
                    break
            block(left, 115, title_lines, font, size + 5)
            draw.line((left, 340, right, 340), fill=line, width=2)
            label(left, 373, "IDEOLOGÍA")
            font = _fuente_tarjeta(30, True)
            block(left, 413, wrap(str(party.get("ideologia") or "Sin especificar"), font, width, 2), font, 34)

            created = str(party.get("creado_at") or "")[:10]
            try:
                created = datetime.fromisoformat(created).strftime("%d/%m/%Y")
            except ValueError:
                created = "—"
            draw.line((left, 497, right, 497), fill=line, width=2)
            label(left, 525, "FUNDACIÓN")
            label(1066, 525, "AFILIADOS")
            draw.text((left, 564), created, font=_fuente_tarjeta(34, True), fill=ink, anchor="lt")
            draw.text((1066, 564), str(len(_afiliados_ids(party))),
                      font=_fuente_tarjeta(34, True), fill=ink, anchor="lt")
            draw.line((left, 622, right, 622), fill=line, width=2)
            label(left, 654, "DESCRIPCIÓN")
            font = _fuente_tarjeta(28)
            description = str(party.get("descripcion") or "Sin descripción.")
            block(left, 699, wrap(description, font, width, 5), font, 36)

            out = io.BytesIO()
            base.convert("RGB").save(out, format="PNG", optimize=True)
            return out.getvalue()
        except Exception:
            logger.exception("No se pudo componer la tarjeta de partido")
            return None

    async def _build_party_card_file(self, party: dict, guild: discord.Guild | None) -> discord.File | None:
        if not PIL_AVAILABLE:
            return None

        async def obtener_lider():
            uid = _parse_uid(str(party.get("lider_id") or ""))
            if not guild or not uid:
                return None
            try:
                return guild.get_member(int(uid)) or await guild.fetch_member(int(uid))
            except discord.HTTPException:
                return None

        leader, logo_bytes = await asyncio.gather(obtener_lider(), self._download_bytes(party.get("logo_url")))
        avatar_bytes = None
        leader_name = party.get("lider_username") or "Líder no disponible"
        if leader is not None:
            leader_name = leader.display_name
            try:
                avatar_bytes = await leader.display_avatar.with_static_format("png").with_size(128).read()
            except discord.HTTPException:
                pass
        data = await asyncio.to_thread(self._compose_party_card, party, leader_name, avatar_bytes, logo_bytes)
        return discord.File(io.BytesIO(data), filename=PARTY_CARD_FILENAME) if data else None


    def _partidos_list_embed(self, partidos: list[dict], page: int = 0) -> discord.Embed:
        pages = max(1, (len(partidos) + MAX_PARTIES_PER_PAGE - 1) // MAX_PARTIES_PER_PAGE)
        page = max(0, min(page, pages - 1))
        chunk = partidos[page * MAX_PARTIES_PER_PAGE:(page + 1) * MAX_PARTIES_PER_PAGE]
        embed = _base_embed(f"🏛️ Partidos Políticos · {len(partidos)} activos", discord.Color.blurple())
        embed.description = "Usa `/info-partido <siglas>` para abrir la tarjeta completa de un partido."
        for p in chunk:
            embed.add_field(
                name=f"{p.get('siglas','—').upper()} · {p.get('nombre','Partido')}",
                value=(f"👑 <@{p.get('lider_id','0')}> · 👥 {len(_afiliados_ids(p))}"
                       + (f" · <@&{p['discord_role_id']}>" if p.get("discord_role_id") else "")
                       + f"\n🗺️ {p.get('ideologia') or 'No especificada'}"),
                inline=False,
            )
        embed.set_footer(text=f"Página {page+1}/{pages}")
        return embed

    async def _get_proceso(self, proceso_id: str) -> Optional[dict]:
        try:
            res = await asyncio.to_thread(lambda: self.sb.table("electa_procesos_electorales").select("*").eq("id", proceso_id).eq("guild_id", str(self.config.GUILD_ID)).execute())
            return res.data[0] if res.data else None
        except Exception as e:
            logger.error(f"_get_proceso: {e}"); return None

    async def _get_procesos_abiertos(self, tipos: Optional[list[str]] = None, *, strict: bool = False) -> list[dict]:
        try:
            q = (
                self.sb.table("electa_procesos_electorales")
                .select("*")
                .eq("guild_id", str(self.config.GUILD_ID))
                .eq("estado", "abierto")
            )
            if tipos:
                q = q.in_("tipo", tipos)
            return ((await asyncio.to_thread(q.execute)).data) or []
        except Exception:
            logger.exception("No se pudieron consultar procesos electorales abiertos")
            if strict:
                raise
            return []

    async def _get_candidaturas(self, proceso_id: str, *, strict: bool = False) -> list[dict]:
        try:
            candidaturas = []
            while True:
                inicio = len(candidaturas)
                res = await asyncio.to_thread(
                    lambda: self.sb.table("electa_candidaturas").select("*").eq("proceso_id", proceso_id)
                    .order("id").range(inicio, inicio + MAX_DB_PAGE - 1).execute()
                )
                if not res.data:
                    return candidaturas
                candidaturas.extend(res.data)
                if len(res.data) < MAX_DB_PAGE:
                    return candidaturas
        except Exception:
            logger.exception("Error cargando candidaturas del proceso %s", proceso_id)
            if strict:
                raise
            return []

    async def _get_partido(self, siglas: str) -> Optional[dict]:
        try:
            q = (
                self.sb.table("electa_partidos")
                .select("*")
                .eq("guild_id", str(self.config.GUILD_ID))
                .eq("siglas", siglas.upper())
                .eq("activo", True)
            )
            res = await asyncio.to_thread(q.execute)
            return res.data[0] if res.data else None
        except Exception as e:
            logger.error(f"_get_partido: {e}"); return None

    async def _get_partido_por_id(self, partido_id: str) -> dict | None:
        res = await asyncio.to_thread(
            lambda: self.sb.table("electa_partidos").select("*").eq("id", partido_id)
            .eq("guild_id", str(self.config.GUILD_ID)).eq("activo", True).limit(1).execute()
        )
        return (res.data or [None])[0]

    def _is_notificador(self, member: discord.Member) -> bool:
        return any(r.id == self.config.ROLE_NOTIFICADOR for r in member.roles)

    async def _canal_general(self) -> Optional[discord.TextChannel]:
        guild = self.bot.get_guild(self.config.GUILD_ID)
        return guild.get_channel(self.config.CANAL_GENERAL_ID) if guild else None

    # ── Comandos ────────────────────────────────────────────────

    def _cmd_votar(self) -> app_commands.Command:
        @app_commands.command(name="votar", description="Abre tu papeleta privada sin buscar mensajes ni copiar IDs.")
        async def inner(interaction: discord.Interaction):
            if not self.sb:
                await interaction.response.send_message("❌ El sistema electoral no está disponible.", ephemeral=True)
                return
            if not _is_eligible_citizen(interaction.user) or str(interaction.guild_id) != str(self.config.GUILD_ID):
                await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True)
                return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            miembro = await _miembro_con_dpi_actual(interaction)
            if miembro is None:
                await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
                return
            try:
                procesos = await self._get_procesos_abiertos(strict=True)
            except Exception:
                await interaction.followup.send("❌ No se pudo consultar el censo electoral.", ephemeral=True)
                return
            region, error_region = _region_del_elector(miembro)
            procesos = [p for p in procesos if (
                p.get("tipo") == "referendum" or
                (p.get("tipo") == "generales" and not error_region) or
                (p.get("tipo") == "regionales" and not error_region and p.get("region_id") == region)
            )]
            procesos.sort(key=lambda p: str(p.get("fecha_inicio") or ""), reverse=True)
            if not procesos:
                texto = "ℹ️ No tienes votaciones disponibles ahora mismo."
                if error_region:
                    texto += f"\n⚠️ {error_region} Usa `/censo-electoral` para revisar tu estado."
                await interaction.followup.send(texto, ephemeral=True)
                return
            embed = _base_embed("🗳️ Tu centro de votación", discord.Color.gold())
            embed.description = (
                f"**DPI:** ✅ verificado\n"
                f"**Tu región:** {REGIONES.get(region, 'Sin asignar correctamente')}\n"
                f"**Urnas disponibles:** {len(procesos)}\n\n"
                "Elige una votación en el menú. Recibirás una papeleta que **solo tú puedes ver**. "
                "El voto es único y no podrás cambiarlo una vez registrado."
            )
            if ELECTORAL_WEB_URL:
                embed.add_field(name="¿Prefieres la web?", value=f"[Abrir Electa]({ELECTORAL_WEB_URL})", inline=False)
            await interaction.followup.send(
                embed=embed, view=MisUrnasView(procesos, self.sb, interaction.user.id), ephemeral=True
            )
        return inner

    def _cmd_guia_electoral(self) -> app_commands.Command:
        @app_commands.command(name="guia-electoral", description="Consulta cómo votar, crear partidos y revisar tu DPI.")
        async def inner(interaction: discord.Interaction):
            if not interaction.guild or str(interaction.guild_id) != str(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Disponible solo en el servidor electoral.", ephemeral=True)
                return
            embed = _base_embed("📘 Guía electoral", discord.Color.blurple())
            embed.description = (
                f"**Requisito obligatorio:** rol de DPI verificado <@&{_rol_dpi(interaction.guild_id)}>\n"
                "Sin este rol **no puedes crear partidos, afiliarte, presentar candidaturas ni votar**."
            )
            embed.add_field(name="🪪 1. Comprueba tu censo", value="Usa `/censo-electoral`. Para generales/regionales necesitas **una sola región**.", inline=False)
            embed.add_field(name="🏛️ 2. Crea o descubre partidos", value="`/crear-partido` · `/lista-partidos` · `/info-partido` · `/afiliarse-partido`", inline=False)
            embed.add_field(name="📋 3. Consulta las candidaturas", value="Las listas se inscriben al abrir la elección. Consulta la tuya con `/mis-candidaturas`.", inline=False)
            embed.add_field(name="🗳️ 4. Vota", value="Usa **`/votar`** y elige la urna. Papeleta privada, región automática y un voto por proceso.", inline=False)
            embed.add_field(name="🔍 5. Consulta", value="`/procesos-abiertos` · `/mi-participacion` · `/resultados-electorales`", inline=False)
            if ELECTORAL_WEB_URL:
                embed.add_field(name="🌐 En la web", value=f"Vota y consulta resultados en [Electa]({ELECTORAL_WEB_URL}) con tu cuenta de Discord.", inline=False)
            embed.set_footer(text="El equipo del servidor gestiona la verificación de DPI; el bot solo comprueba el rol.")
            await interaction.response.send_message(embed=embed, ephemeral=True)
        return inner

    def _cmd_crear_partido(self) -> app_commands.Command:
        @app_commands.command(name="crear-partido", description="Funda un partido (obligatorio DPI verificado).")
        @app_commands.describe(
            nombre="Nombre completo del partido", siglas="Siglas (2-10 caracteres)",
            ideologia="Descripción ideológica breve", descripcion="Presentación del partido",
            color_hex="Color HEX, por ejemplo #32FF00", logo_url="URL del logo (opcional)",
        )
        async def inner(interaction: discord.Interaction, nombre: str, siglas: str, ideologia: str, descripcion: str = "", color_hex: str = "5865F2", logo_url: str = ""):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not self._is_ciudadano(interaction.user):
                await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True); return

            nombre = nombre.strip(); siglas = siglas.strip().upper(); ideologia = ideologia.strip(); descripcion = descripcion.strip(); color_hex = _normalizar_color(color_hex)
            if not (3 <= len(nombre) <= 60):
                await interaction.response.send_message("❌ El nombre debe tener entre 3 y 60 caracteres.", ephemeral=True); return
            if not re.fullmatch(r"[A-Z0-9-]{2,10}", siglas):
                await interaction.response.send_message(
                    "❌ Las siglas deben tener entre **2 y 10 caracteres** (solo letras, números o guiones).",
                    ephemeral=True,
                ); return
            if len(ideologia) > 100 or len(descripcion) > 700:
                await interaction.response.send_message("❌ Ideología o descripción demasiado largas.", ephemeral=True); return
            if logo_url and not _url_logo_segura(logo_url):
                await interaction.response.send_message(
                    "❌ Usa un enlace directo HTTPS de Supabase Storage, Discord CDN o Imgur.", ephemeral=True
                )
                return

            if not await _safe_defer(interaction, ephemeral=True):
                return
            async with self._party_create_lock:
                try:
                    existentes = await self._get_all_parties(strict=True)
                except Exception:
                    await interaction.followup.send(
                        "❌ No se puede verificar el registro de partidos. No se ha creado ninguno; inténtalo después.",
                        ephemeral=True,
                    )
                    return
                if any(str(p.get("siglas", "")).upper() == siglas for p in existentes):
                    await interaction.followup.send(f"❌ Ya existe un partido con las siglas **{siglas}**.", ephemeral=True); return
                liderados = [p for p in existentes if str(p.get("lider_id")) == str(interaction.user.id)]
                if liderados:
                    await interaction.followup.send(f"❌ Ya lideras el partido **{liderados[0].get('siglas','—')}**.", ephemeral=True); return
                membresias = [p for p in existentes if str(interaction.user.id) in _afiliados_ids(p)]
                if membresias:
                    await interaction.followup.send(f"❌ Ya perteneces a **{membresias[0].get('siglas','—')}**. Sal de ese partido antes de fundar otro.", ephemeral=True); return

                guild = interaction.guild
                role = None
                try:
                    if guild and guild.me and guild.me.guild_permissions.manage_roles:
                        role = await guild.create_role(
                            name=_nombre_rol_partido({"nombre": nombre}),
                            colour=discord.Color(int(color_hex, 16)),
                            reason=f"Partido fundado por {interaction.user} ({interaction.user.id})"
                        )
                except Exception:
                    logger.warning("No se pudo crear rol para %s", siglas, exc_info=True)

                # No confiar exclusivamente en roles cacheados del Interaction:
                # comprobar DPI vigente justo antes de insertar el partido.
                if await _miembro_con_dpi_actual(interaction) is None:
                    if role:
                        try:
                            await role.delete(reason="DPI no verificado: cancelación de alta")
                        except discord.HTTPException:
                            logger.warning("No se pudo revertir el rol creado para %s", siglas)
                    await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
                    return

                now = datetime.now(timezone.utc).isoformat()
                row = {
                    "guild_id": str(self.config.GUILD_ID), "siglas": siglas, "nombre": nombre,
                    "ideologia": ideologia or None, "descripcion": descripcion or None,
                    "lider_id": str(interaction.user.id),
                    "afiliaciones": [{"user_id": str(interaction.user.id), "desde": now, "rol": "fundador"}],
                    "color_hex": color_hex, "logo_url": logo_url or None, "discord_role_id": str(role.id) if role else None,
                    "creado_at": now, "activo": True,
                }
                try:
                    res = await asyncio.to_thread(lambda: self.sb.table("electa_partidos").insert(row).execute())
                    party = (res.data or [row])[0]
                except Exception as e:
                    if role:
                        try: await role.delete(reason="Rollback: no se pudo crear partido en DB")
                        except Exception: pass
                    logger.exception("Error creando partido")
                    if _es_error_duplicado(e):
                        await interaction.followup.send(f"❌ Ya existe un partido con las siglas **{siglas}**.", ephemeral=True)
                    else:
                        await interaction.followup.send("❌ No se pudo crear el partido. Inténtalo de nuevo más tarde.", ephemeral=True)
                    return

                if role and isinstance(interaction.user, discord.Member):
                    try: await interaction.user.add_roles(role, reason="Fundador del partido")
                    except Exception: logger.warning("No se pudo asignar rol del partido", exc_info=True)

            card = await self._build_party_card_file(party, guild)
            embed = _base_embed(f"🏛️ Nuevo partido · {nombre} [{siglas}]", self._party_discord_color(party))
            embed.description = f"Fundado por {interaction.user.mention}\n🗺️ **{ideologia or 'Sin ideología indicada'}**"
            if card:
                embed.set_image(url=f"attachment://{PARTY_CARD_FILENAME}")
            canal = await self._canal_general()
            if canal:
                try: await canal.send(embed=embed, file=card) if card else await canal.send(embed=embed)
                except Exception: logger.warning("No se pudo anunciar el partido", exc_info=True)
            await interaction.followup.send(
                f"✅ Has fundado **{nombre} ({siglas})**. "
                f"Consulta `/info-partido {siglas}` y comparte `/afiliarse-partido {siglas}` "
                "para que se una más gente.", ephemeral=True
            )
        return inner

    def _cmd_afiliarse_partido(self) -> app_commands.Command:
        @app_commands.command(name="afiliarse-partido", description="Afíliate a un partido; requiere DPI verificado.")
        @app_commands.describe(siglas="Siglas del partido")
        async def inner(interaction: discord.Interaction, siglas: str):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not self._is_ciudadano(interaction.user):
                await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            party = await self._get_partido(siglas)
            if not party:
                await interaction.followup.send("❌ Partido no encontrado o inactivo.", ephemeral=True); return
            memberships = await self._parties_for_user(interaction.user.id)
            if memberships:
                await interaction.followup.send(f"⚠️ Ya perteneces a **{memberships[0].get('siglas','—')}**.", ephemeral=True); return
            async with self._party_create_lock:
                async with self._party_locks[str(party['id'])]:
                    party = await self._get_partido_por_id(party["id"])
                    if not party or str(interaction.user.id) in _afiliados_ids(party) or await self._parties_for_user(interaction.user.id):
                        await interaction.followup.send("❌ Tu afiliación ha cambiado. No puedes pertenecer a dos partidos.", ephemeral=True); return
                    miembro = await _miembro_con_dpi_actual(interaction)
                    if miembro is None:
                        await interaction.followup.send(DPI_REQUERIDO, ephemeral=True)
                        return
                    afiliaciones = list(party.get("afiliaciones") or [])
                    afiliaciones.append({"user_id": str(interaction.user.id), "desde": datetime.now(timezone.utc).isoformat(), "rol": "afiliado"})
                    res = await asyncio.to_thread(
                        lambda: self.sb.table("electa_partidos").update({"afiliaciones": afiliaciones})
                        .eq("id", party["id"]).eq("guild_id", str(miembro.guild.id)).eq("activo", True)
                        .eq("afiliaciones", json.dumps(party.get("afiliaciones") or [], ensure_ascii=False)).execute()
                    )
                    if not res.data:
                        await interaction.followup.send("El registro cambió antes de confirmar el alta. Vuelve a intentarlo.", ephemeral=True)
                        return
                    aviso = await self._aplicar_rol_afiliado(miembro, res.data[0], True)
            await interaction.followup.send(f"✅ Ya formas parte de **{party['siglas']} · {party['nombre']}**.{aviso}", ephemeral=True)
        inner.autocomplete("siglas")(self._ac_siglas())
        return inner

    def _cmd_salir_partido(self) -> app_commands.Command:
        @app_commands.command(name="salir-partido", description="Abandona el partido al que estás afiliado.")
        @app_commands.describe(siglas="Siglas del partido")
        async def inner(interaction: discord.Interaction, siglas: str):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not isinstance(interaction.user, discord.Member) or interaction.user.guild.id != int(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Disponible solo en el servidor electoral.", ephemeral=True)
                return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            party = await self._get_partido(siglas)
            if not party or str(interaction.user.id) not in _afiliados_ids(party):
                await interaction.followup.send("❌ No perteneces a ese partido.", ephemeral=True); return
            if str(party.get("lider_id")) == str(interaction.user.id):
                await interaction.followup.send("❌ El líder debe transferir el liderazgo o disolver el partido antes de salir.", ephemeral=True); return
            async with self._party_create_lock:
                async with self._party_locks[str(party['id'])]:
                    party = await self._get_partido_por_id(party["id"])
                    if not party or str(party.get("lider_id")) == str(interaction.user.id):
                        await interaction.followup.send("❌ No puedes abandonar este partido en este momento.", ephemeral=True); return
                    afiliaciones = [
                        a for a in (party.get("afiliaciones") or [])
                        if isinstance(a, dict) and str(a.get("user_id")) != str(interaction.user.id)
                    ]
                    res = await asyncio.to_thread(
                        lambda: self.sb.table("electa_partidos").update({"afiliaciones": afiliaciones})
                        .eq("id", party["id"]).eq("guild_id", str(interaction.user.guild.id)).eq("activo", True)
                        .eq("lider_id", party["lider_id"])
                        .eq("afiliaciones", json.dumps(party.get("afiliaciones") or [], ensure_ascii=False)).execute()
                    )
                    if not res.data:
                        await interaction.followup.send("El registro cambió antes de confirmar la baja. Vuelve a intentarlo.", ephemeral=True)
                        return
                    aviso = await self._aplicar_rol_afiliado(interaction.user, res.data[0], False)
            await interaction.followup.send(f"✅ Has abandonado **{party['siglas']}**.{aviso}", ephemeral=True)
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner

    async def _sincronizar_rol_partido(self, guild: discord.Guild, partido: dict) -> str | None:
        try:
            role = await self._rol_vinculado(guild, partido)
            if role is None or role.managed:
                return "El partido no tiene un rol vinculado disponible en Discord."
            nombre = _nombre_rol_partido(partido)
            color = self._party_discord_color(partido)
            if role.name != nombre or role.colour != color:
                await role.edit(name=nombre, colour=color, reason="Actualización del partido")
        except discord.Forbidden:
            return "Discord impidió editar el rol. El bot necesita Gestionar roles y estar por encima del rol del partido."
        except discord.HTTPException:
            logger.exception("No se pudo sincronizar el rol del partido %s", partido["id"])
            return "Discord no respondió al actualizar el rol. Usa /editar-partido con solo las siglas para reintentar."
        return None

    @staticmethod
    async def _rol_vinculado(guild: discord.Guild, partido: dict,
                             roles: dict[int, discord.Role] | None = None) -> discord.Role | None:
        """Rol de Discord del partido. Con `roles` se evita pedir la lista a la API en cada partido."""
        rid = _parse_uid(str(partido.get("discord_role_id") or ""))
        if not rid or int(rid) == guild.id:
            return None
        if roles is None:
            roles = {r.id: r for r in await guild.fetch_roles()}
        return roles.get(int(rid))

    async def _aplicar_rol_afiliado(self, miembro: discord.Member, partido: dict, afiliado: bool) -> str:
        try:
            role = await self._rol_vinculado(miembro.guild, partido)
            if role is None or role.managed:
                return "\n⚠️ No hay un rol de partido vinculado disponible."
            if afiliado:
                await miembro.add_roles(role, reason="Alta de afiliación al partido")
            else:
                await miembro.remove_roles(role, reason="Baja de afiliación del partido")
        except discord.Forbidden:
            return "\n⚠️ Discord rechazó el cambio de rol. Revisa Gestionar roles y la jerarquía del bot."
        except discord.HTTPException:
            logger.exception("No se pudo actualizar el rol del afiliado %s al partido %s", miembro.id, partido["id"])
            return "\n⚠️ El cambio de rol queda pendiente de sincronización."
        return ""

    @tasks.loop(minutes=5)
    async def sincronizar_roles_partidos(self):
        guild = self.bot.get_guild(int(self.config.GUILD_ID))
        if guild is None or guild.unavailable:
            return
        try:
            partidos = await self._get_all_parties(strict=True)
        except Exception:
            logger.exception("No se pudo consultar el registro para sincronizar los roles de partidos")
            return
        if not partidos:
            return
        try:
            # Una sola petición de roles por ciclo (antes, una por partido).
            roles = {r.id: r for r in await guild.fetch_roles()}
        except discord.HTTPException:
            logger.exception("No se pudieron consultar los roles del servidor")
            return

        for registro in partidos:
            partido_id = str(registro["id"])
            try:
                async with self._party_locks[partido_id]:
                    partido = await self._get_partido_por_id(partido_id)
                    if partido is not None:
                        await self._reconciliar_rol_partido(guild, partido, roles)
            except Exception:
                logger.exception("No se pudo reconciliar el rol del partido %s", partido_id)

    @sincronizar_roles_partidos.before_loop
    async def _esperar_servidor_para_roles(self):
        await self.bot.wait_until_ready()

    async def _reconciliar_rol_partido(self, guild: discord.Guild, partido: dict,
                                       roles: dict[int, discord.Role] | None = None):
        role = await self._rol_vinculado(guild, partido, roles)
        rid = _parse_uid(str(partido.get("discord_role_id") or ""))
        if (rid and int(rid) == guild.id) or (role is not None and role.managed):
            logger.warning("El partido %s tiene vinculado un rol no gestionable", partido["id"])
            return
        if role is None:
            role = await guild.create_role(
                name=_nombre_rol_partido(partido), colour=self._party_discord_color(partido),
                reason="Restauración del rol vinculado al partido",
            )
            if roles is not None:
                roles[role.id] = role

            def vincular():
                query = (self.sb.table("electa_partidos").update({"discord_role_id": str(role.id)})
                         .eq("id", partido["id"]).eq("guild_id", str(guild.id)).eq("activo", True))
                anterior = partido.get("discord_role_id")
                query = query.is_("discord_role_id", "null") if anterior is None else query.eq("discord_role_id", anterior)
                return query.execute()

            try:
                efectivo = (await asyncio.to_thread(vincular)).data
            except Exception:
                actual = await self._get_partido_por_id(partido["id"])
                if actual and str(actual.get("discord_role_id")) == str(role.id):
                    efectivo = [actual]
                else:
                    await role.delete(reason="Se canceló la vinculación del rol de partido")
                    raise
            if not efectivo:
                await role.delete(reason="El partido cambió antes de vincular el rol")
                return
            partido = efectivo[0]
        nombre = _nombre_rol_partido(partido)
        color = self._party_discord_color(partido)
        if role.name != nombre or role.colour != color:
            await role.edit(name=nombre, colour=color, reason="Sincronización del registro de partidos")

        afiliados = {int(uid) for uid in _afiliados_ids(partido)}
        for member in role.members:
            if member.id not in afiliados and not member.bot:
                try:
                    await member.remove_roles(role, reason="Baja en el registro de afiliación")
                except discord.HTTPException:
                    logger.warning("No se pudo retirar el rol de partido %s al miembro %s", role.id, member.id)
        for uid in sorted(afiliados):
            try:
                member = guild.get_member(uid) or await guild.fetch_member(uid)
                if not member.bot and all(r.id != role.id for r in member.roles):
                    await member.add_roles(role, reason="Afiliación registrada en el partido")
            except discord.NotFound:
                continue
            except discord.HTTPException:
                logger.warning("No se pudo asignar el rol de partido %s al miembro %s", role.id, uid)

    @commands.Cog.listener()
    async def on_member_join(self, member: discord.Member):
        if not self.sb or member.bot or member.guild.id != int(self.config.GUILD_ID):
            return
        try:
            for registro in await self._parties_for_user(member.id):
                partido_id = str(registro["id"])
                async with self._party_locks[partido_id]:
                    partido = await self._get_partido_por_id(partido_id)
                    if partido is not None and str(member.id) in _afiliados_ids(partido):
                        aviso = await self._aplicar_rol_afiliado(member, partido, True)
                        if aviso:
                            logger.warning("Rol pendiente al volver el afiliado %s | partido=%s", member.id, partido_id)
        except Exception:
            logger.exception("No se pudieron restaurar los roles de partido del miembro %s", member.id)

    def _cmd_editar_partido(self) -> app_commands.Command:
        @app_commands.command(name="editar-partido", description="[Líder] Actualiza la ficha del partido y su rol de Discord.")
        @app_commands.describe(
            siglas="Siglas actuales", ideologia="Nueva ideología", descripcion="Nueva descripción",
            color_hex="Nuevo color hexadecimal", logo_url="Nuevo enlace directo del logo",
            nombre="Nuevo nombre del partido", nuevas_siglas="Nuevas siglas del partido",
        )
        async def inner(interaction: discord.Interaction, siglas: str, ideologia: str = "", descripcion: str = "",
                        color_hex: str = "", logo_url: str = "", nombre: str = "", nuevas_siglas: str = ""):
            guild = interaction.guild
            if guild is None or guild.id != int(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Disponible solo en el servidor electoral.", ephemeral=True)
                return
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True)
                return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            party = await self._get_partido(siglas.strip())
            if not party or str(party.get("lider_id")) != str(interaction.user.id):
                await interaction.followup.send("❌ Solo el líder de ese partido puede editarlo.", ephemeral=True)
                return

            cambios = {}
            if nombre.strip():
                if not 3 <= len(nombre.strip()) <= 60:
                    await interaction.followup.send("❌ El nombre debe tener entre 3 y 60 caracteres.", ephemeral=True)
                    return
                cambios["nombre"] = nombre.strip()
            if nuevas_siglas.strip():
                codigo = nuevas_siglas.strip().upper()
                if not re.fullmatch(r"[A-Z0-9-]{2,10}", codigo):
                    await interaction.followup.send(
                        "❌ Las siglas deben tener de 2 a 10 letras, números o guiones.", ephemeral=True
                    )
                    return
                if codigo != str(party.get("siglas", "")).upper():
                    cambios["siglas"] = codigo
            if ideologia.strip():
                cambios["ideologia"] = ideologia.strip()[:100]
            if descripcion.strip():
                cambios["descripcion"] = descripcion.strip()[:700]
            if color_hex.strip():
                color = _normalizar_color(color_hex, "")
                if not color:
                    await interaction.followup.send(
                        "❌ Introduce un color hexadecimal de seis dígitos, como #004C98.", ephemeral=True
                    )
                    return
                cambios["color_hex"] = color
            if logo_url.strip():
                if not _url_logo_segura(logo_url):
                    await interaction.followup.send(
                        "❌ Usa un enlace directo HTTPS de Supabase Storage, Discord CDN o Imgur.", ephemeral=True
                    )
                    return
                data = await self._download_bytes(logo_url)
                if not data or (PIL_AVAILABLE and await asyncio.to_thread(_imagen_tarjeta, data) is None):
                    await interaction.followup.send("❌ No se pudo leer la imagen del enlace.", ephemeral=True)
                    return
                cambios["logo_url"] = logo_url.strip()

            aviso_siglas = ""
            async with self._party_locks[str(party["id"])]:
                try:
                    def guardar():
                        tabla = self.sb.table("electa_partidos")
                        query = tabla.update(cambios) if cambios else tabla.select("*")
                        return query.eq("id", party["id"]).eq("guild_id", str(guild.id)).eq(
                            "lider_id", str(interaction.user.id)
                        ).eq("activo", True).execute()

                    datos = (await asyncio.to_thread(guardar)).data
                except Exception as exc:
                    if _es_error_duplicado(exc):
                        await interaction.followup.send("❌ Esas siglas ya están registradas.", ephemeral=True)
                    else:
                        logger.exception("No se pudo editar el partido %s", party["id"])
                        await interaction.followup.send("❌ No se pudieron guardar los cambios del partido.", ephemeral=True)
                    return
                if not datos:
                    await interaction.followup.send("⚠️ El partido o su liderazgo han cambiado. Vuelve a intentarlo.", ephemeral=True)
                    return
                actualizado = datos[0]

                # El reparto y los resultados agrupan por siglas: mantener las candidaturas vivas al día.
                if "siglas" in cambios:
                    try:
                        def renombrar_candidaturas():
                            vivos = (self.sb.table("electa_procesos_electorales").select("id")
                                     .eq("guild_id", str(guild.id)).in_("estado", ["abierto", "contando"]).execute())
                            ids = [p["id"] for p in (vivos.data or [])]
                            if ids:
                                (self.sb.table("electa_candidaturas").update({"siglas": cambios["siglas"]})
                                 .eq("partido_id", party["id"]).in_("proceso_id", ids).execute())
                        await asyncio.to_thread(renombrar_candidaturas)
                    except Exception:
                        logger.exception("No se pudieron actualizar las siglas en las candidaturas de %s", party["id"])
                        aviso_siglas = "\n⚠️ Las candidaturas en curso conservan las siglas antiguas; avisa al equipo electoral."
                aviso = await self._sincronizar_rol_partido(guild, actualizado)

            if aviso:
                prefijo = "✅ Ficha actualizada." if cambios else "⚠️ No se pudo sincronizar el rol."
                mensaje = f"{prefijo}\n{aviso}"
            else:
                mensaje = ("✅ Ficha actualizada y rol sincronizado." if cambios else "✅ Rol sincronizado.")
            await interaction.followup.send(mensaje + aviso_siglas, ephemeral=True)
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner


    def _cmd_transferir_liderazgo(self) -> app_commands.Command:
        @app_commands.command(name="transferir-liderazgo", description="[Líder] Transfiere el liderazgo del partido a un afiliado.")
        @app_commands.describe(siglas="Siglas de tu partido", nuevo_lider="Afiliado que pasará a liderar el partido")
        async def inner(interaction: discord.Interaction, siglas: str, nuevo_lider: discord.Member):
            if interaction.guild is None or str(interaction.guild.id) != str(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Disponible solo en el servidor electoral.", ephemeral=True); return
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if nuevo_lider.bot or nuevo_lider.id == interaction.user.id:
                await interaction.response.send_message("❌ Elige a otro afiliado humano del partido.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            party = await self._get_partido(siglas)
            if not party or str(party.get("lider_id")) != str(interaction.user.id):
                await interaction.followup.send("❌ Solo el líder actual puede transferir el liderazgo.", ephemeral=True); return
            try:
                miembro_actual = await interaction.guild.fetch_member(nuevo_lider.id)
            except (discord.NotFound, discord.Forbidden, discord.HTTPException):
                miembro_actual = None
            if not miembro_actual or not _is_eligible_citizen(miembro_actual):
                await interaction.followup.send("❌ Solo puedes transferir el liderazgo a un afiliado con DPI verificado.", ephemeral=True); return

            async with self._party_locks[str(party["id"])]:
                party = await self._get_partido_por_id(party["id"])
                if not party or str(party.get("lider_id")) != str(interaction.user.id):
                    await interaction.followup.send("❌ El partido o su liderazgo han cambiado.", ephemeral=True); return
                if str(nuevo_lider.id) not in _afiliados_ids(party):
                    await interaction.followup.send("❌ El nuevo líder debe estar afiliado al partido.", ephemeral=True); return
                try:
                    res = await asyncio.to_thread(
                        lambda: self.sb.table("electa_partidos")
                        .update({"lider_id": str(nuevo_lider.id), "lider_username": nuevo_lider.display_name[:100]})
                        .eq("id", party["id"]).eq("guild_id", str(interaction.guild.id))
                        .eq("lider_id", str(interaction.user.id)).eq("activo", True).execute()
                    )
                except Exception:
                    logger.exception("No se pudo transferir el liderazgo de %s", party["id"])
                    await interaction.followup.send("❌ No se pudo transferir el liderazgo. Inténtalo de nuevo.", ephemeral=True); return
                if not res.data:
                    await interaction.followup.send("❌ El partido o su liderazgo han cambiado.", ephemeral=True); return
            await interaction.followup.send(f"✅ Liderazgo de **{party['siglas']}** transferido a {nuevo_lider.mention}.", ephemeral=True)
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner

    def _cmd_disolver_partido(self) -> app_commands.Command:
        @app_commands.command(name="disolver-partido", description="[Líder] Desactiva definitivamente tu partido.")
        async def inner(interaction: discord.Interaction, siglas: str, confirmar: bool):
            if interaction.guild is None or interaction.guild.id != int(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Disponible solo en el servidor electoral.", ephemeral=True)
                return
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            party = await self._get_partido(siglas)
            if not party or str(party.get("lider_id")) != str(interaction.user.id):
                await interaction.followup.send("❌ Solo el líder puede disolver el partido.", ephemeral=True); return
            if not confirmar:
                await interaction.followup.send("ℹ️ Operación cancelada. Usa `confirmar: True` para disolverlo.", ephemeral=True); return
            # No permitir disolver con candidatura en un proceso abierto.
            try:
                abiertos = {p["id"] for p in await self._get_procesos_abiertos(tipos=["generales", "regionales"], strict=True)}
                res = await asyncio.to_thread(lambda: self.sb.table("electa_candidaturas").select("proceso_id").eq("partido_id", party["id"]).execute())
                if any(r.get("proceso_id") in abiertos for r in (res.data or [])):
                    await interaction.followup.send("❌ No puedes disolver el partido mientras tenga candidaturas en procesos abiertos.", ephemeral=True); return
            except Exception:
                logger.exception("No se pudo comprobar si hay candidaturas abiertas")
                await interaction.followup.send("❌ No se puede disolver el partido mientras falle la comprobación de candidaturas.", ephemeral=True); return
            async with self._party_locks[str(party["id"])]:
                res = await asyncio.to_thread(
                    lambda: self.sb.table("electa_partidos").update({"activo": False})
                    .eq("id", party["id"]).eq("guild_id", str(self.config.GUILD_ID))
                    .eq("lider_id", str(interaction.user.id)).eq("activo", True).execute()
                )
                if not res.data:
                    await interaction.followup.send("El partido o su liderazgo han cambiado.", ephemeral=True)
                    return
                aviso = ""
                try:
                    role = await self._rol_vinculado(interaction.guild, res.data[0])
                    if role and not role.managed:
                        await role.delete(reason=f"Disolución de {party['siglas']}")
                except discord.HTTPException:
                    logger.exception("No se pudo retirar el rol del partido disuelto %s", party["id"])
                    aviso = "\n⚠️ Discord rechazó la retirada de su rol."
            await interaction.followup.send(f"✅ **{party['siglas']}** ha sido disuelto.{aviso}", ephemeral=True)
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner

    def _cmd_crear_referendum(self) -> app_commands.Command:
        @app_commands.command(name="crear-referendum", description="[Notificador] Crea una consulta referendaria.")
        @app_commands.describe(titulo="Pregunta del referéndum", descripcion="Descripción ampliada (opcional)")
        async def inner(interaction: discord.Interaction, titulo: str, descripcion: str = ""):
            titulo = _normalizar_titulo(titulo)
            if len(titulo) < 5:
                await interaction.response.send_message("❌ El título debe tener al menos 5 caracteres.", ephemeral=True); return
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ Solo Notificadores.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            try:
                res = await asyncio.to_thread(lambda: self.sb.table("electa_procesos_electorales").insert({
                    "guild_id":     str(self.config.GUILD_ID),
                    "tipo":         "referendum",
                    "titulo":       titulo.strip(),
                    "descripcion":  descripcion.strip() or None,
                    "estado":       "abierto",
                    "fecha_inicio": datetime.now(timezone.utc).isoformat(),
                    "creado_por":   str(interaction.user.id),
                    "opciones":     {"SI": 0, "NO": 0, "ABSTENCION": 0},
                    "votos":        {},
                    "candidaturas": [],
                    "resultado":    None,
                    "activo":       True,
                }).execute())
                proceso = res.data[0]
            except Exception:
                logger.exception("No se pudo crear el referéndum")
                await interaction.followup.send("❌ No se pudo crear el referéndum. Inténtalo de nuevo.", ephemeral=True); return

            embed = _base_embed(f"🗳️ REFERÉNDUM: {titulo}", discord.Color.blue())
            if descripcion:
                embed.description = descripcion
            embed.set_footer(text="Voto único por persona · Es obligatorio tener DPI verificado")
            view  = VotoReferendumView(proceso["id"], self.sb)
            canal = await self._canal_general()
            if canal:
                try:
                    await canal.send(content="📢 **Nueva consulta abierta:**", embed=embed, view=view, allowed_mentions=discord.AllowedMentions.none())
                except Exception as e:
                    logger.warning(f"crear-referendum canal: {e}")
            await interaction.followup.send(f"✅ Referéndum creado. ID: `{proceso['id']}`", ephemeral=True)
        return inner

    def _cmd_cerrar_proceso(self) -> app_commands.Command:
        @app_commands.command(
            name="cerrar-proceso",
            description="[Notificador] Cierra un proceso electoral (muestra lista para elegir).",
        )
        async def inner(interaction: discord.Interaction):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ Solo Notificadores.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return

            procesos = await self._get_procesos_abiertos()
            if not procesos:
                await interaction.followup.send("ℹ️ No hay procesos abiertos que cerrar.", ephemeral=True); return

            embed = _base_embed("🔒 Cerrar proceso electoral", discord.Color.red())
            embed.description = "Selecciona el proceso que quieres cerrar y contabilizar:"
            await interaction.followup.send(
                embed=embed, view=SeleccionProcesoParaCerrarView(procesos, self), ephemeral=True
            )
        return inner

    async def _cerrar_referendum(self, proceso: dict) -> discord.Embed:
        conteo = await asyncio.to_thread(_contar_votos_referendum, self.sb, proceso["id"])
        si     = conteo.get("SI", 0)
        no     = conteo.get("NO", 0)
        abs_   = conteo.get("ABSTENCION", 0)
        total  = si + no + abs_
        ganador = "APROBADO ✅" if si > no else ("RECHAZADO ❌" if no > si else "EMPATE ⚖️")
        try:
            await asyncio.to_thread(_finalizar_resultado_db, self.sb, proceso["id"],
                                    {"si": si, "no": no, "abstencion": abs_, "total": total, "resultado": ganador})
        except Exception:
            logger.exception("Fallo persistiendo resultado de referéndum")
            raise
        color = (
            discord.Color.green()  if "APROBADO"  in ganador else
            discord.Color.red()    if "RECHAZADO" in ganador else
            discord.Color.orange()
        )
        embed = _base_embed(f"📊 RESULTADO REFERÉNDUM: {proceso['titulo']}", color)
        embed.add_field(name="✅ SÍ",         value=f"{si} votos",   inline=True)
        embed.add_field(name="❌ NO",         value=f"{no} votos",   inline=True)
        embed.add_field(name="⬜ ABSTENCIÓN", value=f"{abs_} votos", inline=True)
        embed.add_field(name="Total",         value=str(total),      inline=True)
        embed.add_field(name="🏆 Veredicto",  value=f"**{ganador}**", inline=False)
        return embed

    async def _cerrar_elecciones(self, proceso: dict, guild: discord.Guild | None) -> discord.Embed:
        candidaturas = await self._get_candidaturas(proceso["id"], strict=True)
        tipo = proceso["tipo"]
        conteo_votos = await asyncio.to_thread(_contar_votos_partido, self.sb, proceso["id"])
        for c in candidaturas:
            c["votos_totales"] = conteo_votos.get(c["id"], 0)

        escanos_por_candidatura: dict[str, int] = {}
        escanos_por_siglas: dict[str, int] = {}
        detalles: list[str] = []

        if tipo == "generales":
            por_region: dict[str, list[dict]] = {}
            for c in candidaturas:
                rk = c.get("region_id")
                if rk not in REGIONES:
                    logger.error("Candidatura antigua sin región %s, excluida para impedir multiplicación de votos", c.get("id"))
                    continue
                por_region.setdefault(rk, []).append(c)

            for rk, cands in por_region.items():
                votos_r = {c["id"]: c.get("votos_totales", 0) for c in cands}
                esc_r = ESCANOS_POR_REGION.get(rk, 8)
                reparto = _dhondt(votos_r, esc_r)
                detalle_region = []
                for c in cands:
                    esc = reparto.get(c["id"], 0)
                    escanos_por_candidatura[c["id"]] = escanos_por_candidatura.get(c["id"], 0) + esc
                    escanos_por_siglas[c["siglas"]] = escanos_por_siglas.get(c["siglas"], 0) + esc
                    detalle_region.append(f"{c['siglas']} {esc}")
                detalles.append(f"**{REGIONES.get(rk, rk)}** ({esc_r} esc.): " + ", ".join(detalle_region))

            resultado = {"escanos": escanos_por_siglas, "escanos_por_candidatura": escanos_por_candidatura, "regiones": detalles}
            try:
                await asyncio.to_thread(_finalizar_resultado_db, self.sb, proceso["id"], resultado)
            except Exception:
                logger.exception("Error cerrando elecciones generales")
                raise

            if guild:
                await self._asignar_parlamentarios(guild, candidaturas, escanos_por_candidatura)
            embed = _base_embed(f"🗳️ RESULTADO — {proceso['titulo']}", discord.Color.gold())
            resumen = "\n".join(f"• **{s}**: {e} escaño(s)" for s, e in sorted(escanos_por_siglas.items(), key=lambda x: (-x[1], x[0]))) or "Sin datos"
            embed.add_field(name="🏛️ Escaños totales", value=_truncate(resumen), inline=False)
            embed.add_field(name="📍 Por región", value=_truncate("\n".join(detalles)), inline=False)
        else:
            rk = proceso.get("region_id") or "—"
            votos_r = {c["id"]: c.get("votos_totales", 0) for c in candidaturas}
            esc_r = ESCANOS_POR_REGION.get(rk, 8)
            reparto = _dhondt(votos_r, esc_r)
            for c in candidaturas:
                esc = reparto.get(c["id"], 0)
                escanos_por_candidatura[c["id"]] = esc
                escanos_por_siglas[c["siglas"]] = escanos_por_siglas.get(c["siglas"], 0) + esc
            try:
                await asyncio.to_thread(_finalizar_resultado_db, self.sb, proceso["id"],
                                        {"escanos": escanos_por_siglas, "escanos_por_candidatura": escanos_por_candidatura})
            except Exception:
                logger.exception("Error cerrando elecciones regionales")
                raise
            # No revocar la cámara nacional durante una elección autonómica.
            embed = _base_embed(f"🗳️ RESULTADO — {proceso['titulo']}", discord.Color.green())
            resumen = "\n".join(
                f"• **{c['siglas']}**: {reparto.get(c['id'],0)} esc. ({c.get('votos_totales',0)} votos)"
                for c in sorted(candidaturas, key=lambda x: (-reparto.get(x["id"], 0), x["siglas"]))
            ) or "Sin datos"
            embed.add_field(name=f"📍 {REGIONES.get(rk,rk)}", value=_truncate(resumen), inline=False)
        return embed

    async def _asignar_parlamentarios(self, guild: discord.Guild, candidaturas: list[dict], escanos_por_candidatura: dict[str, int]) -> None:
        """Sincronización diferencial de la cámara nacional; nunca vacía en ausencia de votos."""
        role = guild.get_role(self.config.ROLE_PARLAMENTARIO)
        if not role:
            logger.warning("No existe el rol parlamentario")
            return
        seats_by_party: dict[str, int] = defaultdict(int)
        candidates_by_party: dict[str, list[dict]] = defaultdict(list)
        seen_by_party: dict[str, set[str]] = defaultdict(set)
        for c in sorted(candidaturas, key=lambda c: (str(c.get("siglas", "")), str(c.get("region_id") or ""))):
            siglas = str(c.get("siglas") or "—").upper()
            seats_by_party[siglas] += int(escanos_por_candidatura.get(c.get("id"), 0) or 0)
            for candidato in sorted(c.get("candidatos") or [], key=lambda x: x.get("posicion", 999)):
                uid = str(candidato.get("user_id") or "")
                if uid.isdigit() and uid not in seen_by_party[siglas]:
                    seen_by_party[siglas].add(uid)
                    candidates_by_party[siglas].append(candidato)
        if not any(seats_by_party.values()):
            logger.info("Cámara sin electos: no se revocan roles actuales de forma automática")
            return
        elegidos: set[int] = set()
        for siglas, n in seats_by_party.items():
            candidatos = candidates_by_party[siglas]
            if len(candidatos) < n:
                logger.warning("Partido %s: %d escaños, %d candidatos únicos; %d vacantes",
                               siglas, n, len(candidatos), n - len(candidatos))
            for c in candidatos[:n]:
                elegidos.add(int(c["user_id"]))
        if not elegidos:
            return
        errores_asignacion = 0
        for uid in elegidos:
            try:
                member = guild.get_member(uid) or await guild.fetch_member(uid)
                if role not in member.roles:
                    await member.add_roles(role, reason="Reparto oficial de elecciones generales")
            except (discord.Forbidden, discord.HTTPException):
                errores_asignacion += 1
                logger.exception("No se pudo asignar escaño a %d", uid)
        if errores_asignacion:
            logger.error("No se retiran roles antiguos porque fallaron %d nuevas asignaciones; revisa y reintenta", errores_asignacion)
            return
        # La retirada solo afecta a quien no figura entre los nuevos electos.
        for member in list(role.members):
            if member.id not in elegidos:
                try:
                    await member.remove_roles(role, reason="Renovación parlamentaria tras elecciones generales")
                except (discord.Forbidden, discord.HTTPException):
                    logger.warning("No se pudo retirar escaño a %d", member.id)


    async def _preparar_candidaturas(self, guild: discord.Guild, partidos: list[dict]) -> list[dict]:
        grupos = []
        for partido in partidos:
            lider = _parse_uid(str(partido.get("lider_id") or ""))
            if lider:
                grupos.append((partido, lider, _afiliados_por_antiguedad(partido, lider)))

        limite = asyncio.Semaphore(5)

        async def verificar(uid: str) -> bool:
            async with limite:
                try:
                    miembro = await guild.fetch_member(int(uid))
                except discord.NotFound:
                    return False
                return _is_eligible_citizen(miembro)

        ids = dict.fromkeys(uid for _, lider, afiliados in grupos for uid in (lider, *afiliados))
        estados = await asyncio.gather(*(verificar(uid) for uid in ids))
        verificados = {uid for uid, valido in zip(ids, estados) if valido}

        listas = []
        for partido, lider, afiliados in grupos:
            if lider not in verificados:
                continue
            integrantes = [lider, *(uid for uid in afiliados if uid in verificados)][:MAX_CANDIDATOS_LISTA]
            cargos = ("Presidente", "Vicepresidente")
            candidatos = [
                {"user_id": uid, "rol": cargos[pos] if pos < len(cargos) else "Candidato", "posicion": pos + 1}
                for pos, uid in enumerate(integrantes)
            ]
            listas.append({
                "partido_id": partido["id"],
                "siglas": partido["siglas"],
                "afiliaciones": partido.get("afiliaciones") or [],
                "candidato_user_id": lider,
                "vicepresidente_user_id": integrantes[1] if len(integrantes) > 1 else None,
                "candidatos": candidatos,
            })
        return listas

    async def _crear_eleccion(self, interaction: discord.Interaction, titulo: str, region: str | None = None):
        if not self._puede_organizar(interaction):
            await interaction.response.send_message("❌ Solo Notificadores.", ephemeral=True)
            return
        if not self.sb:
            await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True)
            return
        titulo = _normalizar_titulo(titulo)
        if len(titulo) < 5:
            await interaction.response.send_message("❌ El título debe tener al menos 5 caracteres.", ephemeral=True)
            return
        if region is not None and region not in REGIONES:
            await interaction.response.send_message("❌ Selecciona una región válida.", ephemeral=True)
            return
        if not await _safe_defer(interaction, ephemeral=True):
            return

        proceso_id = str(uuid5(NAMESPACE_OID, f"electa:{interaction.guild_id}:{interaction.id}"))
        tipo = "generales" if region is None else "regionales"
        try:
            partidos = await self._get_all_parties(strict=True)
            listas = await self._preparar_candidaturas(interaction.guild, partidos)
            if not listas:
                await interaction.followup.send(
                    "⚠️ Para abrir la elección hace falta al menos un partido activo cuyo líder tenga DPI verificado.",
                    ephemeral=True,
                )
                return
            if len(listas) > MAX_SELECT_CANDIDATURAS:
                await interaction.followup.send(
                    f"⚠️ La papeleta admite hasta {MAX_SELECT_CANDIDATURAS} candidaturas por circunscripción.",
                    ephemeral=True,
                )
                return
            proceso = {
                "id": proceso_id, "guild_id": str(interaction.guild_id), "tipo": tipo,
                "titulo": titulo, "region_id": region, "creado_por": str(interaction.user.id),
            }
            resultado = await asyncio.to_thread(
                ejecutar_rpc, self.sb, "electa_procesos_electorales", "electa_abrir_eleccion",
                {"p_proceso": proceso, "p_listas": listas},
            )
            if not isinstance(resultado.data, dict) or resultado.data.get("id") != proceso_id:
                raise RuntimeError("Supabase no confirmó la apertura de la elección")
            inscritos = resultado.data["partidos"]
            total_listas = resultado.data["listas"]
        except Exception:
            logger.exception("No se pudo confirmar la apertura de la elección %s", proceso_id)
            await interaction.followup.send(
                f"❌ No se pudo confirmar la apertura. Comprueba `/procesos-abiertos` antes de repetirla. ID: `{proceso_id}`.",
                ephemeral=True,
            )
            return

        ambito = "Generales" if region is None else REGIONES[region]
        embed = _base_embed(f"🗳️ {titulo}", discord.Color.gold())
        embed.description = (
            f"**{ambito} · {inscritos} partidos · {total_listas} listas**\n"
            "Pulsa el botón para abrir tu papeleta privada. También puedes usar `/votar` o votar en la web."
        )
        escanos = ESCANOS_TOTALES if region is None else ESCANOS_POR_REGION[region]
        embed.add_field(name="Escaños", value=str(escanos))
        if region is None:
            embed.add_field(name="Circunscripciones", value=str(len(REGIONES)))

        publicado = False
        if resultado.data["nueva"]:
            try:
                canal = await self._canal_general()
                if canal:
                    await canal.send(embed=embed, view=UrnaPorCircunscripcionView(proceso_id, self.sb))
                    publicado = True
            except discord.HTTPException:
                logger.exception("Elección %s abierta, pero no se pudo publicar el anuncio", proceso_id)

        mensaje = f"✅ Elección abierta con **{inscritos} partidos** y **{total_listas} listas**. ID: `{proceso_id}`."
        inscritos_ids = {lista["partido_id"] for lista in listas}
        omitidos = [partido["siglas"] for partido in partidos if partido["id"] not in inscritos_ids]
        if omitidos:
            mensaje += "\nLíder fuera del servidor, sin DPI o con ID inválido: " + _truncate(", ".join(omitidos), 600) + "."
        sin_vice = [lista["siglas"] for lista in listas if lista["vicepresidente_user_id"] is None]
        if sin_vice:
            mensaje += "\nSin vicepresidente disponible: " + _truncate(", ".join(sin_vice), 600) + "."
        if resultado.data["nueva"] and not publicado:
            mensaje += "\nLa urna está disponible en `/votar`. Puedes publicar el anuncio con `/abrir-votacion`."
        await interaction.followup.send(mensaje, ephemeral=True, allowed_mentions=discord.AllowedMentions.none())

    def _cmd_crear_generales(self) -> app_commands.Command:
        @app_commands.command(name="crear-elecciones-generales", description="[Notificador] Abre generales e inscribe a los partidos.")
        @app_commands.describe(titulo="Nombre de las elecciones")
        async def inner(interaction: discord.Interaction, titulo: str):
            await self._crear_eleccion(interaction, titulo)
        return inner

    def _cmd_crear_regionales(self) -> app_commands.Command:
        @app_commands.command(name="crear-elecciones-regionales", description="[Notificador] Abre regionales e inscribe a los partidos.")
        @app_commands.describe(titulo="Nombre de las elecciones", region="Región")
        @app_commands.choices(region=[app_commands.Choice(name=nombre, value=clave) for clave, nombre in REGIONES.items()])
        async def inner(interaction: discord.Interaction, titulo: str, region: app_commands.Choice[str]):
            await self._crear_eleccion(interaction, titulo, region.value)
        return inner


    def _cmd_presentar_candidatura(self) -> app_commands.Command:
        @app_commands.command(
            name="presentar-candidatura",
            description="Presenta una lista de tu partido en elecciones con inscripción manual.",
        )
        @app_commands.describe(siglas="Siglas de tu partido")
        async def inner(interaction: discord.Interaction, siglas: str):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not _is_eligible_citizen(interaction.user):
                await interaction.response.send_message(DPI_REQUERIDO, ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            if await _miembro_con_dpi_actual(interaction) is None:
                await interaction.followup.send(DPI_REQUERIDO, ephemeral=True); return

            partido = await self._get_partido(siglas)
            if not partido:
                await interaction.followup.send(
                    f"❌ Partido **{siglas.upper()}** no encontrado o inactivo.", ephemeral=True
                ); return

            afiliados_ids = _afiliados_ids(partido)
            if str(interaction.user.id) not in afiliados_ids:
                await interaction.followup.send(
                    "❌ Solo los afiliados o el líder del partido pueden presentar candidatura.", ephemeral=True
                ); return

            todos = await self._get_procesos_abiertos(tipos=["generales", "regionales"])
            procesos = [p for p in todos if not (p.get("opciones") or {}).get("candidaturas_automaticas")]
            if not procesos:
                if todos:
                    # Las elecciones creadas con /crear-elecciones-* inscriben las listas solas.
                    texto = (
                        "ℹ️ Las elecciones abiertas inscribieron automáticamente a todos los partidos "
                        "cuyo líder tiene DPI verificado. La lista se forma con el líder, el siguiente "
                        "afiliado más antiguo como vicepresidente y el resto por antigüedad.\n"
                        f"Consulta la de **{partido['siglas']}** con `/mis-candidaturas`."
                    )
                else:
                    texto = "ℹ️ No hay elecciones abiertas ahora mismo."
                await interaction.followup.send(texto, ephemeral=True)
                return

            embed = _base_embed("🗳️ Presentar Candidatura", discord.Color.blurple())
            embed.description = (
                f"**Partido:** {partido['siglas'].upper()}\n"
                f"**Afiliados:** {len(afiliados_ids)}\n\n"
                "Selecciona el proceso electoral en el que quieres presentarte:"
            )
            await interaction.followup.send(
                embed=embed, view=SeleccionProcesoView(procesos, partido, self.sb, self.config), ephemeral=True
            )
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner

    def _cmd_abrir_votacion(self) -> app_commands.Command:
        @app_commands.command(
            name="abrir-votacion",
            description="[Notificador] Publica los botones de votación (muestra lista para elegir).",
        )
        async def inner(interaction: discord.Interaction):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ Solo Notificadores.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return

            procesos = await self._get_procesos_abiertos()
            if not procesos:
                await interaction.followup.send("ℹ️ No hay procesos abiertos.", ephemeral=True); return

            embed = _base_embed("🗳️ Abrir votación", discord.Color.gold())
            embed.description = "Selecciona el proceso cuya votación quieres publicar:"
            await interaction.followup.send(
                embed=embed, view=SeleccionProcesoParaAbrirVotacionView(procesos, self), ephemeral=True
            )
        return inner

    def _cmd_mis_candidaturas(self) -> app_commands.Command:
        @app_commands.command(name="mis-candidaturas", description="Ver candidaturas de tu partido.")
        @app_commands.describe(siglas="Siglas de tu partido")
        async def inner(interaction: discord.Interaction, siglas: str):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            partido = await self._get_partido(siglas)
            if not partido:
                await interaction.followup.send("❌ Partido no encontrado.", ephemeral=True); return

            if str(interaction.user.id) not in _afiliados_ids(partido):
                await interaction.followup.send("❌ No eres afiliado ni líder de este partido.", ephemeral=True); return

            try:
                res = await asyncio.to_thread(
                    lambda: self.sb.table("electa_candidaturas").select("*").eq("partido_id", partido["id"]).execute()
                )
                cands = res.data or []
            except Exception:
                logger.exception("No se pudieron consultar las candidaturas de %s", partido["id"])
                await interaction.followup.send("❌ No se pudieron consultar las candidaturas.", ephemeral=True); return

            if not cands:
                await interaction.followup.send("ℹ️ Sin candidaturas registradas.", ephemeral=True); return

            proceso_ids = list({c["proceso_id"] for c in cands})
            try:
                pres = await asyncio.to_thread(
                    lambda: self.sb.table("electa_procesos_electorales")
                    .select("id, titulo, estado")
                    .in_("id", proceso_ids)
                    .execute()
                )
                procesos_map: dict[str, dict] = {p["id"]: p for p in (pres.data or [])}
            except Exception:
                procesos_map = {}

            embed = _base_embed(f"📋 Candidaturas — {partido['siglas'].upper()}", discord.Color.blue())
            for c in cands[:15]:
                proceso = procesos_map.get(c["proceso_id"], {})
                proceso_titulo = proceso.get("titulo") or f"Proceso {c['proceso_id'][:8]}…"
                cands_list     = sorted(c.get("candidatos") or [], key=lambda x: x.get("posicion", 99))
                cands_str      = "\n".join(
                    f"• **{cd.get('rol', '?')}**: <@{cd['user_id']}>" for cd in cands_list[:3]
                ) or "—"
                if len(cands_list) > 3:
                    cands_str += f"\nY {len(cands_list) - 3} integrantes más en la lista."
                region_id    = c.get("region_id")
                region_label = REGIONES.get(region_id, "—") if region_id else "🌍 Todas"
                # Igual que la web: sin recuentos parciales mientras la urna no haya finalizado.
                votos_txt = f"Votos: **{c.get('votos_totales', 0)}**" if proceso.get("estado") == "finalizado" else "Votos: se publican al cerrar la urna"
                embed.add_field(
                    name=_truncate(proceso_titulo, 110),
                    value=(
                        f"Región: {region_label}\n"
                        f"{cands_str}\n"
                        f"{votos_txt}"
                    ),
                    inline=False,
                )
            if len(cands) > 15:
                embed.set_footer(text=f"Se muestran 15 de {len(cands)} candidaturas. Solicita el resto al equipo electoral.")
            await interaction.followup.send(ephemeral=True, embed=embed)
        inner.autocomplete("siglas")(self._ac_siglas(solo_mios=True))
        return inner

    def _cmd_procesos_abiertos(self) -> app_commands.Command:
        @app_commands.command(name="procesos-abiertos", description="Lista los procesos electorales activos.")
        async def inner(interaction: discord.Interaction):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=False):
                return
            procesos = await self._get_procesos_abiertos()
            if not procesos:
                await interaction.followup.send("ℹ️ Sin procesos abiertos.", ephemeral=False); return
            embed = _base_embed("🗳️ Procesos Electorales Abiertos", discord.Color.blue())
            for p in procesos[:24]:
                tipo_label = {
                    "referendum": "Referéndum 📮",
                    "generales":  "Generales 🏛️",
                    "regionales": "Regionales 📍",
                }.get(p["tipo"], p["tipo"])
                region_id  = p.get("region_id", "")
                region_str = f" — {REGIONES.get(region_id, '')}" if region_id else ""
                embed.add_field(
                    name=f"{p['titulo']}{region_str}",
                    value=(
                        f"Tipo: {tipo_label}\n"
                        f"Inicio: {str(p.get('fecha_inicio', ''))[:10]}"
                    ),
                    inline=False,
                )
            if len(procesos) > 24:
                embed.set_footer(text=f"Se muestran 24 de {len(procesos)} procesos abiertos.")
            if ELECTORAL_WEB_URL:
                embed.description = f"Vota con `/votar` o en [Electa]({ELECTORAL_WEB_URL})."
            await interaction.followup.send(embed=embed, ephemeral=False)
        return inner

    async def _ficha_partido(self, partido: dict, guild: discord.Guild | None):
        afiliados = _afiliados_ids(partido)
        embed = _base_embed(f"🏛️ {partido['nombre']} [{partido['siglas'].upper()}]", self._party_discord_color(partido))
        embed.add_field(name="👑 Líder", value=f"<@{partido.get('lider_id','0')}>", inline=True)
        embed.add_field(name="👥 Afiliados", value=str(len(afiliados)), inline=True)
        embed.add_field(name="🗺️ Ideología", value=partido.get("ideologia") or "No especificada", inline=True)
        embed.add_field(name="📝 Descripción", value=_truncate(partido.get("descripcion") or "Sin descripción.", 1024), inline=False)
        if partido.get("discord_role_id"):
            embed.add_field(name="🎭 Rol", value=f"<@&{partido['discord_role_id']}>", inline=True)
        militantes = _afiliados_por_antiguedad(partido, str(partido.get("lider_id") or ""))
        if militantes:
            muestra = [f"<@{uid}>" for uid in militantes[:15]]
            if len(militantes) > 15:
                muestra.append(f"… y {len(militantes) - 15} más")
            embed.add_field(name="📋 Militancia", value=" · ".join(muestra), inline=False)
        card = await self._build_party_card_file(partido, guild)
        if card:
            embed.set_image(url=f"attachment://{PARTY_CARD_FILENAME}")
        elif partido.get("logo_url") and _url_logo_segura(partido["logo_url"]):
            embed.set_thumbnail(url=partido["logo_url"])
        return embed, card

    def _cmd_info_partido(self) -> app_commands.Command:
        @app_commands.command(name="info-partido", description="Muestra la tarjeta e información detallada de un partido.")
        @app_commands.describe(siglas="Siglas del partido")
        async def inner(interaction: discord.Interaction, siglas: str):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=False):
                return
            partido = await self._get_partido(siglas)
            if not partido:
                await interaction.followup.send(f"❌ Partido **{siglas.upper()}** no encontrado o inactivo.", ephemeral=True); return

            embed, card = await self._ficha_partido(partido, interaction.guild)
            view = PartidoInfoView(self, partido["id"])
            if card:
                await interaction.followup.send(embed=embed, file=card, view=view)
            else:
                await interaction.followup.send(embed=embed, view=view)
        inner.autocomplete("siglas")(self._ac_siglas())
        return inner

    def _cmd_lista_partidos(self) -> app_commands.Command:
        @app_commands.command(name="lista-partidos", description="Muestra todos los partidos activos del servidor.")
        async def inner(interaction: discord.Interaction):
            if not self.sb:
                await interaction.response.send_message("❌ Supabase no configurado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=False):
                return
            partidos = await self._get_all_parties()
            if not partidos:
                await interaction.followup.send("ℹ️ No hay partidos activos registrados."); return
            view = PartidosPaginatorView(self, partidos, interaction.user.id)
            await interaction.followup.send(embed=self._partidos_list_embed(partidos, 0), view=view)
        return inner

    def _cmd_simular_reparto(self) -> app_commands.Command:
        @app_commands.command(name="simular-reparto", description="Simula d'Hondt con votos hipotéticos, sin afectar elecciones.")
        @app_commands.describe(votos="Formato: PAN=120,PPAN=80,OTRO=30", escanos="Número de escaños entre 1 y 50")
        async def inner(interaction: discord.Interaction, votos: str, escanos: int = 9):
            if not 1 <= escanos <= 50:
                await interaction.response.send_message("❌ Escaños entre 1 y 50.", ephemeral=True); return
            try:
                pares = [segmento.split("=", 1) for segmento in votos.split(",")]
                if not 1 <= len(pares) <= 20:
                    raise ValueError()
                datos = {key.strip().upper(): int(value.strip()) for key, value in pares}
                if (len(datos) != len(pares) or any(not re.fullmatch(r"[A-Z0-9-]{2,15}", k) or v < 0 or v > 10_000_000 for k, v in datos.items())):
                    raise ValueError()
            except (ValueError, TypeError):
                await interaction.response.send_message("❌ Usa `PAN=120,PPAN=80` con votos positivos o cero.", ephemeral=True); return
            reparto = _dhondt(datos, escanos)
            detalle = "\n".join(f"**{k}**: {v} votos → **{reparto.get(k, 0)}** escaños" for k, v in sorted(datos.items(), key=lambda kv: (-kv[1], kv[0])))
            await interaction.response.send_message(f"🧪 **Simulación, no resultado oficial**\n{detalle}", ephemeral=True)
        return inner

    def _cmd_auditar_proceso(self) -> app_commands.Command:
        @app_commands.command(name="auditar-proceso", description="[Notificador] Comprueba recuento y coherencia de candidaturas.")
        @app_commands.describe(proceso_id="Empieza a escribir el título del proceso")
        async def inner(interaction: discord.Interaction, proceso_id: str):
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ No autorizado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True): return
            proceso = await self._get_proceso(proceso_id)
            if not proceso or str(proceso.get("guild_id")) != str(interaction.guild_id):
                await interaction.followup.send("❌ Proceso no encontrado.", ephemeral=True); return
            try:
                cands = await self._get_candidaturas(proceso_id, strict=True)
                votos = await asyncio.to_thread(_conteo_completo_db, self.sb, proceso_id)
                validas = {str(c["id"]) for c in cands}
                inesperadas = {k: v for k, v in votos.items() if proceso["tipo"] != "referendum" and k not in validas}
                sin_region = [c for c in cands if proceso["tipo"] == "generales" and c.get("region_id") not in REGIONES]
                final_total = (proceso.get("resultado") or {}).get("total") if proceso.get("tipo") == "referendum" else None
                total_incoherente = final_total is not None and int(final_total) != sum(votos.values())
                estado = "⚠️ Incidencias" if inesperadas or sin_region or total_incoherente else "✅ Sin anomalías estructurales detectadas"
                await interaction.followup.send(
                    f"**Auditoría de urna · {proceso['titulo']}**\nEstado: {proceso['estado']}\n"
                    f"Votos: **{sum(votos.values())}** · Candidaturas: **{len(cands)}**\n"
                    f"Opciones desconocidas: {len(inesperadas)} · Listas sin región: {len(sin_region)} · Descuadre de total: {'Sí' if total_incoherente else 'No'}\n{estado}\n"
                    "Esta comprobación no verifica la identidad real de los votantes ni sustituye una auditoría independiente.", ephemeral=True)
            except Exception:
                logger.exception("Auditoría electoral fallida")
                await interaction.followup.send("❌ Falló la auditoría; comprueba migración V4 y conexión.", ephemeral=True)
        inner.autocomplete("proceso_id")(self._ac_procesos(("abierto", "contando", "finalizado")))
        return inner

    def _cmd_recontar_proceso(self) -> app_commands.Command:
        @app_commands.command(name="recontar-proceso", description="[Notificador] Completa el recuento de una urna bloqueada.")
        @app_commands.describe(proceso_id="Urna bloqueada en recuento")
        async def inner(interaction: discord.Interaction, proceso_id: str):
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ No autorizado.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True): return
            proceso = await self._get_proceso(proceso_id)
            if not proceso or str(proceso.get("guild_id")) != str(interaction.guild_id) or proceso.get("estado") != "contando":
                await interaction.followup.send("❌ Solo se puede recontar un proceso bloqueado en estado `contando`.", ephemeral=True); return
            try:
                if proceso.get("tipo") == "referendum":
                    embed = await self._cerrar_referendum(proceso)
                else:
                    embed = await self._cerrar_elecciones(proceso, interaction.guild)
                await interaction.followup.send(embed=embed, ephemeral=True)
            except Exception:
                logger.exception("Recuento recuperado falló")
                await interaction.followup.send("❌ No se completó el recuento; la urna continúa bloqueada.", ephemeral=True)
        inner.autocomplete("proceso_id")(self._ac_procesos(("contando",)))
        return inner

    def _cmd_mi_participacion(self) -> app_commands.Command:
        @app_commands.command(name="mi-participacion", description="Comprueba si consta tu participación en una urna, sin mostrar tu elección.")
        @app_commands.describe(proceso_id="Empieza a escribir el título del proceso")
        async def inner(interaction: discord.Interaction, proceso_id: str):
            if not interaction.guild or str(interaction.guild_id) != str(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Comando disponible solo en el servidor.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True): return
            p = await self._get_proceso(proceso_id)
            if not p:
                await interaction.followup.send("❌ Urna no encontrada.", ephemeral=True); return
            try:
                result = await asyncio.to_thread(lambda: self.sb.table("electa_votos")
                    .select("id").eq("proceso_id", proceso_id)
                    .eq("voter_id", str(interaction.user.id)).limit(1).execute())
                texto = "✅ Tu participación consta en la urna." if result.data else "ℹ️ No consta participación registrada."
                await interaction.followup.send(f"**{p['titulo']}**\n{texto}\nNo se muestra la candidatura u opción elegida.", ephemeral=True)
            except Exception:
                logger.exception("No se pudo consultar participación")
                await interaction.followup.send("❌ No se pudo consultar tu participación.", ephemeral=True)
        inner.autocomplete("proceso_id")(self._ac_procesos(("abierto", "contando", "finalizado")))
        return inner

    def _cmd_resultados_electorales(self) -> app_commands.Command:
        @app_commands.command(name="resultados-electorales", description="Consulta los resultados oficiales de una urna finalizada.")
        @app_commands.describe(proceso_id="Empieza a escribir el título del proceso")
        async def inner(interaction: discord.Interaction, proceso_id: str):
            if not await _safe_defer(interaction, ephemeral=True): return
            p = await self._get_proceso(proceso_id)
            if not p:
                await interaction.followup.send("❌ Urna no encontrada.", ephemeral=True); return
            if p.get("estado") != "finalizado":
                await interaction.followup.send("🔒 Los resultados solo se publican cuando la urna ha finalizado.", ephemeral=True); return
            resultado = p.get("resultado") or {}
            embed = _base_embed(f"📊 Resultados · {p.get('titulo','Proceso')}", discord.Color.gold())
            embed.add_field(name="Proceso", value=p.get("tipo", "—"), inline=True)
            if p.get("tipo") == "referendum":
                embed.add_field(name="SÍ / NO / Abstención", value=f"{resultado.get('si',0)} / {resultado.get('no',0)} / {resultado.get('abstencion',0)}", inline=False)
                embed.add_field(name="Veredicto", value=str(resultado.get("resultado", "—")), inline=False)
            else:
                reparto = resultado.get("escanos") or {}
                embed.add_field(name="Distribución de escaños", value=_truncate("\n".join(f"{k}: **{v}**" for k, v in sorted(reparto.items(), key=lambda x: (-x[1], x[0]))) or "Sin escaños adjudicados"), inline=False)
            if ELECTORAL_WEB_URL:
                embed.add_field(name="Hemiciclo y desglose", value=f"[Ver en Electa]({ELECTORAL_WEB_URL})", inline=False)
            await interaction.followup.send(embed=embed, ephemeral=True)
        inner.autocomplete("proceso_id")(self._ac_procesos(("finalizado",)))
        return inner

    def _cmd_censo_electoral(self) -> app_commands.Command:
        @app_commands.command(name="censo-electoral", description="Comprueba DPI verificado, circunscripción y derecho a voto.")
        async def inner(interaction: discord.Interaction):
            if not isinstance(interaction.user, discord.Member) or str(interaction.guild_id) != str(self.config.GUILD_ID):
                await interaction.response.send_message("❌ Solo disponible en el servidor.", ephemeral=True)
                return
            if not await _safe_defer(interaction, ephemeral=True):
                return
            # Solo la respuesta actual de Discord determina los permisos.
            miembro = await _miembro_con_dpi_actual(interaction)
            # Si no hay DPI, usa los roles del evento solo para mostrar orientación
            # (no para autorizar ninguna acción).
            referencia = miembro or interaction.user
            dpi = miembro is not None
            region, error = _region_del_elector(referencia)
            estado = "✅ Puedes crear partidos y votar" if dpi else "❌ Falta verificar tu DPI"
            if dpi and error:
                estado = "⚠️ DPI verificado; falta corregir tu circunscripción para elecciones"
            embed = _base_embed("🪪 Mi censo electoral", discord.Color.green() if dpi and not error else discord.Color.orange())
            embed.description = (
                f"**Estado:** {estado}\n\n"
                f"**DPI verificado:** {'✅ Sí' if dpi else '❌ No'}\n"
                f"**Rol obligatorio:** <@&{_rol_dpi(interaction.guild_id)}>\n"
                f"**Circunscripción:** {REGIONES.get(region, '❌ No válida')}\n"
            )
            if not dpi:
                embed.add_field(name="Qué debes hacer", value="Solicita la verificación del DPI al equipo del servidor. Los demás roles no sustituyen a este.", inline=False)
            if error:
                embed.add_field(name="Censo regional", value=error, inline=False)
            embed.add_field(name="Siguiente paso", value="`/votar` para ver tus urnas o `/guia-electoral` para conocer todos los comandos.", inline=False)
            await interaction.followup.send(embed=embed, ephemeral=True)
        return inner

    def _cmd_sincronizar_parlamento(self) -> app_commands.Command:
        @app_commands.command(name="sincronizar-parlamento", description="[Notificador] Reconcilia roles parlamentarios tras las generales.")
        @app_commands.describe(proceso_id="Elecciones generales finalizadas", confirmar="Marca True para aplicar los cambios")
        async def inner(interaction: discord.Interaction, proceso_id: str, confirmar: bool = False):
            if not self._puede_organizar(interaction):
                await interaction.response.send_message("❌ No autorizado.", ephemeral=True); return
            if not confirmar:
                await interaction.response.send_message("⚠️ Esta operación ajustará los roles parlamentarios. Repite con `confirmar: true`.", ephemeral=True); return
            if not await _safe_defer(interaction, ephemeral=True): return
            proceso = await self._get_proceso(proceso_id)
            if not proceso or proceso.get("estado") != "finalizado" or proceso.get("tipo") != "generales":
                await interaction.followup.send("❌ Indica unas elecciones generales finalizadas.", ephemeral=True); return
            try:
                candidaturas = await self._get_candidaturas(proceso_id, strict=True)
                escanos = (proceso.get("resultado") or {}).get("escanos_por_candidatura") or {}
                if not escanos:
                    await interaction.followup.send("❌ No hay adjudicación registrada para sincronizar.", ephemeral=True); return
                await self._asignar_parlamentarios(interaction.guild, candidaturas, escanos)
                await interaction.followup.send("✅ Sincronización intentada. Consulta los logs para detectar errores de roles o jerarquía.", ephemeral=True)
            except Exception:
                logger.exception("No se pudo reconciliar el parlamento")
                await interaction.followup.send("❌ Error sincronizando el parlamento.", ephemeral=True)
        inner.autocomplete("proceso_id")(self._ac_procesos(("finalizado",)))
        return inner


async def setup(bot: commands.Bot) -> None:
    """Permite cargarlo mediante bot.load_extension('Electoral') si el bot expone config y supabase.

    Si el proyecto añade ElectoralCog manualmente, no llames también a load_extension.
    """
    config = getattr(bot, "config", None)
    supabase = getattr(bot, "supabase", None) or getattr(bot, "sb", None)
    required = ("GUILD_ID", "ROLE_NOTIFICADOR", "CANAL_GENERAL_ID", "ROLE_PARLAMENTARIO")
    if config is None or any(not hasattr(config, field) for field in required):
        raise RuntimeError("Electoral V4 requiere bot.config con GUILD_ID, ROLE_NOTIFICADOR, CANAL_GENERAL_ID y ROLE_PARLAMENTARIO")
    if supabase is None:
        raise RuntimeError("Electoral V4 requiere bot.supabase (cliente de Supabase de backend)")
    my_guild = getattr(bot, "my_guild", None) or discord.Object(id=int(config.GUILD_ID))
    await bot.add_cog(ElectoralCog(bot, config, supabase, my_guild))
