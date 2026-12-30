import "dotenv/config";
import { fotosDe } from './fotos.js';
import { createCitizenRouter } from "./citizenRoutes.js";
import { createAdminRouter } from "./adminRoutes.js";
import { createRegistroRouter, createTramitacionRouter } from "./registroRoutes.js";
import { verificarCertificado } from "./estadoRoutes.js";
import { montarMapa } from "./mapaRoutes.js";
import { createBetPanRouter } from "./BetPan.mjs";
import { progresoNivel, temporadaActual, xpSiguiente } from "./nivelesCurva.js";
import { leerCodigoQr, paginaQr } from "./dpiQr.js";
import { paginaErrorHtml } from "./erroresHtml.js";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import ws from "ws";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Supabase ──────────────────────────────────────────────────────────────────
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { realtime: { transport: ws } }
);

// ── Roles desde JSON ──────────────────────────────────────────────────────────
let rolesData = { roles: [] };
try {
  const raw = JSON.parse(readFileSync(path.resolve(__dirname, "data", "roles.json"), "utf-8"));
  const rawRoles = raw?.roles;

  if (Array.isArray(rawRoles)) {
    rolesData = { roles: rawRoles };
  } else if (rawRoles && typeof rawRoles === "object") {
    const flattened = [];
    for (const [categoria, lista] of Object.entries(rawRoles)) {
      if (Array.isArray(lista)) {
        for (const rol of lista) {
          flattened.push({ ...rol, categoria });
        }
      }
    }
    rolesData = { roles: flattened };
  } else if (Array.isArray(raw)) {
    rolesData = { roles: raw };
  } else if (raw && typeof raw === "object") {
    rolesData = {
      roles: Object.entries(raw).map(([name, discord_role_id]) => ({
        nombre: name,
        discord_role_id: String(discord_role_id),
      })),
    };
  } else {
    console.warn("⚠️ data/roles.json no tiene un formato reconocido. Usando lista vacía.");
  }
} catch (e) {
  console.warn("⚠️ No se pudo leer data/roles.json:", e.message);
}

if (!Array.isArray(rolesData.roles)) {
  rolesData.roles = [];
}

// ── Discord OAuth2 config ─────────────────────────────────────────────────────
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const PUBLIC_URL = process.env.PUBLIC_URL || "http://localhost:5174";
// Dominio propio de la app Aiяǝ (opcional). Si se entra por él, el login de Discord vuelve a él
// y la sesión queda en ese dominio. Su /auth/discord/callback debe estar en los Redirects de Discord.
const AIRE_URL = (process.env.AIRE_URL || "").replace(/\/+$/, "");
const AIRE_HOST = (() => { try { return AIRE_URL ? new URL(AIRE_URL).host : null; } catch { return null; } })();
const esDominioAire = req => !!AIRE_HOST && String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim().toLowerCase() === AIRE_HOST.toLowerCase();
// Dominios propios de la web. Si se entra por uno de ellos, el login de Discord vuelve a ese
// mismo dominio en vez de a PUBLIC_URL. Cada uno necesita sus callbacks en los Redirects de Discord.
const hostDe = req => String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim().toLowerCase();
const DOMINIOS_PROPIOS = new Set(
  (process.env.DOMINIOS_PROPIOS || "estado-paniense.eu,www.estado-paniense.eu")
    .split(",").map(d => d.trim().toLowerCase()).filter(Boolean)
);
// Origen al que debe volver Discord según el dominio por el que se entró.
const origenDe = req => {
  if (esDominioAire(req)) return AIRE_URL;
  const host = hostDe(req);
  if (DOMINIOS_PROPIOS.has(host)) return `https://${host}`;
  return PUBLIC_URL;
};
const redirectUriDe = req => `${origenDe(req)}/auth/discord/callback`;
const DISCORD_API = "https://discord.com/api/v10";

// ── JWT config ─────────────────────────────────────────────────────────────────
// Sin JWT_SECRET no hay sesiones: con un secreto por defecto (público en el código)
// cualquiera podría firmar una cookie de sesión de otra persona. En local, para
// desarrollar, se genera uno aleatorio que cambia en cada arranque.
const JWT_SECRET = process.env.JWT_SECRET
  || (process.env.NODE_ENV === "production" ? null : crypto.randomBytes(32).toString("hex"));
if (!JWT_SECRET) throw new Error("Falta JWT_SECRET: el servidor no arranca sin él en producción.");
// La sesión se renueva cada vez que se abre la Carpeta (/api/me/refresh): solo caduca
// tras 30 días sin entrar.
const JWT_EXPIRES_IN = "30d";
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 días
const COOKIE_NAME = "session";
const IS_PROD = process.env.NODE_ENV === "production";

if (!process.env.JWT_SECRET) {
  console.warn("⚠️ JWT_SECRET no está definido en las variables de entorno. Usando un valor por defecto INSEGURO.");
}

function signUserToken(user) {
  return jwt.sign(user, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function setSessionCookie(res, user) {
  const token = signUserToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
  });
}

// ── Rate-limit en RAM ─────────────────────────────────────────────────────────
const ipStore = new Map();
const IDLE_TTL_MS = 60 * 60 * 1000;
const SOFT_LIMIT = 5;
const SOFT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const HARD_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function getIpEntry(ip) {
  return ipStore.get(ip) ?? { count: 0, firstAt: null, blockedUntil: null, cleanTimer: null };
}
function scheduleClean(ip) {
  const entry = ipStore.get(ip);
  if (!entry) return;
  clearTimeout(entry.cleanTimer);
  entry.cleanTimer = setTimeout(() => {
    const e = ipStore.get(ip);
    if (e && (!e.blockedUntil || Date.now() > e.blockedUntil)) ipStore.delete(ip);
  }, IDLE_TTL_MS);
}
function checkRateLimit(ip) {
  const now = Date.now();
  const entry = getIpEntry(ip);
  if (entry.blockedUntil && now < entry.blockedUntil)
    return { allowed: false, retryAfterMs: entry.blockedUntil - now };
  if (entry.blockedUntil && now >= entry.blockedUntil) {
    entry.count = 0; entry.firstAt = null; entry.blockedUntil = null;
  }
  return { allowed: true, retryAfterMs: 0, entry };
}
function recordUsage(ip) {
  const now = Date.now();
  let entry = getIpEntry(ip);
  entry.count = (entry.count || 0) + 1;
  if (!entry.firstAt) entry.firstAt = now;
  if (entry.count >= SOFT_LIMIT * 2) entry.blockedUntil = now + HARD_COOLDOWN_MS;
  else if (entry.count >= SOFT_LIMIT) entry.blockedUntil = now + SOFT_COOLDOWN_MS;
  ipStore.set(ip, entry);
  scheduleClean(ip);
}

// ── Funciones Auxiliares de Formato ───────────────────────────────────────────
function formatDate(d) {
  return [String(d.getDate()).padStart(2, "0"), String(d.getMonth() + 1).padStart(2, "0"), d.getFullYear()].join("/");
}
function addMonths(base, months) {
  const d = new Date(base); d.setMonth(d.getMonth() + months); return formatDate(d);
}

// ── Express ───────────────────────────────────────────────────────────────────
const app = express();
const port = process.env.PORT || 3344;

app.set('trust proxy', 1);

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// ── Middleware: require auth (basado en JWT en cookie) ────────────────────────
function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: "No autenticado." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Sesión inválida o expirada." });
  }
}

// ── BETPAN · API de juegos con Panedas ────────────────────────────────────────
app.use("/api/betpan", (req, res, next) => {
  if (req.method === "GET" && (req.path === "/health" || req.path === "/cron/sports")) return next();
  if (!process.env.JWT_SECRET) return res.status(503).json({ error: "BetPan requiere JWT_SECRET en el servidor." });
  return requireAuth(req, res, next);
}, createBetPanRouter({
  db: supabase,
  getUserId: (req) => req.user?.id,
}));

// ── CARPETA CIUDADANA · RUTAS ────────────────────────────────────────────────
app.use("/api/citizen", (req, res, next) => {
  if (!process.env.JWT_SECRET) return res.status(503).json({ error: "Falta JWT_SECRET seguro en el servidor." });
  next();
}, requireAuth, createCitizenRouter({
  supabaseAdmin: supabase,
  getViewerId: req => req.user?.id,
  guildId: GUILD_ID,
}));

// ── VERIFICACIÓN PÚBLICA DE CERTIFICADOS (QR del papel) ──────────────────────
app.get("/api/verificar/:codigo", verificarCertificado(supabase));
montarMapa(app, {
  supabase,
  guildId: GUILD_ID,
  leerSesion: req => {
    try {
      const token = req.cookies?.[COOKIE_NAME];
      return token ? jwt.verify(token, JWT_SECRET) : null;
    } catch {
      return null;
    }
  },
});

// ── REGISTRO GENERAL (ciudadanos) Y SEDE DE TRAMITACIÓN (staff/funcionarios/admin) ──
const exigirJwt = (req, res, next) => (process.env.JWT_SECRET ? next() : res.status(503).json({ error: "Falta JWT_SECRET seguro en el servidor." }));
app.use("/api/registro", exigirJwt, requireAuth, createRegistroRouter({ supabaseAdmin: supabase, getViewerId: req => req.user?.id }));
app.use("/api/tramitacion", exigirJwt, requireAuth, createTramitacionRouter({ supabaseAdmin: supabase, getViewerId: req => req.user?.id }));

// ── ADMINISTRACIÓN (Carpeta · solo rol de administrador) ─────────────────────
app.use("/api/admin", (req, res, next) => {
  if (!process.env.JWT_SECRET) return res.status(503).json({ error: "Falta JWT_SECRET seguro en el servidor." });
  next();
}, requireAuth, createAdminRouter({
  supabaseAdmin: supabase,
  getViewerId: req => req.user?.id,
  guildId: GUILD_ID,
  botToken: process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN,
}));

// ─────────────────────────────────────────────────────────────────────────────
// AUTH DISCORD
// ─────────────────────────────────────────────────────────────────────────────

// Página a la que volver tras iniciar sesión (solo rutas internas).
const destinoTrasLogin = v => (typeof v === "string" && /^\/(?!\/)[\w\-/?=&.%]*$/.test(v) && v.length < 200 ? v : null);

app.get("/auth/discord", (req, res) => {
  const destino = destinoTrasLogin(req.query.next);
  if (destino) res.cookie("auth_next", destino, { httpOnly: true, secure: IS_PROD, sameSite: "lax", maxAge: 10 * 60 * 1000 });
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: redirectUriDe(req),
    response_type: "code",
    scope: "identify guilds.members.read",
  });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

app.get("/auth/discord/callback", async (req, res) => {
  const { code } = req.query;
  // /error/401?motivo=… explica en qué paso falló (sin datos personales).
  if (!code) return res.redirect(`/error/401?motivo=${req.query.error === "access_denied" ? "cancelado" : "sin_codigo"}`);
  let paso = "token";

  try {
    const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUriDe(req),
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenData.access_token) {
      paso = tokenRes.status === 429 ? "limite_discord" : "token";
      throw new Error(`Sin access_token (${tokenRes.status} ${tokenData.error ?? ""}) redirect_uri=${redirectUriDe(req)}`);
    }
    paso = "perfil";

    const accessToken = tokenData.access_token;

    const profileRes = await fetch(`${DISCORD_API}/users/@me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const profile = await profileRes.json();
    if (!profile.id) throw new Error("No se pudo obtener perfil");
    paso = "datos";

    const memberRes = await fetch(
      `${DISCORD_API}/users/@me/guilds/${GUILD_ID}/member`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );

    let memberRoleIds = [];
    let inGuild = false;

    if (memberRes.ok) {
      const memberData = await memberRes.json();
      memberRoleIds = memberData.roles ?? [];
      inGuild = true;
    }

    const rolesDelUsuario = rolesData.roles.filter(r =>
      r.discord_role_id && memberRoleIds.includes(String(r.discord_role_id))
    );

    const { data: verificado } = await supabase
      .from("verificados")
      .select("dpi")
      .eq("discord_id", profile.id)
      .maybeSingle();

    let dpiData = null;
    if (verificado?.dpi) {
      const { data: dpi } = await supabase
        .from("dpis")
        .select("dpi_number, nombre, apellidos, genero, fecha_nac, region, issued_at, valid_until")
        .eq("dpi_number", verificado.dpi)
        .maybeSingle();
      dpiData = dpi;
    }

    const avatarUrl = profile.avatar
      ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=128`
      : `https://cdn.discordapp.com/embed/avatars/${parseInt(profile.id) % 5}.png`;

    await supabase.from("usuarios").upsert({
      discord_id: profile.id,
      username: profile.username,
      avatar_url: avatarUrl,
      updated_at: new Date().toISOString()
    });

    const userPayload = {
      id: profile.id,
      username: profile.username,
      avatar: avatarUrl,
      inGuild,
      roles: rolesDelUsuario,
      dpi: dpiData,
      verificado: !!verificado,
      matrimonio: null,
      hijos: []
    };

    paso = "sesion";
    setSessionCookie(res, userPayload);
    const destino = destinoTrasLogin(req.cookies?.auth_next) || (esDominioAire(req) ? "/app/" : "/carpeta");
    res.clearCookie("auth_next");
    res.redirect(destino);

  } catch (err) {
    console.error("[/auth/discord/callback]", paso, err);
    res.redirect(`/error/401?motivo=${paso}`);
  }
});

app.get("/auth/logout", (req, res) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
  });
  // ?relogin=/ruta → cierra la sesión y vuelve a iniciarla con Discord, regresando a esa página.
  const relogin = destinoTrasLogin(req.query.relogin);
  if (relogin) return res.redirect(`/auth/discord?next=${encodeURIComponent(relogin)}`);
  // ?volver=/ruta → tras cerrar sesión, vuelve a esa página (la app usa /app).
  res.redirect(destinoTrasLogin(req.query.volver) || "/");
});

// ─────────────────────────────────────────────────────────────────────────────
// ACCESO AL SERVIDOR (enlace para TikTok y otras redes)
// La persona inicia sesión con Discord en /acceso y el bot la añade al servidor
// con el rol VISA EMERALD. No hay código que se pueda filtrar ni reutilizar.
// ─────────────────────────────────────────────────────────────────────────────

const ROLE_VISA_EMERALD = process.env.ROLE_VISA_EMERALD || "1579239528630329586";
// Debe ser el token del bot de la MISMA aplicación que DISCORD_CLIENT_ID.
const ACCESO_BOT_TOKEN = (process.env.ACCESO_BOT_TOKEN || process.env.DISCORD_BOT_TOKEN || DISCORD_TOKEN || "").trim();
const accesoRedirectUri = req => `${DOMINIOS_PROPIOS.has(hostDe(req)) ? origenDe(req) : PUBLIC_URL}/auth/discord/acceso/callback`;
const ACCESO_STATE_COOKIE = "acceso_state";
const ACCESO_ORIGEN_RE = /^[a-z0-9_-]{1,32}$/;

function accesoRedirect(res, estado) {
  res.redirect(`/acceso?estado=${encodeURIComponent(estado)}`);
}

async function registrarAcceso(fila) {
  const { error } = await supabase.from("accesos_servidor").insert(fila);
  if (error) console.error("[acceso] No se pudo registrar el acceso:", error.message);
}

app.get("/auth/discord/acceso", (req, res) => {
  if (!DISCORD_CLIENT_ID || !GUILD_ID || !ACCESO_BOT_TOKEN) {
    console.error("[acceso] Falta DISCORD_CLIENT_ID, GUILD_ID o el token del bot.");
    return accesoRedirect(res, "no_disponible");
  }

  const origenRaw = String(req.query.ref ?? "").toLowerCase();
  const origen = ACCESO_ORIGEN_RE.test(origenRaw) ? origenRaw : "web";
  const nonce = crypto.randomUUID();

  res.cookie(ACCESO_STATE_COOKIE, JSON.stringify({ nonce, origen }), {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: accesoRedirectUri(req),
    response_type: "code",
    scope: "identify guilds.join",
    state: nonce,
    prompt: "consent",
  });
  res.redirect(`https://discord.com/oauth2/authorize?${params}`);
});

app.get("/auth/discord/acceso/callback", async (req, res) => {
  let estadoGuardado = null;
  try {
    estadoGuardado = JSON.parse(req.cookies?.[ACCESO_STATE_COOKIE] ?? "null");
  } catch { /* cookie corrupta */ }
  res.clearCookie(ACCESO_STATE_COOKIE, { httpOnly: true, secure: IS_PROD, sameSite: "lax" });

  if (req.query.error === "access_denied") return accesoRedirect(res, "cancelado");

  const { code, state } = req.query;
  if (!code || !state || !estadoGuardado?.nonce || state !== estadoGuardado.nonce) {
    return accesoRedirect(res, "caducado");
  }
  const origen = ACCESO_ORIGEN_RE.test(estadoGuardado.origen ?? "") ? estadoGuardado.origen : "web";

  let profile = null;
  try {
    const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code: String(code),
        redirect_uri: accesoRedirectUri(req),
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(`Sin access_token (${tokenRes.status})`);
    if (!String(tokenData.scope ?? "").split(" ").includes("guilds.join")) {
      return accesoRedirect(res, "sin_permiso");
    }

    const profileRes = await fetch(`${DISCORD_API}/users/@me`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    profile = await profileRes.json();
    if (!profile?.id) throw new Error("No se pudo obtener el perfil");

    // 201: añadido con el rol · 204: ya era miembro (Discord ignora los roles).
    const joinRes = await fetch(`${DISCORD_API}/guilds/${GUILD_ID}/members/${profile.id}`, {
      method: "PUT",
      headers: {
        Authorization: `Bot ${ACCESO_BOT_TOKEN}`,
        "Content-Type": "application/json",
        "X-Audit-Log-Reason": encodeURIComponent(`Acceso web (${origen}) con VISA EMERALD`),
      },
      body: JSON.stringify({ access_token: tokenData.access_token, roles: [ROLE_VISA_EMERALD] }),
    });

    let resultado;
    let detalle = null;
    if (joinRes.status === 201) {
      resultado = "unido";
    } else if (joinRes.status === 204) {
      resultado = "ya_miembro";
    } else {
      const errBody = await joinRes.json().catch(() => ({}));
      detalle = `${joinRes.status} ${errBody.code ?? ""} ${errBody.message ?? ""}`.trim();
      // 40007: baneado · 30001: ya está en el máximo de servidores.
      resultado = errBody.code === 40007 ? "baneado" : errBody.code === 30001 ? "limite_servidores" : "error";
      console.error("[acceso] Discord rechazó la entrada:", detalle);
    }

    await registrarAcceso({
      discord_id: profile.id,
      username: profile.username ?? null,
      origen,
      resultado,
      detalle,
    });

    return accesoRedirect(res, resultado);
  } catch (err) {
    console.error("[/auth/discord/acceso/callback]", err);
    if (profile?.id) {
      await registrarAcceso({
        discord_id: profile.id,
        username: profile.username ?? null,
        origen,
        resultado: "error",
        detalle: String(err?.message ?? err).slice(0, 300),
      });
    }
    return accesoRedirect(res, "error");
  }
});

// Datos públicos para la página /acceso.
app.get("/api/acceso/info", (_req, res) => {
  res.json({ guildId: GUILD_ID ?? null, disponible: Boolean(DISCORD_CLIENT_ID && GUILD_ID && ACCESO_BOT_TOKEN) });
});

// ── GET /api/me ──
app.get("/api/me", async (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ user: null });

  try {
    const user = jwt.verify(token, JWT_SECRET);
    const discordId = user.id;

    const { data: levelData } = await supabase
      .from("user_levels")
      .select("level, xp, total_xp, messages")
      .eq("user_id", discordId)
      .maybeSingle();

    const { data: matrimonioData } = await supabase
      .from('matrimonios')
      .select(`
        fecha_boda,
        u1:user_id_1 (discord_id, username, avatar_url),
        u2:user_id_2 (discord_id, username, avatar_url)
      `)
      .or(`user_id_1.eq.${discordId},user_id_2.eq.${discordId}`)
      .maybeSingle();

    let matrimonio = null;
    if (matrimonioData) {
      const esU1 = matrimonioData.u1?.discord_id === discordId;
      const conyuge = esU1 ? matrimonioData.u2 : matrimonioData.u1;

      if (conyuge) {
        matrimonio = {
          conyuge_id: conyuge.discord_id,
          conyuge_username: conyuge.username,
          conyuge_avatar: conyuge.avatar_url,
          fecha_boda: matrimonioData.fecha_boda
        };
      }
    }

    const { data: hijosData } = await supabase
      .from('hijos')
      .select(`
        id,
        tipo,
        hijo_discord_id,
        nombre_ficticio,
        avatar_ficticio,
        usuarios:hijo_discord_id (username, avatar_url)
      `)
      .eq('padre_id', discordId);

    const hijos = (hijosData || []).map(h => {
      const esCreado = h.tipo === 'creado';
      return {
        hijo_id: esCreado ? `creado_${h.id}` : h.hijo_discord_id,
        hijo_username: esCreado ? h.nombre_ficticio : h.usuarios?.username || "Desconocido",
        hijo_avatar: esCreado ? h.avatar_ficticio : h.usuarios?.avatar_url || "https://cdn.discordapp.com/embed/avatars/0.png",
        tipo: h.tipo
      };
    });

    user.matrimonio = matrimonio;
    user.hijos = hijos;

    user.level = levelData?.level ?? 0;
    user.xp = levelData?.xp ?? 0;
    user.total_xp = levelData?.total_xp ?? 0;
    user.messages = levelData?.messages ?? 0;

    return res.json({ user });
  } catch (err) {
    return res.status(401).json({ user: null });
  }
});

// GET /api/me/refresh
app.get("/api/me/refresh", requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    const { data: verificado } = await supabase
      .from("verificados")
      .select("dpi")
      .eq("discord_id", userId)
      .maybeSingle();

    let dpiData = null;
    if (verificado?.dpi) {
      const { data: dpi } = await supabase
        .from("dpis")
        .select("dpi_number, nombre, apellidos, genero, fecha_nac, region, issued_at, valid_until")
        .eq("dpi_number", verificado.dpi)
        .maybeSingle();
      dpiData = dpi;
    }

    const { data: levelData } = await supabase
      .from("user_levels")
      .select("level, xp, total_xp, messages")
      .eq("user_id", userId)
      .maybeSingle();

    const updatedUser = {
      ...req.user,
      dpi: dpiData,
      verificado: !!verificado,
      level: levelData?.level ?? 0,
      xp: levelData?.xp ?? 0,
      total_xp: levelData?.total_xp ?? 0,
      messages: levelData?.messages ?? 0,
    };

    delete updatedUser.iat;
    delete updatedUser.exp;

    setSessionCookie(res, updatedUser);
    return res.json({ user: updatedUser });
  } catch (err) {
    console.error("[/api/me/refresh]", err);
    return res.status(500).json({ error: "Error interno." });
  }
});

// ── ENDPOINT LEADERBOARD ──
// Temporadas cerradas que tienen clasificación archivada (aept_historico).
async function temporadasCerradas() {
  const { data, error } = await supabase.from("aept_temporadas")
    .select("numero, nombre, curva, inicio, fin").not("fin", "is", null)
    .order("numero", { ascending: false });
  if (error) return [];
  return (data || []).map(t => ({ numero: Number(t.numero), nombre: t.nombre, curva: t.curva === "t2" ? "t2" : "mee6", inicio: t.inicio, fin: t.fin }));
}

async function avataresDe(ids) {
  const avatarMap = {};
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await supabase.from("usuarios")
      .select("discord_id, avatar_url").in("discord_id", ids.slice(i, i + 300));
    if (error) throw error;
    (data || []).forEach(u => { avatarMap[u.discord_id] = u.avatar_url; });
  }
  return avatarMap;
}

function destacadosDe(usuarios) {
  const masMensajes = [...usuarios].sort((a, b) => b.messages - a.messages)[0] || null;
  const activos = usuarios.filter(u => u.messages > 0);
  const menosMensajes = activos.length > 0
    ? [...activos].sort((a, b) => a.messages - b.messages)[0]
    : (usuarios[usuarios.length - 1] || null);
  return { masMensajes, menosMensajes };
}

app.get("/api/leaderboard", async (req, res) => {
  try {
    const [temporada, historicos] = await Promise.all([temporadaActual(supabase), temporadasCerradas()]);
    const { data: ranking, error: levelErr } = await supabase
      .from("user_levels")
      .select("user_id, username, level, xp, total_xp, messages")
      .order("total_xp", { ascending: false })
      .order("messages", { ascending: false });

    if (levelErr) throw levelErr;
    // Tras abrir una temporada todos vuelven a 0: no se clasifica a quien no ha sumado nada.
    const filas = (ranking || []).filter(u => Number(u.total_xp) > 0 || Number(u.messages) > 0);
    if (filas.length === 0) {
      return res.json({
        temporada, historicos,
        top5: [],
        rankingCompleto: [],
        destacados: { masMensajes: null, menosMensajes: null }
      });
    }

    const avatarMap = await avataresDe(filas.map(u => u.user_id));

    const usuariosFormateados = filas.map((u, index) => {
      const p = progresoNivel(temporada.curva, u.total_xp);
      return {
        posicion: index + 1,
        id: u.user_id,
        username: u.username,
        level: p.level,
        xp: p.xp,
        xp_siguiente: p.target,
        total_xp: u.total_xp,
        messages: u.messages,
        avatar: avatarMap[u.user_id] || `https://cdn.discordapp.com/embed/avatars/${index % 5}.png`
      };
    });

    return res.json({
      temporada, historicos,
      top5: usuariosFormateados.slice(0, 5),
      rankingCompleto: usuariosFormateados,
      destacados: destacadosDe(usuariosFormateados)
    });
  } catch (err) {
    console.error("[/api/leaderboard] Error catastrófico:", err);
    return res.status(500).json({ error: "Error interno al procesar el ranking." });
  }
});

// Clasificación final archivada de una temporada cerrada (niveles con su sistema original).
app.get("/api/leaderboard/historico", async (req, res) => {
  try {
    const historicos = await temporadasCerradas();
    const numero = Number(req.query.temporada || historicos[0]?.numero || 1);
    const temporada = historicos.find(t => t.numero === numero);
    if (!Number.isInteger(numero) || !temporada) {
      return res.status(404).json({ error: "Esa temporada no tiene clasificación archivada.", historicos });
    }
    const filas = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await supabase.from("aept_historico")
        .select("user_id, username, posicion, level, total_xp, messages")
        .eq("temporada", numero).order("posicion", { ascending: true })
        .range(desde, desde + 999);
      if (error) throw error;
      filas.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const curva = temporada.curva;
    const avatarMap = await avataresDe(filas.map(u => u.user_id));
    const usuarios = filas.map((u, index) => {
      const p = progresoNivel(curva, u.total_xp);
      return {
        posicion: Number(u.posicion),
        id: u.user_id,
        username: u.username,
        level: Number(u.level),
        xp: p.level === Number(u.level) ? p.xp : 0,
        xp_siguiente: xpSiguiente(curva, u.level),
        total_xp: Number(u.total_xp),
        messages: Number(u.messages),
        avatar: avatarMap[u.user_id] || `https://cdn.discordapp.com/embed/avatars/${index % 5}.png`
      };
    });
    res.set("Cache-Control", "public, max-age=300");
    return res.json({
      temporada, historicos,
      top5: usuarios.slice(0, 5),
      rankingCompleto: usuarios,
      destacados: destacadosDe(usuarios)
    });
  } catch (err) {
    console.error("[/api/leaderboard/historico]", err);
    return res.status(500).json({ error: "Error interno al leer el histórico." });
  }
});

// ── DPI ENDPOINTS ─────────────────────────────────────────────────────────────

app.get("/api/dpi/verify-discord/:discordId", async (req, res) => {
  const { discordId } = req.params;
  try {
    const { data: verificado, error } = await supabase
      .from("verificados")
      .select("dpi")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (error) {
      console.error("Error de Supabase al buscar verificado:", error);
      return res.status(500).send("Error interno en la base de datos.");
    }

    if (!verificado || !verificado.dpi) {
      return res.redirect("/dpi/no-verificado");
    }

    const code = encodeURIComponent(verificado.dpi.replace("DPI - ", ""));
    return res.redirect(`/api/dpi/verify/${code}`);
  } catch (err) {
    console.error("[/api/dpi/verify-discord] Error catastrófico:", err);
    return res.status(500).send("Error interno del servidor.");
  }
});

const DPI_REQUEST_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

app.post("/api/dpi/create", async (req, res) => {
  const { nombre, apellidos, genero, fecha, region } = req.body ?? {};
  if ([nombre, apellidos, genero, fecha, region].some(value => typeof value !== "string" || !value.trim()))
    return res.status(400).json({ error: "Faltan campos obligatorios o tienen un formato incorrecto." });

  const birth = new Date(fecha + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.startsWith("0000") ||
      !Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== fecha)
    return res.status(400).json({ error: "Fecha de nacimiento inválida." });

  const requestKey = req.get("Idempotency-Key");
  if (requestKey !== undefined && !DPI_REQUEST_KEY.test(requestKey))
    return res.status(400).json({ error: "La clave de la solicitud no es válida." });

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const { allowed, retryAfterMs } = checkRateLimit(ip);
  const today = new Date();

  try {
    const { data, error } = await supabase.rpc("emitir_dpi_web", {
      p_clave: requestKey ?? null,
      p_nombre: nombre.trim().toUpperCase(),
      p_apellidos: apellidos.trim().toUpperCase(),
      p_genero: genero.trim(),
      p_fecha_nac: fecha,
      p_region: region.trim().toUpperCase(),
      p_ip: ip,
      p_issued_at: formatDate(today),
      p_valid_until: addMonths(today, 14),
      p_public_url: PUBLIC_URL,
      p_rate_limited: !allowed,
    });
    if (error) throw error;

    const { estado, dpiNumber, issuedAt, validUntil, qrUrl } = data;
    switch (estado) {
      case "duplicate":
        return res.status(409).json({
          code: "DPI_DUPLICATE",
          error: "Estos datos ya se han enviado. Comprueba la pestaña desde la que solicitaste el DPI.",
        });
      case "key_conflict":
        return res.status(409).json({ error: "La solicitud original se hizo con otros datos." });
      case "rate_limited":
        res.set("Retry-After", String(Math.ceil(retryAfterMs / 1000)));
        return res.status(429).json({
          error: "Demasiados DPIs creados. Inténtalo más tarde.",
          retryAfterMs,
          retryAfterHours: Math.ceil(retryAfterMs / 3_600_000),
        });
      case "issued":
        recordUsage(ip);
        break;
      case "replayed":
        break;
      default:
        throw new Error("Resultado de emisión desconocido.");
    }
    return res.json({ dpiNumber, issuedAt, validUntil, qrUrl });
  } catch (err) {
    console.error("[/api/dpi/create]", err.code ?? err.name);
    return res.status(500).json({ error: "No hemos podido confirmar la emisión. Vuelve a intentarlo." });
  }
});

app.post("/api/dpi/restore", async (req, res) => {
  const { dpi, discord } = req.body ?? {};
  const DPI_REGEX = /^DPI - \d{1,6}[A-Z]$/;
  const SAFE_DISCORD = /^[a-zA-Z0-9_.#\-]{2,32}$|^\d{17,20}$/;
  const cleanDPI = (dpi ?? "").replace(/[\x00-\x1F\x7F<>"'`;]/g, "").trim().toUpperCase().replace(/\s*-\s*/g, " - ");
  const cleanDiscord = (discord ?? "").replace(/[\x00-\x1F\x7F<>"'`;]/g, "").trim();
  if (!DPI_REGEX.test(cleanDPI)) return res.status(400).json({ error: "Formato de DPI inválido." });
  if (!SAFE_DISCORD.test(cleanDiscord)) return res.status(400).json({ error: "Usuario de Discord no válido." });
  try {
    const isId = /^\d{17,20}$/.test(cleanDiscord);
    const query = supabase.from("verificados").select("discord_id, discord_username, dpi").eq("dpi", cleanDPI);
    // Nombre de usuario exacto (sin distinguir mayúsculas). Antes valía con el principio del
    // nombre, y «_» funcionaba como comodín: bastaba con dos letras para recuperar un DPI ajeno.
    const exacto = cleanDiscord.replace(/[\\%_]/g, c => "\\" + c);
    const { data: verificado, error: vErr } = await (
      isId ? query.eq("discord_id", cleanDiscord) : query.ilike("discord_username", exacto)
    ).maybeSingle();
    if (vErr) throw new Error(vErr.message);
    if (!verificado) return res.status(404).json({ error: "No hemos encontrado ningún DPI asociado a esa persona, o ese DPI no te pertenece." });
    const { data: dpiRow, error: dpiErr } = await supabase
      .from("dpis").select("dpi_number, nombre, apellidos, genero, fecha_nac, region, issued_at, valid_until, qr_url")
      .eq("dpi_number", cleanDPI).maybeSingle();
    if (dpiErr) throw new Error(dpiErr.message);
    if (!dpiRow) return res.status(404).json({ error: "DPI no encontrado en el registro." });
    return res.json(dpiRow);
  } catch (err) {
    console.error("[/api/dpi/restore]", err);
    return res.status(500).json({ error: "Error interno. Intenta de nuevo." });
  }
});

// ── Endpoint de Verificación Dinámica con obtención de Avatar ────────────────
// QR temporal del DPI (app Carpeta Paniense): caduca a los 60 s y solo enseña el modo elegido.
app.get("/api/dpi/qr/:codigo", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  let datos;
  try { datos = leerCodigoQr(req.params.codigo); } catch { datos = null; }
  if (!datos) return res.status(404).send(paginaQr({ estado: "invalido" }));
  if (datos.caducado) return res.status(410).send(paginaQr({ estado: "caducado" }));
  try {
    const { data: v } = await supabase.from("verificados").select("dpi").eq("discord_id", datos.discordId).maybeSingle();
    const { data: dpi } = v?.dpi ? await supabase.from("dpis")
      .select("dpi_number,nombre,apellidos,genero,fecha_nac,region,issued_at,valid_until")
      .eq("dpi_number", v.dpi).maybeSingle() : { data: null };
    if (!dpi) return res.status(404).send(paginaQr({ estado: "sin-dpi" }));
    const { data: u } = await supabase.from("usuarios").select("avatar_url").eq("discord_id", datos.discordId).maybeSingle();
    const avatar = /^https:\/\//.test(u?.avatar_url || "") ? u.avatar_url : null;
    return res.send(paginaQr({ estado: "ok", modo: datos.modo, dpi, avatar, expira: datos.expira }));
  } catch (err) {
    console.error("[/api/dpi/qr]", err);
    return res.status(500).send("Error interno.");
  }
});

app.get("/api/dpi/verify/:code", async (req, res) => {
  const raw = decodeURIComponent(req.params.code);
  const full = raw.startsWith("DPI - ") ? raw : `DPI - ${raw}`;
  const { data, error } = await supabase
    .from("dpis").select("dpi_number,nombre,apellidos,genero,fecha_nac,region,issued_at,valid_until")
    .eq("dpi_number", full).single();

  if (error || !data) return res.status(404).send(verifyHtml(null));

  let rolesDelUsuario = [];
  let userAvatarUrl = null;

  try {
    const { data: verificado } = await supabase
      .from("verificados")
      .select("discord_id")
      .eq("dpi", full)
      .maybeSingle();

    if (verificado?.discord_id) {
      const { data: dbUser } = await supabase
        .from("usuarios")
        .select("avatar_url")
        .eq("discord_id", verificado.discord_id)
        .maybeSingle();

      if (dbUser?.avatar_url) {
        userAvatarUrl = dbUser.avatar_url;
      }

      if (DISCORD_TOKEN) {
        const memberRes = await fetch(
          `${DISCORD_API}/guilds/${GUILD_ID}/members/${verificado.discord_id}`,
          { headers: { Authorization: `Bot ${DISCORD_TOKEN.trim()}` } }
        );
        if (memberRes.ok) {
          const memberData = await memberRes.json();
          const memberRoleIds = memberData.roles ?? [];
          rolesDelUsuario = rolesData.roles.filter(r =>
            r.discord_role_id && memberRoleIds.includes(String(r.discord_role_id))
          );
        }
      }
    }
  } catch (err) {
    console.error("[/api/dpi/verify] Error obteniendo datos del usuario:", err);
  }

  if (!userAvatarUrl) {
    userAvatarUrl = "https://cdn.discordapp.com/embed/avatars/0.png";
  }

  res.send(verifyHtml(data, rolesDelUsuario, userAvatarUrl));
});

// ─────────────────────────────────────────────────────────────────────────────
// ENDPOINTS: CONSORCIO DE TRANSPORTES (ESTADO PANIENSE)
// ─────────────────────────────────────────────────────────────────────────────

const ROLE_CONSORCIO = "1515829072209510603";
const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;

/**
 * Helper para asignar el rol de Discord mediante la API REST
 */
async function asignarRolDiscord(discordId) {
  if (!DISCORD_BOT_TOKEN || !GUILD_ID) {
    console.error("[Discord] Falta DISCORD_BOT_TOKEN o GUILD_ID en las variables de entorno.");
    return false;
  }

  const url = `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${discordId}/roles/${ROLE_CONSORCIO}`;

  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
        "X-Audit-Log-Reason": "Tarjeta de transporte del Consorcio emitida/renovada automáticamente",
      },
    });

    if (response.ok || response.status === 204) {
      console.log(`[Discord] Rol asignado con éxito al usuario ${discordId}`);
      return true;
    } else {
      const errorData = await response.json().catch(() => ({}));
      console.error(`[Discord API Error] Status: ${response.status}`, errorData);
      return false;
    }
  } catch (err) {
    console.error("[Discord Network Error] No se pudo asignar el rol:", err);
    return false;
  }
}

/**
 * GET /api/transporte/tarjeta
 * Obtiene la tarjeta de transporte del usuario autenticado si existe.
 */
app.get("/api/transporte/tarjeta", requireAuth, async (req, res) => {
  try {
    const discordId = req.user.id;

    const { data: tarjeta, error } = await supabase
      .from("consorcio_tarjetas")
      .select("*")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (error) {
      console.error("Error al obtener tarjeta de transporte:", error);
      return res.status(500).json({ error: "Error en la base de datos al buscar tu tarjeta." });
    }

    return res.json({ tarjeta });
  } catch (err) {
    console.error("[GET /api/transporte/tarjeta]", err);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

/**
 * POST /api/transporte/tarjeta/solicitar
 * Crea una tarjeta vinculando automáticamente los datos del DPI del usuario de Supabase.
 */
app.post("/api/transporte/tarjeta/solicitar", requireAuth, async (req, res) => {
  try {
    const discordId = req.user.id;

    const { data: tarjetaExistente } = await supabase
      .from("consorcio_tarjetas")
      .select("id")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (tarjetaExistente) {
      return res.status(400).json({ error: "Ya tienes una tarjeta de transporte vinculada a tu cuenta." });
    }

    const { data: verificado, error: vErr } = await supabase
      .from("verificados")
      .select("dpi")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (vErr || !verificado?.dpi) {
      return res.status(403).json({ error: "Debes tener un DPI verificado para solicitar la tarjeta de transporte." });
    }

    const { data: dpiData, error: dpiErr } = await supabase
      .from("dpis")
      .select("dpi_number, nombre, apellidos, region")
      .eq("dpi_number", verificado.dpi)
      .maybeSingle();

    if (dpiErr || !dpiData) {
      return res.status(404).json({ error: "No se encontraron los datos de tu DPI oficial en el sistema." });
    }

    const { data: nuevaTarjeta, error: insertErr } = await supabase
      .from("consorcio_tarjetas")
      .insert({
        dpi: dpiData.dpi_number,
        nombre: dpiData.nombre,
        apellidos: dpiData.apellidos,
        region: dpiData.region,
        discord_id: discordId
      })
      .select()
      .single();

    if (insertErr) {
      console.error("Error al insertar tarjeta:", insertErr);
      if (insertErr.message.includes("consorcio_tarjetas_region_check")) {
        return res.status(400).json({ error: "Tu región de DPI no está autorizada por el Consorcio del Pan." });
      }
      return res.status(500).json({ error: "No se ha podido emitir la tarjeta. Inténtalo de nuevo en unos minutos." });
    }

    const rolAsignado = await asignarRolDiscord(discordId);

    let mensajeExito = "¡Tarjeta de transporte emitida con éxito!";
    if (!rolAsignado) {
      mensajeExito += " Nota: La tarjeta se creó pero hubo un problema al asignarte el rol en Discord, contacta con soporte.";
    }

    return res.json({
      success: true,
      message: mensajeExito,
      tarjeta: nuevaTarjeta
    });

  } catch (err) {
    console.error("[POST /api/transporte/tarjeta/solicitar]", err);
    return res.status(500).json({ error: "Error interno al procesar la solicitud." });
  }
});

/**
 * POST /api/transporte/tarjeta/renovar
 * Extiende la validez de la tarjeta por 1 año más e incrementa el contador de renovaciones.
 */
/**
 * GET /api/transporte/verificar/:numero
 * Página pública que abre el QR de la tarjeta (Cartera y Consorcio): confirma si
 * la tarjeta existe y está en vigor. Solo muestra el nombre con la inicial del
 * apellido para no exponer datos de quien no la enseña.
 */
function tarjetaVerificacionHtml(t) {
  const fecha = d => d ? new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" }) : "—";
  const vigente = t && t.activa && (!t.caduca_at || new Date(t.caduca_at) > new Date());
  const estado = !t ? ["No encontrada", "No existe ninguna tarjeta con ese número.", "#9b1c31", "✕"]
    : vigente ? ["Tarjeta válida", "Tarjeta de transporte en vigor del Consorcio de Transportes.", "#1f7a3f", "✓"]
    : ["Tarjeta no válida", t.activa ? "La tarjeta está caducada." : "La tarjeta está desactivada.", "#9b5b00", "!"];
  const filas = t ? [
    ["Número", t.numero_tarjeta], ["Titular", `${t.nombre || ""} ${(t.apellidos || "").trim().charAt(0)}${t.apellidos ? "." : ""}`.trim()],
    ["Región", t.region || "—"], ["Emitida", fecha(t.emitida_at)], ["Válida hasta", fecha(t.caduca_at)],
  ] : [];
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escHtml(estado[0])} · Consorcio de Transportes</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f0fa;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#2b1d33;padding:18px;box-sizing:border-box}
.c{width:min(100%,420px);background:#fff;border-radius:24px;box-shadow:0 18px 50px rgba(60,20,70,.14);overflow:hidden}
.h{display:flex;align-items:center;gap:12px;padding:18px 20px;border-bottom:1px solid #eee3f1}.h img{width:44px;height:44px;object-fit:contain}
.h small{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#7b6582}.h strong{font-size:15px}
.e{padding:22px 20px 8px;text-align:center}.i{width:60px;height:60px;border-radius:50%;display:grid;place-items:center;margin:0 auto 10px;color:#fff;font-size:30px;font-weight:800;background:${estado[2]}}
.e h1{margin:0 0 6px;font-size:22px;color:${estado[2]}}.e p{margin:0;color:#6d5a72;font-size:14px}
dl{margin:16px 20px 20px;display:grid;grid-template-columns:auto 1fr;gap:8px 14px;font-size:14px}dt{color:#7b6582}dd{margin:0;font-weight:650;text-align:right}
.f{padding:12px 20px 16px;font-size:11.5px;color:#8a7790;text-align:center;border-top:1px solid #eee3f1}</style></head>
<body><main class="c"><div class="h"><img src="/CONSORCIO/consorcio-128.png" alt=""><div><small>Estado Paniense</small><strong>Consorcio de Transportes</strong></div></div>
<div class="e"><div class="i">${estado[3]}</div><h1>${escHtml(estado[0])}</h1><p>${escHtml(estado[1])}</p></div>
${filas.length ? `<dl>${filas.map(([k, v]) => `<dt>${escHtml(k)}</dt><dd>${escHtml(v)}</dd>`).join("")}</dl>` : ""}
<div class="f">Comprobado el ${escHtml(new Date().toLocaleString("es-ES", { timeZone: "Europe/Madrid" }))} · Documento del Estado Paniense (comunidad de Discord)</div></main></body></html>`;
}

app.get("/api/transporte/verificar/:numero", async (req, res) => {
  const numero = String(req.params.numero || "").trim().toUpperCase();
  res.set("Cache-Control", "no-store");
  if (!/^CTPAN-\d{1,12}$/.test(numero)) return res.status(404).send(tarjetaVerificacionHtml(null));
  try {
    const { data, error } = await supabase.from("consorcio_tarjetas")
      .select("numero_tarjeta, nombre, apellidos, region, emitida_at, caduca_at, activa")
      .eq("numero_tarjeta", numero).maybeSingle();
    if (error) throw error;
    return res.status(data ? 200 : 404).send(tarjetaVerificacionHtml(data));
  } catch (err) {
    console.error("[/api/transporte/verificar]", err);
    return res.status(500).send("Error interno.");
  }
});

app.post("/api/transporte/tarjeta/renovar", requireAuth, async (req, res) => {
  try {
    const discordId = req.user.id;

    const { data: tarjeta, error: findErr } = await supabase
      .from("consorcio_tarjetas")
      .select("id, renovaciones, caduca_at")
      .eq("discord_id", discordId)
      .maybeSingle();

    if (findErr || !tarjeta) {
      return res.status(404).json({ error: "No dispones de ninguna tarjeta que renovar." });
    }

    const nuevaCaducidad = new Date();
    nuevaCaducidad.setFullYear(nuevaCaducidad.getFullYear() + 1);

    const { data: tarjetaRenovada, error: updateErr } = await supabase
      .from("consorcio_tarjetas")
      .update({
        activa: true,
        renovaciones: tarjeta.renovaciones + 1,
        ultima_renovacion: new Date().toISOString(),
        caduca_at: nuevaCaducidad.toISOString()
      })
      .eq("discord_id", discordId)
      .select()
      .single();

    if (updateErr) {
      console.error("Error al renovar tarjeta:", updateErr);
      return res.status(400).json({ error: "Error al actualizar la vigencia de la tarjeta." });
    }

    await asignarRolDiscord(discordId);

    return res.json({ success: true, message: "Tarjeta renovada por 1 año adicional.", tarjeta: tarjetaRenovada });

  } catch (err) {
    console.error("[POST /api/transporte/tarjeta/renovar]", err);
    return res.status(500).json({ error: "Error interno al procesar la renovación." });
  }
});

// ── ENDPOINT PARA PUBLICAR NOTICIAS (MESA DE REDACCIÓN) ───────────────────────
app.post("/api/news", requireAuth, async (req, res) => {
  try {
    const { id, type, category, title, summary, time_label, img_url } = req.body ?? {};

    if (!id || !type || !category || !title || !time_label || !img_url) {
      return res.status(400).json({ error: "Por favor, rellena todos los campos obligatorios." });
    }

    const { data, error } = await supabase
      .from("tvp_news")
      .insert({
        id: id.trim().toLowerCase(),
        type,
        category: category.trim().toUpperCase(),
        title: title.trim(),
        summary: type === "main" ? summary?.trim() : null,
        time_label: time_label.trim(),
        img_url: img_url.trim()
      })
      .select()
      .maybeSingle();

    if (error) {
      console.error("Error de Supabase al insertar noticia:", error);
      return res.status(500).json({ error: "No se ha podido guardar la noticia. Revisa los campos e inténtalo de nuevo." });
    }

    return res.json({ success: true, message: "¡Noticia publicada con éxito!", data });

  } catch (err) {
    console.error("[/api/news] Error catastrófico:", err);
    return res.status(500).json({ error: "Error interno del servidor al procesar la noticia." });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ENDPOINTS DE SISTEMA ELECTORAL (INTEGRACIÓN CON ELECTORAL.PY)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/electoral/procesos
 * Lista todos los procesos electorales activos/abiertos.
 */
app.get("/api/electoral/procesos", async (req, res) => {
  try {
    const { estado, tipo } = req.query;
    let query = supabase.from("electa_procesos_electorales").select("*").eq("guild_id", GUILD_ID);

    if (estado) {
      query = query.eq("estado", estado);
    } else {
      query = query.eq("estado", "abierto");
    }

    if (tipo) {
      query = query.eq("tipo", tipo);
    }

    const { data: procesos, error } = await query.order("fecha_inicio", { ascending: false });

    if (error) throw error;
    return res.json({ procesos });
  } catch (err) {
    console.error("[GET /api/electoral/procesos]", err);
    return res.status(500).json({ error: "Error interno al obtener los procesos electorales." });
  }
});

/**
 * GET /api/electoral/procesos/:id
 * Obtiene los detalles de un proceso electoral concreto con sus candidaturas.
 */
app.get("/api/electoral/procesos/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { data: proceso, error: pErr } = await supabase
      .from("electa_procesos_electorales")
      .select("*")
      .eq("id", id)
      .eq("guild_id", GUILD_ID)
      .maybeSingle();

    if (pErr || !proceso) {
      return res.status(404).json({ error: "Proceso electoral no encontrado." });
    }

    const { data: candidaturas, error: cErr } = await supabase
      .from("electa_candidaturas")
      .select("*")
      .eq("proceso_id", id);

    if (cErr) throw cErr;

    return res.json({ proceso, candidaturas: candidaturas || [] });
  } catch (err) {
    console.error("[GET /api/electoral/procesos/:id]", err);
    return res.status(500).json({ error: "Error interno al obtener detalle del proceso." });
  }
});

/**
 * POST /api/electoral/votar
 * Permite emitir un voto web sincronizado con la tabla `electa_votos`.
 */
// ── CENSO ELECTORAL (mismas reglas que el bot Electoral v4.5) ─────────────────
// Solo vota quien tiene el rol de DPI verificado y exactamente un rol regional,
// comprobado en vivo contra Discord. La urna la valida electa_emitir_voto_seguro.
const ELECTA_ROLE_DPI = process.env.ELECTORAL_ROLE_DPI || "1559527104339517460";
// Roles regionales del servidor 1559527103420965016 (ver data/roles.json).
// Se pueden sustituir con ELECTORAL_REGION_ROLES_JSON='{"BAGUETTE":"…",…}'.
const ELECTA_REGION_ROLES = (() => {
  const base = {
    BAGUETTE: "1559527104339517466",
    PIMBO: "1559527104339517465",
    PRETZEL: "1559527104339517464",
    CROISSANT: "1559527104339517463",
    SINGLUTEN: "1559527104339517462",
    PANPLANO: "1559527104339517461",
  };
  try {
    const extra = JSON.parse(process.env.ELECTORAL_REGION_ROLES_JSON || "null");
    if (extra && Object.keys(base).every(k => /^\d{15,22}$/.test(String(extra[k] ?? "")))) {
      return Object.fromEntries(Object.keys(base).map(k => [k, String(extra[k])]));
    }
  } catch { /* JSON inválido: se usan los roles por defecto */ }
  return base;
})();
const ELECTA_BOT_TOKEN = (process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN || "").trim();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function censoElectoral(discordId) {
  if (!ELECTA_BOT_TOKEN || !GUILD_ID) throw new Error("Falta DISCORD_TOKEN o GUILD_ID");
  const r = await fetch(`${DISCORD_API}/guilds/${GUILD_ID}/members/${discordId}`, {
    headers: { Authorization: `Bot ${ELECTA_BOT_TOKEN}` },
  });
  if (r.status === 404) {
    return { enServidor: false, dpi: false, region: null, error: "No formas parte del servidor de Discord." };
  }
  if (!r.ok) throw new Error(`Discord respondió ${r.status}`);
  const member = await r.json();
  const roles = new Set((member.roles ?? []).map(String));
  const dpi = roles.has(String(ELECTA_ROLE_DPI));
  const regiones = Object.entries(ELECTA_REGION_ROLES).filter(([, rid]) => roles.has(rid)).map(([k]) => k);
  let error = null;
  if (!dpi) error = "Necesitas el rol de DPI verificado para votar.";
  else if (regiones.length === 0) error = "No tienes asignado un rol regional. Solicita la corrección del censo.";
  else if (regiones.length > 1) error = "Tienes más de un rol regional. Debe corregirse antes de votar.";
  return { enServidor: true, dpi, region: regiones.length === 1 ? regiones[0] : null, error };
}

/**
 * GET /api/electoral/censo
 * Estado del elector: DPI verificado y circunscripción según sus roles de Discord.
 */
app.get("/api/electoral/censo", requireAuth, async (req, res) => {
  try {
    return res.json(await censoElectoral(req.user.id));
  } catch (err) {
    console.error("[GET /api/electoral/censo]", err);
    return res.status(503).json({ error: "No se pudo comprobar tu censo en Discord. Inténtalo en unos minutos." });
  }
});

/**
 * POST /api/electoral/votar
 * Voto web con las mismas garantías que el bot: DPI y región en vivo + RPC atómico.
 */
app.post("/api/electoral/votar", requireAuth, async (req, res) => {
  try {
    const voterId = String(req.user.id);
    const { proceso_id, opcion } = req.body ?? {};

    if (typeof proceso_id !== "string" || !UUID_RE.test(proceso_id) || typeof opcion !== "string" || !opcion || opcion.length > 64) {
      return res.status(400).json({ error: "Parámetros de votación no válidos." });
    }

    const { data: proceso, error: pErr } = await supabase
      .from("electa_procesos_electorales")
      .select("estado, tipo, guild_id, region_id")
      .eq("id", proceso_id)
      .maybeSingle();

    if (pErr) throw pErr;
    if (!proceso || String(proceso.guild_id) !== String(GUILD_ID)) {
      return res.status(404).json({ error: "Proceso electoral no encontrado." });
    }
    if (proceso.estado !== "abierto") {
      return res.status(409).json({ error: "Esta urna ya no está abierta." });
    }

    let censo;
    try {
      censo = await censoElectoral(voterId);
    } catch (err) {
      console.error("[POST /api/electoral/votar] censo:", err);
      return res.status(503).json({ error: "No se pudo comprobar tu censo en Discord. Inténtalo en unos minutos." });
    }
    if (!censo.dpi) {
      return res.status(403).json({ error: censo.error || "Necesitas el rol de DPI verificado para votar." });
    }
    const esReferendum = proceso.tipo === "referendum";
    if (!esReferendum && !censo.region) {
      return res.status(403).json({ error: censo.error || "Tu circunscripción no es válida." });
    }
    if (proceso.tipo === "regionales" && proceso.region_id !== censo.region) {
      return res.status(403).json({ error: "Esta elección no corresponde a tu región." });
    }

    const { data: ok, error: rpcErr } = await supabase.rpc("electa_emitir_voto_seguro", {
      p_proceso_id: proceso_id,
      p_voter_id: voterId,
      p_opcion: opcion,
      p_region_id: esReferendum ? null : censo.region,
    });

    if (rpcErr) {
      const msg = String(rpcErr.message || "");
      if (rpcErr.code === "23505" || /duplicate|unique/i.test(msg)) {
        return res.status(409).json({ error: "Ya has emitido tu voto en este proceso." });
      }
      if (rpcErr.code === "P0001") return res.status(409).json({ error: "Esta urna ya no está abierta." });
      if (rpcErr.code === "22023") {
        const textos = {
          "Candidatura de otra circunscripcion": "Esa candidatura no corresponde a tu circunscripción.",
          "Candidatura no valida": "Esa candidatura no es válida.",
          "Opcion invalida": "Opción no válida.",
        };
        return res.status(400).json({ error: textos[msg] || "El voto no es válido para esta urna." });
      }
      throw rpcErr;
    }
    if (ok !== true) throw new Error("La base de datos no confirmó el voto");

    return res.json({ success: true, message: "¡Voto registrado con éxito!" });
  } catch (err) {
    console.error("[POST /api/electoral/votar]", err);
    return res.status(500).json({ error: "Error interno al procesar el voto." });
  }
});

/**
 * GET /api/electoral/resultados
 * Últimos procesos finalizados con su resultado oficial.
 */
app.get("/api/electoral/resultados", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("electa_procesos_electorales")
      .select("id, titulo, descripcion, tipo, estado, region_id, fecha_inicio, fecha_fin, resultado")
      .eq("guild_id", GUILD_ID)
      .eq("estado", "finalizado")
      .order("fecha_inicio", { ascending: false })
      .limit(20);
    if (error) throw error;
    return res.json(data || []);
  } catch (err) {
    console.error("[GET /api/electoral/resultados]", err);
    return res.status(500).json({ error: "Error al obtener los resultados." });
  }
});

/**
 * GET /api/electoral/partidos
 * Lista de partidos políticos activos en el sistema.
 */
app.get("/api/electoral/partidos", async (req, res) => {
  try {
    const { data: partidos, error } = await supabase
      .from("electa_partidos")
      .select("*")
      .eq("guild_id", GUILD_ID)
      .eq("activo", true);

    if (error) throw error;
    return res.json({ partidos: partidos || [] });
  } catch (err) {
    console.error("[GET /api/electoral/partidos]", err);
    return res.status(500).json({ error: "Error interno al obtener los partidos." });
  }
});

/**
 * GET /api/electoral/partidos/:siglas/recaudacion
 * Lo que ha ido entrando en la cuenta del partido, día a día (hora de Madrid)
 * y acumulado, para la gráfica de su web. Es público como el total: solo
 * cifras por día, nunca quién ha donado.
 */
const diaMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
app.get("/api/electoral/partidos/:siglas/recaudacion", async (req, res) => {
  try {
    const siglas = String(req.params.siglas || "").toUpperCase();
    if (!/^[A-Z0-9 -]{2,12}$/.test(siglas)) return res.status(404).json({ error: "Partido no encontrado." });
    const { data: partido, error } = await supabase
      .from("electa_partidos").select("id")
      .eq("guild_id", GUILD_ID).eq("siglas", siglas).eq("activo", true).maybeSingle();
    if (error) throw error;
    if (!partido) return res.status(404).json({ error: "Partido no encontrado." });

    const { data: filas, error: e2 } = await supabase
      .from("electa_partido_donaciones").select("al_partido, created_at")
      .eq("partido_id", partido.id).order("created_at", { ascending: true }).limit(20000);
    if (e2) throw e2;

    const porDia = new Map();
    for (const f of filas || []) {
      const d = diaMadrid.format(new Date(f.created_at));
      porDia.set(d, (porDia.get(d) || 0) + Number(f.al_partido || 0));
    }
    // Desde el día antes de la primera donación, y al menos los últimos 30 días.
    const hoy = diaMadrid.format(new Date());
    const restar = (dia, n) => { const t = new Date(`${dia}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };
    const primera = porDia.size ? [...porDia.keys()][0] : hoy;
    let dia = [restar(primera, 1), restar(hoy, 29)].sort()[0];
    const serie = [];
    let total = 0;
    for (let i = 0; dia <= hoy && i < 3700; i++) {
      const entra = porDia.get(dia) || 0;
      total += entra;
      serie.push({ dia, entra, total });
      dia = restar(dia, -1);
    }
    res.set("Cache-Control", "public, max-age=60, s-maxage=60");
    return res.json({ serie, total, donaciones: (filas || []).length });
  } catch (err) {
    console.error("[GET /api/electoral/partidos/:siglas/recaudacion]", err);
    return res.status(500).json({ error: "No se ha podido cargar la evolución de la cuenta." });
  }
});

/**
 * GET /api/electoral/partidos/:siglas
 * Muestra los detalles de un partido específico por sus siglas.
 */
app.get("/api/electoral/partidos/:siglas", async (req, res) => {
  try {
    const siglas = req.params.siglas.toUpperCase();
    const { data: partido, error } = await supabase
      .from("electa_partidos")
      .select("*")
      .eq("guild_id", GUILD_ID)
      .eq("siglas", siglas)
      .eq("activo", true)
      .maybeSingle();

    if (error || !partido) {
      return res.status(404).json({ error: "Partido no encontrado o inactivo." });
    }

    return res.json({ partido });
  } catch (err) {
    console.error("[GET /api/electoral/partidos/:siglas]", err);
    return res.status(500).json({ error: "Error interno al obtener la información del partido." });
  }
});

// ── ENDPOINTS ELECTORALES ADAPTADOS A ELECTA.TSX ───────────────────────────

/**
 * GET /api/electoral/procesos-abiertos
 * Retorna un Array directo de procesos abiertos
 */
app.get("/api/electoral/procesos-abiertos", async (req, res) => {
  try {
    const { data: procesos, error } = await supabase
      .from("electa_procesos_electorales")
      .select("id, titulo, descripcion, tipo, estado, region_id, fecha_inicio, fecha_fin")
      .eq("guild_id", GUILD_ID)
      .eq("estado", "abierto")
      .order("fecha_inicio", { ascending: false });

    if (error) throw error;
    return res.json(procesos || []);
  } catch (err) {
    console.error("[GET /api/electoral/procesos-abiertos]", err);
    return res.status(500).json({ error: "Error al obtener procesos abiertos." });
  }
});

/**
 * GET /api/electoral/comprobar-voto
 * Comprueba si el usuario autenticado ya ha votado en un proceso
 */
app.get("/api/electoral/comprobar-voto", requireAuth, async (req, res) => {
  try {
    const voterId = req.user.id;
    const { proceso_id } = req.query;

    if (!proceso_id) {
      return res.status(400).json({ error: "Falta el parámetro proceso_id" });
    }

    const { data: voto, error } = await supabase
      .from("electa_votos")
      .select("id")
      .eq("proceso_id", proceso_id)
      .eq("voter_id", voterId)
      .maybeSingle();

    if (error) throw error;

    return res.json({ haVotado: !!voto });
  } catch (err) {
    console.error("[GET /api/electoral/comprobar-voto]", err);
    return res.status(500).json({ error: "No se pudo comprobar tu participación." });
  }
});

/**
 * GET /api/electoral/candidaturas
 * Retorna las candidaturas de un proceso en formato Array
 */
app.get("/api/electoral/candidaturas", async (req, res) => {
  try {
    const { proceso_id } = req.query;
    if (typeof proceso_id !== "string" || !UUID_RE.test(proceso_id)) return res.json([]);

    const { data: proceso, error: pErr } = await supabase
      .from("electa_procesos_electorales")
      .select("estado, guild_id")
      .eq("id", proceso_id)
      .maybeSingle();
    if (pErr) throw pErr;
    if (!proceso || String(proceso.guild_id) !== String(GUILD_ID)) return res.json([]);
    // Igual que el bot: ningún recuento parcial hasta que la urna se cierre.
    const publicarVotos = proceso.estado === "finalizado";

    const { data: candidaturas, error } = await supabase
      .from("electa_candidaturas")
      .select("id, proceso_id, partido_id, siglas, candidato_user_id, vicepresidente_user_id, region_id, lema, candidatos, votos_totales, validado")
      .eq("proceso_id", proceso_id);

    if (error) throw error;
    const lista = (candidaturas || [])
      .filter(c => c.validado !== false)
      .map(c => ({ ...c, votos_totales: publicarVotos ? (c.votos_totales || 0) : 0 }));
    if (lista.length === 0) return res.json([]);

    // Datos visuales: partido (nombre, color, logo) y candidatos (nombre, avatar).
    const partidoIds = [...new Set(lista.map(c => c.partido_id).filter(Boolean))];
    const userIds = [...new Set(lista.flatMap(c => [c.candidato_user_id, c.vicepresidente_user_id]).filter(Boolean).map(String))];

    const [partidosRes, usuariosRes] = await Promise.all([
      partidoIds.length
        ? supabase.from("electa_partidos").select("id, nombre, color_hex, logo_url").in("id", partidoIds)
        : Promise.resolve({ data: [] }),
      userIds.length
        ? supabase.from("usuarios").select("discord_id, username, avatar_url").in("discord_id", userIds)
        : Promise.resolve({ data: [] }),
    ]);
    if (partidosRes.error) console.warn("[candidaturas] partidos:", partidosRes.error.message);
    if (usuariosRes.error) console.warn("[candidaturas] usuarios:", usuariosRes.error.message);

    const partidos = new Map((partidosRes.data || []).map(p => [String(p.id), p]));
    const usuarios = new Map((usuariosRes.data || []).map(u => [String(u.discord_id), u]));
    const fotos = await fotosDe(supabase, userIds);
    const persona = (id) => {
      const u = id ? usuarios.get(String(id)) : null;
      return u ? { username: u.username, avatar_url: fotos.get(String(id)) || u.avatar_url } : null;
    };

    return res.json(lista.map(c => {
      const p = partidos.get(String(c.partido_id));
      return {
        ...c,
        partido: p ? { nombre: p.nombre, color_hex: p.color_hex, logo_url: p.logo_url } : null,
        candidato: persona(c.candidato_user_id),
        vicepresidente: persona(c.vicepresidente_user_id),
      };
    }));
  } catch (err) {
    console.error("[GET /api/electoral/candidaturas]", err);
    return res.status(500).json({ error: "Error al obtener candidaturas." });
  }
});

app.get("/health", (_req, res) => res.json({ status: "OK" }));

function escHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function verifyHtml(d, roles = [], avatarUrl = "") {
  if (!d) return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>DPI no encontrado</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;background:#1a0a0a;color:#c0a060;text-align:center}</style></head><body><h2>DPI no encontrado</h2></body></html>`;

  const rolesHtml = roles.length > 0 ? `
    <div class="roles-row">
      ${roles.map(r => {
    const titulo = escHtml(r.nombre);
    if (r.emoji) return `<span class="role-icon" title="${titulo}">${r.emoji}</span>`;
    if (r.imagen) return `<img class="role-icon" src="${escHtml(r.imagen)}" alt="${titulo}" title="${titulo}"/>`;
    return "";
  }).join("")}
    </div>` : "";

  return `<!DOCTYPE html>
<html lang="es"><head>
  <meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Verificación DPI · ${d.dpi_number}</title>
<style>
    @font-face{font-family:'Chillvornia';src:url('/Chillvornia-Regular.otf') format('opentype');font-weight:400;font-style:normal;font-display:swap}
    @font-face{font-family:'RMNeue';src:url('/RMNeueTRIAL-Regular.otf') format('opentype');font-weight:400;font-style:normal;font-display:swap}
    *{box-sizing:border-box;margin:0;padding:0}
    body{background:linear-gradient(135deg, #faf9f5 0%, #f5f2eb 100%);color:#1a1410;font-family:'RMNeue','Playfair Display',serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;letter-spacing:0.3px;-webkit-font-smoothing:antialiased}
    .card{background:#ffffff;border:1px solid #e0dcd3;border-radius:0.75rem;max-width:380px;width:100%;padding:2rem;box-shadow:0 10px 30px rgba(15,50,106,0.08), 0 1px 3px rgba(0,0,0,0.02)}
    .header-logos{display:flex;justify-content:space-between;align-items:center;margin-bottom:1.2rem}
    .badge{display:inline-block;background:#f0ede7;color:#0F326A;font-size:.75rem;font-weight:600;letter-spacing:.12em;padding:.35rem .8rem;border-radius:9999px;text-transform:uppercase}
    .dpi-num{font-size:2.7rem;font-family:'Chillvornia',sans-serif;color:#0F326A;background:#f5f2eb;border:1px solid #e0dcd3;padding:.6rem 1rem;border-radius:.5rem;text-align:center;margin-bottom:1.5rem;line-height:1.1}
    .row{display:flex;justify-content:space-between;padding:.65rem 0;border-bottom:1px solid #e0dcd3;font-size:.92rem;gap:.5rem}
    .row:last-child{border-bottom:none}
    .label{color:#52525b;font-size:.75rem;text-transform:uppercase;letter-spacing:.08em;flex-shrink:0;font-weight:500}
    .val{color:#1a1410;text-align:right;font-weight:600}
    .roles-row{display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:.6rem;margin-top:1.4rem}
    .role-icon{width:1.7rem;height:1.7rem;font-size:1.7rem;line-height:1;display:inline-flex;align-items:center;justify-content:center;object-fit:contain}
    .valid-stamp{margin-top:1.4rem;text-align:center;font-size:.8rem;color:#166534;font-weight:600;letter-spacing:.15em;text-transform:uppercase;background:#f0fdf4;padding:.4rem;border-radius:.375rem}
    .logo{width:56px;height:56px;box-shadow:0 6px 18px rgba(15,50,106,0.08);border-radius:50%;transition:transform 220ms ease}
    .user-avatar{width:64px;height:64px;border-radius:0.5rem;object-fit:cover;border:2px solid #0F326A;box-shadow:0 4px 12px rgba(0,0,0,0.1)}
</style>
  <div class="card">
    <div class="header-logos">
      <img src="/logo.png" class="logo" alt="Logo" onerror="this.style.display='none'"/>
      <img src="${escHtml(avatarUrl)}" class="user-avatar" alt="Foto Ciudadano"/>
    </div>
    <div style="text-align:center; margin-bottom:1rem;"><span class="badge">✓ DPI Verificado</span></div>
    <div class="dpi-num">${d.dpi_number}</div>
    <div class="row"><span class="label">Nombre</span><span class="val">${escHtml(d.nombre)}</span></div>
    <div class="row"><span class="label">Apellidos</span><span class="val">${escHtml(d.apellidos)}</span></div>
    <div class="row"><span class="label">Género</span><span class="val">${escHtml(d.genero)}</span></div>
    <div class="row"><span class="label">Nacimiento</span><span class="val">${escHtml(d.fecha_nac)}</span></div>
    <div class="row"><span class="label">Región</span><span class="val">${escHtml(d.region)}</span></div>
    <div class="row"><span class="label">Expedición</span><span class="val">${escHtml(d.issued_at)}</span></div>
    <div class="row"><span class="label">Válido hasta</span><span class="val">${escHtml(d.valid_until)}</span></div>
    ${rolesHtml}
    <p class="valid-stamp">Documento válido</p>
  </div>
</body></html>`;
}

// ── PROXY DE DISCORD ─────────────────────────────────────────────────────────────

app.get("/api/roles", async (req, res) => {
  try {
    if (!DISCORD_TOKEN) {
      console.error("❌ Error: Falta la variable DISCORD_TOKEN en el archivo .env");
      return res.status(500).json({ error: "Configuración incompleta en el servidor." });
    }

    const allMembers = [];
    let after = "0";

    while (true) {
      const response = await fetch(`${DISCORD_API}/guilds/${GUILD_ID}/members?limit=1000&after=${after}`, {
        headers: { Authorization: `Bot ${DISCORD_TOKEN.trim()}` },
      });

      const page = await response.json();

      if (!response.ok) {
        console.error(`❌ Discord API respondió con código ${response.status}:`, page);
        return res.status(response.status).json(page);
      }

      if (!Array.isArray(page) || page.length === 0) break;
      allMembers.push(...page);
      if (page.length < 1000) break;
      after = page[page.length - 1].user.id;
    }

    console.log(`[/api/roles] Miembros totales obtenidos: ${allMembers.length}`);
    return res.json(allMembers);

  } catch (error) {
    console.error("❌ Error en el proxy /api/roles:", error);
    return res.status(500).json({ error: "Error interno al conectar con Discord." });
  }
});

// ── ERRORES ───────────────────────────────────────────────────────────────────
// Rutas de /api y /auth que no existen: JSON en la API y página de error en el resto.
const quiereJson = req => req.originalUrl.startsWith("/api/") || !req.accepts("html");
app.use(["/api", "/auth"], (req, res) => {
  if (quiereJson(req)) return res.status(404).json({ error: "No encontrado." });
  res.status(404).type("html").send(paginaErrorHtml(404));
});

// Cualquier excepción no capturada: 500 (o el estado del error) sin mostrar detalles internos.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const estado = Number(err?.status || err?.statusCode) >= 400 ? Number(err.status || err.statusCode) : 500;
  console.error(`[error ${estado}] ${req.method} ${req.originalUrl}`, err);
  if (res.headersSent) return;
  if (quiereJson(req)) return res.status(estado).json({ error: estado >= 500 ? "Error interno del servidor." : "Solicitud no válida." });
  res.status(estado).type("html").send(paginaErrorHtml(estado));
});

// ── SERVIR ARCHIVOS ESTÁTICOS Y FALLBACK SPA (Al final de todas las rutas) ──────
if (!process.env.VERCEL) {
  const staticFolder = path.resolve(__dirname, "dist", "public");

  // Servir archivos estáticos del build
  app.use(express.static(staticFolder));

  // App «Carpeta Paniense»: su propia entrada.
  app.get(/^\/app(\/.*)?$/, (req, res) => {
    res.sendFile(path.join(staticFolder, "app.html"));
  });

  // Fallback para SPA (index.html)
  app.get("*", (req, res) => {
    res.sendFile(path.join(staticFolder, "index.html"));
  });
}

export default app;

if (!(process.env.NODE_ENV === "production" && !process.env.LOCAL_RUN)) {
  app.listen(port, () => {
    console.log(`  Server furula en http://localhost:${port}`);
  });
}