/**
 * Datos del Mapa Nacional que vienen de la base de datos.
 *
 * GET /api/mapa/datos      (público, en caché 5 min): solo cifras agregadas por región:
 *                          DPI expedidos, precio del m² en la capital y el reparto de
 *                          escaños de las últimas generales finalizadas en Electa.
 * GET /api/mapa/mi-region  (con sesión): la región en la que está expedido el DPI de
 *                          quien consulta, y nada más.
 * GET /api/mapa/enciclopan?titulo=…  el artículo de Enciclopan con ese título, si existe.
 */

/** Región del mapa a partir del nombre que guardan el bot y Electa. */
const REGIONES = {
  baguette: "baguette",
  pimbo: "pimbo",
  croissant: "croissant",
  pretzel: "pretzel",
  "sin gluten": "sin-gluten",
  "pan plano": "pan-plano-arepa",
  "pan plano arepa": "pan-plano-arepa",
  arepa: "pan-plano-arepa",
};
export function regionDeNombre(texto) {
  const t = String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z ]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (REGIONES[t]) return REGIONES[t];
  // «Pan Plano/Arepa 🫓», «Sin Glúten 🌾»…: la primera clave que encaje.
  for (const [k, v] of Object.entries(REGIONES)) if (t.startsWith(k)) return v;
  return null;
}

/** DPI por región, a partir de las filas { region } de la tabla dpis. */
export function contarPorRegion(filas) {
  const cuenta = {};
  for (const f of filas ?? []) {
    const r = regionDeNombre(f.region);
    if (r) cuenta[r] = (cuenta[r] ?? 0) + 1;
  }
  return cuenta;
}

/**
 * Reparto por región de unas generales, a partir de `resultado.regiones` de Electa:
 * «**Baguette 🥖** (9 esc.): PPP 0, ERP 0, NOX 9».
 */
export function repartoRegional(resultado) {
  const salida = {};
  for (const linea of resultado?.regiones ?? []) {
    const m = /^\s*\*{0,2}(.+?)\*{0,2}\s*\((\d+)\s*esc\.?\)\s*:\s*(.*)$/.exec(
      String(linea),
    );
    if (!m) continue;
    const region = regionDeNombre(m[1]);
    if (!region) continue;
    const reparto = [];
    for (const par of m[3].split(",")) {
      const p = /^\s*(.+?)\s+(\d+)\s*$/.exec(par);
      if (p) reparto.push({ siglas: p[1], escanos: Number(p[2]) });
    }
    reparto.sort(
      (a, b) => b.escanos - a.escanos || a.siglas.localeCompare(b.siglas),
    );
    salida[region] = {
      escanos: Number(m[2]),
      reparto: reparto.filter((x) => x.escanos > 0),
    };
  }
  return salida;
}

const ENCICLOPAN = "https://enciclopan.duckdns.org";
const normalizar = (t) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ]+/gi, " ")
    .trim()
    .toLowerCase();
/** El artículo de Enciclopan cuyo título es exactamente el buscado (sin tildes ni mayúsculas). */
export function articuloExacto(titulo, resultados) {
  const q = normalizar(titulo);
  const a = (Array.isArray(resultados) ? resultados : []).find(
    (r) => r && typeof r.titulo_url === "string" && normalizar(r.titulo) === q,
  );
  return a
    ? {
        titulo: a.titulo,
        url: `${ENCICLOPAN}/wiki/${encodeURIComponent(a.titulo_url)}`,
      }
    : null;
}

export function montarMapa(app, { supabase, guildId, leerSesion }) {
  let cache = { t: 0, datos: null };
  const enciclopan = new Map();

  // Enciclopan no admite peticiones desde otro dominio: se consulta desde aquí.
  app.get("/api/mapa/enciclopan", async (req, res) => {
    const titulo = String(req.query.titulo ?? "")
      .slice(0, 120)
      .trim();
    if (!titulo) return res.status(400).json({ error: "Falta el título." });
    const clave = normalizar(titulo);
    const guardado = enciclopan.get(clave);
    if (guardado && Date.now() - guardado.t < 30 * 60_000) {
      res.set("Cache-Control", "public, max-age=1800");
      return res.json(guardado.r);
    }
    try {
      const ctrl = AbortSignal.timeout(5000);
      const r = await fetch(
        `${ENCICLOPAN}/api/search?q=${encodeURIComponent(titulo)}`,
        { signal: ctrl },
      );
      const lista = r.ok ? await r.json() : [];
      const salida = {
        articulo: articuloExacto(titulo, lista),
        crear: `${ENCICLOPAN}/crear`,
      };
      enciclopan.set(clave, { t: Date.now(), r: salida });
      if (enciclopan.size > 500)
        enciclopan.delete(enciclopan.keys().next().value);
      res.set("Cache-Control", "public, max-age=1800");
      return res.json(salida);
    } catch {
      return res.json({
        articulo: null,
        crear: `${ENCICLOPAN}/crear`,
        sinConexion: true,
      });
    }
  });

  app.get("/api/mapa/datos", async (_req, res) => {
    try {
      if (!cache.datos || Date.now() - cache.t > 5 * 60_000) {
        const [dpis, aire, generales, partidos] = await Promise.all([
          supabase.from("dpis").select("region").limit(20000),
          supabase
            .from("aire_municipios")
            .select("nombre, region, capital, precio_m2"),
          supabase
            .from("electa_procesos_electorales")
            .select("id, titulo, fecha_fin, resultado")
            .eq("guild_id", guildId)
            .eq("tipo", "generales")
            .eq("estado", "finalizado")
            .order("fecha_fin", { ascending: false })
            .limit(1),
          supabase
            .from("electa_partidos")
            .select("siglas, nombre, color_hex")
            .eq("guild_id", guildId),
        ]);
        for (const r of [dpis, aire, generales, partidos])
          if (r.error) throw r.error;

        const regiones = {};
        for (const [id, n] of Object.entries(contarPorRegion(dpis.data)))
          regiones[id] = { dpis: n };
        for (const m of aire.data ?? []) {
          const id = regionDeNombre(m.region);
          if (!id || !m.capital) continue;
          regiones[id] = {
            ...regiones[id],
            precioM2: Number(m.precio_m2) || null,
          };
        }
        let electoral = null;
        const g = generales.data?.[0];
        if (g?.resultado) {
          const colores = Object.fromEntries(
            (partidos.data ?? []).map((p) => [
              p.siglas,
              { color: p.color_hex, nombre: p.nombre },
            ]),
          );
          const totales = Object.entries(g.resultado.escanos ?? {})
            .map(([siglas, escanos]) => ({
              siglas,
              escanos: Number(escanos) || 0,
            }))
            .filter((x) => x.escanos > 0)
            .sort((a, b) => b.escanos - a.escanos);
          electoral = {
            titulo: g.titulo,
            fecha: g.fecha_fin,
            regiones: repartoRegional(g.resultado),
            totales,
            partidos: colores,
          };
        }
        cache = {
          t: Date.now(),
          datos: { regiones, electoral, actualizado: new Date().toISOString() },
        };
      }
      res.set("Cache-Control", "public, max-age=300");
      return res.json(cache.datos);
    } catch (err) {
      console.error("[GET /api/mapa/datos]", err);
      return res
        .status(500)
        .json({ error: "No se pudieron cargar los datos del mapa." });
    }
  });

  app.get("/api/mapa/mi-region", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const usuario = leerSesion(req);
    if (!usuario?.id) return res.json({ sesion: false, region: null });
    try {
      const { data: v } = await supabase
        .from("verificados")
        .select("dpi")
        .eq("discord_id", usuario.id)
        .maybeSingle();
      if (!v?.dpi) return res.json({ sesion: true, region: null });
      const numero = v.dpi.startsWith("DPI - ") ? v.dpi : `DPI - ${v.dpi}`;
      const { data: d } = await supabase
        .from("dpis")
        .select("region")
        .eq("dpi_number", numero)
        .maybeSingle();
      return res.json({ sesion: true, region: regionDeNombre(d?.region) });
    } catch (err) {
      console.error("[GET /api/mapa/mi-region]", err);
      return res.json({ sesion: true, region: null });
    }
  });
}
