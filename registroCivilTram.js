// Registro Civil desde la Sede de Tramitación: el personal puede consultar las
// actas (nacimiento, adopción, matrimonio, divorcio) y descargar los
// certificados de cualquier persona. Cada consulta queda registrada.
import jwt from 'jsonwebtoken';
import { makeCertificate } from './citizenRoutes.js';

const DISCORD_ID = /^\d{15,22}$/;
const NUMERO = /^[A-Za-z0-9._-]{1,128}$/;
const TIPOS = ['nacimiento', 'adopcion', 'matrimonio', 'divorcio'];
export const AUD_TRAMITACION = 'registro-civil-tramitacion';

const ok = ({ data, error }) => { if (error) throw error; return data; };
const appError = (status, message) => Object.assign(new Error(message), { status });
const texto = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null);

/** Lo que se puede contar de un acta sin abrir el PDF. */
function resumenActa(a) {
  const d = a.datos && typeof a.datos === 'object' ? a.datos : {};
  const partes = a.tipo === 'matrimonio' || a.tipo === 'divorcio'
    ? [{ id: a.discord_id_1, nombre: texto(d.nombre_1), dpi: texto(d.dpi_1) }, { id: a.discord_id_2, nombre: texto(d.nombre_2), dpi: texto(d.dpi_2) }]
    : [{ id: a.discord_id_1, nombre: texto(d.nombre_progenitor), dpi: texto(d.dpi_progenitor), papel: 'progenitor' },
       { id: a.discord_id_2, nombre: texto(d.nombre_hijo), dpi: texto(d.dpi_hijo), papel: a.tipo === 'adopcion' ? 'adoptado' : 'inscrito' }];
  return {
    numero: a.numero, tipo: a.tipo, created_at: a.created_at, fecha: texto(d.fecha), region: texto(d.region),
    referencia: texto(d.referencia_matrimonio), emitido_por: a.emitido_por || null,
    partes: partes.map(p => ({ ...p, id: p.id ? String(p.id) : null })),
  };
}

async function anotar(db, tramitadorId, { discordId = null, numero = null, accion }) {
  try { ok(await db.from('registro_civil_consultas').insert({ tramitador_id: String(tramitadorId), discord_id: discordId, numero, accion })); }
  catch (e) { console.error('[registro civil] no se pudo anotar la consulta', e?.message); }
}

export function montarRegistroCivil(router, { db, guildId = process.env.GUILD_ID }) {
  const conGuild = q => (guildId ? q.eq('guild_id', String(guildId)) : q);

  router.get('/registro-civil/:id', async (req, res, next) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!DISCORD_ID.test(id)) throw appError(400, 'Indica un ID de Discord válido.');
      const [ver, actas, matrimonios, hijos, padres] = await Promise.all([
        db.from('verificados').select('dpi,discord_username').eq('discord_id', id).limit(1).then(ok),
        conGuild(db.from('registro_civil_actas').select('numero,tipo,datos,discord_id_1,discord_id_2,emitido_por,created_at')
          .or(`discord_id_1.eq.${id},discord_id_2.eq.${id}`)).order('created_at', { ascending: false }).limit(60).then(ok),
        db.from('matrimonios').select('user_id_1,user_id_2,fecha_boda').or(`user_id_1.eq.${id},user_id_2.eq.${id}`).limit(2).then(ok),
        db.from('hijos').select('id,padre_id,hijo_discord_id,nombre_ficticio,tipo,fecha_registro').eq('padre_id', id).limit(100).then(ok),
        db.from('hijos').select('id,padre_id,hijo_discord_id,tipo,fecha_registro').eq('hijo_discord_id', id).limit(10).then(ok),
      ]);
      const dpi = ver?.[0]?.dpi || null;
      const ficha = dpi ? ok(await db.from('dpis').select('dpi_number,nombre,apellidos,region').eq('dpi_number', dpi).limit(1))?.[0] : null;
      const m = matrimonios?.[0];
      const conyuge = m ? (String(m.user_id_1) === id ? String(m.user_id_2) : String(m.user_id_1)) : null;
      const lista = (actas || []).filter(a => TIPOS.includes(a.tipo)).map(resumenActa);
      const ids = [id, conyuge, ...(hijos || []).map(h => h.hijo_discord_id), ...(padres || []).map(h => h.padre_id), ...lista.flatMap(a => a.partes.map(p => p.id))]
        .filter(x => x && DISCORD_ID.test(String(x))).map(String);
      const usuarios = ids.length ? ok(await db.from('usuarios').select('discord_id,username').in('discord_id', [...new Set(ids)])) || [] : [];
      const nombre = new Map(usuarios.map(u => [String(u.discord_id), u.username]));
      const quien = x => (x ? { id: String(x), usuario: nombre.get(String(x)) || null } : null);

      await anotar(db, req.tramitador.id, { discordId: id, accion: 'consulta' });
      res.set('Cache-Control', 'private, no-store');
      res.json({
        persona: {
          id, usuario: nombre.get(id) || ver?.[0]?.discord_username || null,
          nombre: ficha ? `${ficha.nombre} ${ficha.apellidos}`.trim() : null, dpi: ficha?.dpi_number || null, region: ficha?.region || null,
        },
        matrimonio: conyuge ? { conyuge: quien(conyuge), fecha: m.fecha_boda || null } : null,
        hijos: (hijos || []).map(h => ({ ...(h.hijo_discord_id ? quien(h.hijo_discord_id) : { id: null, usuario: null }),
          nombre: h.nombre_ficticio || null, tipo: h.tipo === 'creado' ? 'creado' : 'adoptivo', fecha: h.fecha_registro || null })),
        progenitores: (padres || []).map(h => ({ ...quien(h.padre_id), tipo: h.tipo === 'creado' ? 'creado' : 'adoptivo', fecha: h.fecha_registro || null })),
        actas: lista.map(a => ({ ...a, partes: a.partes.map(p => ({ ...p, usuario: p.id ? nombre.get(p.id) || null : null })) })),
      });
    } catch (e) { next(e); }
  });

  router.get('/registro-civil/actas/:numero/pdf', async (req, res, next) => {
    try {
      const numero = String(req.params.numero || '');
      if (!NUMERO.test(numero)) throw appError(400, 'Número de acta no válido.');
      const acta = ok(await conGuild(db.from('registro_civil_actas').select('numero,tipo,datos').eq('numero', numero)).limit(1))?.[0];
      if (!acta || !TIPOS.includes(acta.tipo)) throw appError(404, 'No existe esa acta.');
      await anotar(db, req.tramitador.id, { numero, accion: 'certificado' });
      res.set('Cache-Control', 'private, no-store');
      if (process.env.VERCEL) {
        // El PDF lo genera la función Python. Le pasamos un permiso firmado, de un
        // minuto, para este tramitador y esta acta; ella comprueba además la sesión.
        if (!process.env.JWT_SECRET) throw appError(503, 'Falta JWT_SECRET en el servidor.');
        const t = jwt.sign({ numero, sub: String(req.tramitador.id) }, process.env.JWT_SECRET, { audience: AUD_TRAMITACION, expiresIn: 60, algorithm: 'HS256' });
        return res.redirect(302, `/api/registro_certificado?${new URLSearchParams({ numero, t })}`);
      }
      const pdf = await makeCertificate(acta.tipo, acta.datos);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="RegistroCivil_${acta.tipo}_${numero}.pdf"`);
      res.send(pdf);
    } catch (e) { next(e); }
  });
}
