/**
 * Aiяǝ · fase III. Se monta dentro del router de /api/citizen (sesión y DPI
 * verificado ya comprobados, req.citizenId es un ciudadano válido).
 *
 *   /aire/banco/*   Cuenta con IBAN, tarjeta de débito y BuckMe. El dinero es
 *                   users_economy.bank; cada envío pasa por la función SQL
 *                   aire_transferir (bloqueos, límites y apunte).
 *   /aire/carnet/*  Examen del permiso B y el carnet.
 *   /aire/fotos     Foto de perfil y de documentos (con registro).
 *
 * Toda operación con dinero exige el PIN (4–6 cifras) o una passkey
 * (Face ID / huella) verificada aquí con WebAuthn.
 */
import { createHmac, randomBytes, randomInt, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { raw } from 'express';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { notificar } from './push.js';
import { buscarPersonas } from './buscarPersonas.js';
import { apuntarDinero } from './aireWhatup.js';
import { montarBancoPlus } from './aireBancoPlus.js';
import { montarMultas } from './aireMultas.js';
import { montarDonaciones } from './aireDonaciones.js';
import {
  ACIERTOS_PARA_APROBAR, AÑOS_VALIDEZ_CARNET, PREGUNTAS_CARNET, PREGUNTAS_POR_EXAMEN,
} from './aireExamen.js';

const scrypt = promisify(scryptCb);
const DISCORD_ID = /^\d{15,22}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const LIMITES = { envio: 200_000, dia: 1_000_000, mes: 2_000_000 };
const ENTIDAD_LPB = '2046';          // código de entidad (inventado) de LPB
const PREFIJO_TARJETA = '9420';      // 9 = uso nacional: no es ninguna red real
const INTENTOS_PIN = 5;
const BLOQUEO_MIN = 15;
const FOTO_BUCKET = 'aire-fotos';

// Etiquetas de los movimientos que no son BuckMe.
const CAIXA = { nfc_payment: 'Pago con móvil · CaixaPan', transfer: 'Transferencia · CaixaPan', invoice: 'Factura · CaixaPan', invoice_payment: 'Factura · CaixaPan' };
const JUEGOS = { deportes: 'Apuestas deportivas', blackjack: 'Blackjack', roulette: 'Ruleta', slots: 'Tragaperras', krule: 'K-Rule', coin: 'Cara o cruz', dice: 'Dados', bingo: 'Bingo' };
const MOTIVO_EFECTIVO = {
  deposito: ['efectivo', 'Ingreso en el banco'], retirada: ['efectivo', 'Retirada del banco'],
  trabajo: ['trabajo', 'Trabajo'], robo: ['robo', 'Robo'], crimen: ['robo', 'Crimen'], pluriempleo: ['trabajo', 'Pluriempleo'],
  cobro_rol: ['trabajo', 'Cobro de rol'], tienda: ['tienda', 'Compra en tienda'],
};
export function etiquetaBetpan(motivo) {
  const p = String(motivo || '').split(':');
  if (p[0] !== 'betpan') return 'BetPan';
  const sala = p[1] === 'sala';
  const juego = JUEGOS[sala ? p[2] : p[1]];
  const fin = p[p.length - 1];
  const que = fin === 'apuesta' ? 'apuesta' : fin === 'reembolso' ? 'reembolso' : fin.startsWith('premio') ? 'premio' : null;
  return ['BetPan', juego || (sala ? 'Sala' : null), que].filter(Boolean).join(' · ');
}
const CAMBIOS_FOTO_DIA = 10;

// ── Utilidades puras (exportadas para las pruebas) ──────────────────────────
const letraANumero = s => s.replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
function mod97(digitos) {
  let r = 0;
  for (const ch of digitos) r = (r * 10 + Number(ch)) % 97;
  return r;
}
/** IBAN paniense: PN + 2 de control + entidad (4) + cuenta (16). */
export function crearIban(cuenta16, entidad = ENTIDAD_LPB) {
  const bban = `${entidad}${cuenta16}`;
  const control = 98 - mod97(letraANumero(`${bban}PN00`));
  return `PN${String(control).padStart(2, '0')}${bban}`;
}
export function ibanValido(iban) {
  const s = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^PN\d{22}$/.test(s)) return false;
  return mod97(letraANumero(`${s.slice(4)}${s.slice(0, 4)}`)) === 1;
}
export const limpiarIban = iban => String(iban || '').replace(/\s+/g, '').toUpperCase();
export function luhnValido(num) {
  let suma = 0;
  [...String(num)].reverse().forEach((d, i) => {
    let n = Number(d);
    if (i % 2) { n *= 2; if (n > 9) n -= 9; }
    suma += n;
  });
  return suma % 10 === 0;
}
export function crearTarjeta() {
  let base = PREFIJO_TARJETA;
  while (base.length < 15) base += randomInt(10);
  for (let d = 0; d < 10; d++) if (luhnValido(base + d)) return base + d;
  throw new Error('luhn');
}
export function pinValido(pin) {
  const s = String(pin ?? '');
  if (!/^\d{4,6}$/.test(s)) return false;
  if (/^(\d)\1+$/.test(s)) return false;                         // 0000, 111111…
  const asc = '0123456789', desc = '9876543210';
  return !asc.includes(s) && !desc.includes(s);                    // 1234, 654321…
}
async function hashPin(pin) {
  const sal = randomBytes(16);
  const h = await scrypt(String(pin), sal, 32);
  return `scrypt$${sal.toString('base64url')}$${Buffer.from(h).toString('base64url')}`;
}
async function pinCorrecto(pin, guardado) {
  const [alg, sal, hash] = String(guardado || '').split('$');
  if (alg !== 'scrypt' || !sal || !hash) return false;
  const h = Buffer.from(await scrypt(String(pin), Buffer.from(sal, 'base64url'), 32));
  const esperado = Buffer.from(hash, 'base64url');
  return h.length === esperado.length && timingSafeEqual(h, esperado);
}

// Fichas firmadas (retos de passkey y QR de cobro). No se guardan en BD.
const secreto = () => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('Falta JWT_SECRET');
  return `aire:${s}`;
};
const firmar = cuerpo => createHmac('sha256', secreto()).update(cuerpo).digest().subarray(0, 18).toString('base64url');
function crearFicha(datos, segundos) {
  const cuerpo = Buffer.from(JSON.stringify({ ...datos, e: Math.floor(Date.now() / 1000) + segundos })).toString('base64url');
  return `${cuerpo}.${firmar(cuerpo)}`;
}
function leerFicha(ficha) {
  const [cuerpo, f] = String(ficha || '').split('.');
  if (!cuerpo || !f || cuerpo.length > 1500) return null;
  const a = Buffer.from(firmar(cuerpo)), b = Buffer.from(f);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
    return d && typeof d === 'object' && d.e * 1000 > Date.now() ? d : null;
  } catch { return null; }
}

const importeValido = v => Number.isSafeInteger(v) && v >= 1 && v <= LIMITES.envio;
const concepto = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) : '') || null;
const ERRORES_SQL = {
  LIMITE_ENVIO: [400, `El máximo por envío es de ${LIMITES.envio.toLocaleString('es-ES')} Ᵽ.`],
  LIMITE_DIA: [409, `Superarías el límite diario de ${LIMITES.dia.toLocaleString('es-ES')} Ᵽ.`],
  LIMITE_MES: [409, `Superarías el límite mensual de ${LIMITES.mes.toLocaleString('es-ES')} Ᵽ.`],
  SALDO_INSUFICIENTE: [409, 'No tienes saldo suficiente en el banco.'],
  MISMO_USUARIO: [400, 'No puedes enviarte dinero a ti mismo.'],
  DESTINO_NO_EXISTE: [404, 'El destinatario no tiene cuenta en la economía del Estado.'],
  SIN_CUENTA: [409, 'Aún no tienes cuenta en la economía del Estado. Usa el bot primero.'],
  SOLICITUD: [409, 'Esa solicitud ya no está pendiente.'],
};

export function montarAire(router, { supabaseAdmin: db, appError, requireResult }) {
  const origen = req => `${req.protocol}://${req.get('host')}`;
  const rpID = req => String(req.get('host') || '').split(':')[0];

  // Personas: solo usuario y avatar (nunca nombre real, DPI ni dinero).
  async function personas(ids) {
    const unicos = [...new Set(ids.filter(id => DISCORD_ID.test(String(id))))];
    if (!unicos.length) return new Map();
    const filas = requireResult(await db.from('usuarios').select('discord_id,username,avatar_url').in('discord_id', unicos)) || [];
    const fotos = requireResult(await db.from('aire_fotos').select('discord_id,perfil_url').in('discord_id', unicos)) || [];
    const foto = new Map(fotos.map(f => [String(f.discord_id), f.perfil_url]));
    return new Map(filas.map(p => [String(p.discord_id), {
      id: String(p.discord_id), usuario: p.username, avatar: foto.get(String(p.discord_id)) || p.avatar_url || null,
    }]));
  }
  async function verificado(id) {
    const v = requireResult(await db.from('verificados').select('dpi').eq('discord_id', id).limit(1));
    if (!v?.[0]?.dpi) return false;
    const d = requireResult(await db.from('dpis').select('dpi_number').eq('dpi_number', v[0].dpi).limit(1));
    return !!d?.length;
  }
  async function titular(id) {
    const v = requireResult(await db.from('verificados').select('dpi').eq('discord_id', id).limit(1));
    if (!v?.[0]?.dpi) return null;
    const d = requireResult(await db.from('dpis').select('dpi_number,nombre,apellidos').eq('dpi_number', v[0].dpi).limit(1));
    return d?.[0] || null;
  }
  async function cuentaDe(id) {
    const c = requireResult(await db.from('aire_cuentas').select('*').eq('discord_id', id).limit(1));
    return c?.[0] || null;
  }
  async function exigirCuenta(id) {
    const c = await cuentaDe(id);
    if (!c) throw appError(409, 'Primero abre tu cuenta en Aiяǝ.');
    return c;
  }
  async function usado(id) {
    const ahora = new Date();
    const madrid = new Date(ahora.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
    const desfase = ahora.getTime() - madrid.getTime();
    const hoy = new Date(madrid.getFullYear(), madrid.getMonth(), madrid.getDate()).getTime() + desfase;
    const mes0 = new Date(madrid.getFullYear(), madrid.getMonth(), 1).getTime() + desfase;
    const filas = requireResult(await db.from('aire_movimientos').select('importe,created_at')
      .eq('emisor', id).gte('created_at', new Date(mes0).toISOString())) || [];
    let dia = 0, mes = 0;
    for (const f of filas) { mes += Number(f.importe); if (new Date(f.created_at).getTime() >= hoy) dia += Number(f.importe); }
    return { dia, mes };
  }

  // ── Autorización: PIN o passkey ─────────────────────────────────────────
  async function autorizar(req, cuenta) {
    const { pin, passkey } = req.body || {};
    if (cuenta.bloqueada_hasta && new Date(cuenta.bloqueada_hasta) > new Date()) {
      const min = Math.ceil((new Date(cuenta.bloqueada_hasta) - Date.now()) / 60000);
      throw appError(423, `Has fallado el PIN demasiadas veces. Prueba dentro de ${min} min.`);
    }
    if (passkey && typeof passkey === 'object') return verificarPasskey(req, cuenta, passkey);
    if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) throw appError(401, 'Introduce tu PIN.');
    if (await pinCorrecto(pin, cuenta.pin_hash)) {
      if (cuenta.pin_fallos) await db.from('aire_cuentas').update({ pin_fallos: 0, bloqueada_hasta: null }).eq('discord_id', cuenta.discord_id);
      return true;
    }
    const fallos = (cuenta.pin_fallos || 0) + 1;
    const bloquear = fallos >= INTENTOS_PIN;
    await db.from('aire_cuentas').update({
      pin_fallos: bloquear ? 0 : fallos,
      bloqueada_hasta: bloquear ? new Date(Date.now() + BLOQUEO_MIN * 60000).toISOString() : null,
    }).eq('discord_id', cuenta.discord_id);
    throw appError(bloquear ? 423 : 401, bloquear
      ? `PIN incorrecto. Cuenta bloqueada ${BLOQUEO_MIN} min.`
      : `PIN incorrecto. Te quedan ${INTENTOS_PIN - fallos} intentos.`);
  }
  async function verificarPasskey(req, cuenta, { ficha, respuesta }) {
    const d = leerFicha(ficha);
    if (!d || d.t !== 'auth' || d.u !== cuenta.discord_id || typeof d.r !== 'string') throw appError(401, 'La verificación ha caducado. Vuelve a intentarlo.');
    const credId = String(respuesta?.id || '');
    const fila = requireResult(await db.from('aire_passkeys').select('*')
      .eq('credential_id', credId).eq('discord_id', cuenta.discord_id).limit(1))?.[0];
    if (!fila) throw appError(401, 'Esta passkey no está registrada en tu cuenta.');
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: respuesta, expectedChallenge: d.r, expectedOrigin: origen(req), expectedRPID: rpID(req),
        requireUserVerification: true,
        credential: { id: fila.credential_id, publicKey: Buffer.from(fila.public_key, 'base64url'), counter: Number(fila.counter) || 0, transports: fila.transports || [] },
      });
    } catch { throw appError(401, 'No se pudo verificar tu Face ID / huella.'); }
    if (!v.verified) throw appError(401, 'No se pudo verificar tu Face ID / huella.');
    // Cada reto vale una sola vez.
    const { error } = await db.from('aire_retos_usados').insert({ reto: d.r });
    if (error) throw appError(401, 'Esta verificación ya se usó. Vuelve a intentarlo.');
    await db.from('aire_passkeys').update({ counter: v.authenticationInfo.newCounter, usada_at: new Date().toISOString() })
      .eq('credential_id', fila.credential_id);
    return true;
  }

  // ── Movimientos del saldo «banco» que no son BuckMe ─────────────────────
  // CaixaPan y BetPan llevan su propio libro; el resto (bot de economía,
  // PokéTienda…) queda en banco_movimientos gracias al disparador de
  // sql/023. Si la tabla aún no existe, simplemente no aporta filas.
  async function otrosMovimientos(id) {
    if (!DISCORD_ID.test(String(id))) return { caixa: [], bet: [], banco: [], recibos: [], huchas: [], donaciones: [] };
    const leer = q => q.then(r => (r.error ? [] : r.data || []), () => []);
    const [caixa, bet, banco, recibos, huchas, donaciones] = await Promise.all([
      leer(db.from('caixapan_transactions').select('id,sender_id,recipient_id,kind,amount,created_at')
        .or(`sender_id.eq.${id},recipient_id.eq.${id}`).order('created_at', { ascending: false }).limit(40)),
      leer(db.from('betpan_ledger').select('id,delta,reason,created_at').eq('user_id', id).eq('wallet_source', 'bank')
        .order('created_at', { ascending: false }).limit(40)),
      leer(db.from('banco_movimientos').select('id,delta,efectivo_delta,inventario,created_at').eq('discord_id', id)
        .order('created_at', { ascending: false }).limit(60)),
      leer(db.from('aire_recibos').select('id,impuesto,concepto,importe,pagado_at').eq('discord_id', id).eq('estado', 'pagado')
        .order('pagado_at', { ascending: false }).limit(30)),
      leer(db.from('aire_hucha_movimientos').select('id,tipo,importe,created_at,aire_huchas(nombre,emoji)').eq('discord_id', id)
        .in('tipo', ['deposito', 'retirada']).order('created_at', { ascending: false }).limit(30)),
      leer(db.from('electa_partido_donaciones').select('id,importe,created_at,electa_partidos(siglas)').eq('discord_id', id)
        .order('created_at', { ascending: false }).limit(30)),
    ]);
    return { caixa, bet, banco, recibos, huchas, donaciones };
  }

  function unirMovimientos(buckme, { caixa, bet, banco, recibos = [], huchas = [], donaciones = [] }, id) {
    const lista = [...buckme];
    for (const d of donaciones) {
      lista.push({ id: `pd-${d.id}`, importe: -Number(d.importe), concepto: null, tipo: 'banco',
        origen: 'partido', etiqueta: `Donación · ${d.electa_partidos?.siglas || 'partido'}`, fecha: d.created_at, con: null });
    }
    for (const h of huchas) {
      const nombre = `${h.aire_huchas?.emoji ? `${h.aire_huchas.emoji} ` : ''}${h.aire_huchas?.nombre || 'Hucha'}`;
      lista.push({ id: `hu-${h.id}`, importe: h.tipo === 'deposito' ? -Number(h.importe) : Number(h.importe), concepto: null, tipo: 'banco',
        origen: 'hucha', etiqueta: h.tipo === 'deposito' ? `A la hucha · ${nombre}` : `Desde la hucha · ${nombre}`, fecha: h.created_at, con: null });
    }
    for (const r of recibos) {
      lista.push({ id: `tr-${r.id}`, importe: -Number(r.importe), concepto: r.concepto, tipo: 'banco',
        origen: 'hacienda', etiqueta: r.impuesto === 'ivtm' ? 'Hacienda · IVTM' : 'Hacienda · IBI', fecha: r.pagado_at, con: null });
    }
    for (const c of caixa) {
      const sale = c.sender_id === id && c.recipient_id !== id;
      lista.push({ id: `cx-${c.id}`, importe: sale ? -Number(c.amount) : Number(c.amount), concepto: null, tipo: 'banco',
        origen: 'caixapan', etiqueta: CAIXA[c.kind] || 'CaixaPan', fecha: c.created_at, con: null });
    }
    for (const b of bet) {
      lista.push({ id: `bp-${b.id}`, importe: Number(b.delta), concepto: null, tipo: 'banco',
        origen: 'betpan', etiqueta: etiquetaBetpan(b.reason), fecha: b.created_at, con: null });
    }
    // Lo que ya explica otro libro (mismo instante e importe) no se repite.
    const visto = new Set(lista.map(m => `${new Date(m.fecha).getTime()}|${m.importe}`));
    for (const b of banco) {
      const importe = Number(b.delta), efectivo = Number(b.efectivo_delta) || 0;
      if (visto.has(`${new Date(b.created_at).getTime()}|${importe}`)) continue;
      const [origen, etiqueta] = efectivo === -importe && importe > 0 ? ['efectivo', 'Ingreso desde efectivo']
        : efectivo === -importe && importe < 0 ? ['efectivo', 'Retirada a efectivo']
        : b.inventario && importe < 0 ? ['tienda', 'Compra en tienda']
        : ['bot', importe > 0 ? 'Abono en cuenta' : 'Cargo en cuenta'];
      lista.push({ id: `bm-${b.id}`, importe, concepto: null, tipo: 'banco', origen, etiqueta, fecha: b.created_at, con: null });
    }
    return lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 60);
  }

  // ── Estado del banco ────────────────────────────────────────────────────
  router.get('/aire/banco', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [cuenta, eco, quien] = await Promise.all([
        cuentaDe(id),
        db.from('users_economy').select('bank').eq('id', id).limit(1).then(requireResult),
        titular(id),
      ]);
      res.set('Cache-Control', 'private, no-store');
      const base = {
        saldo: eco?.[0] ? Number(eco[0].bank) || 0 : null,
        titular: quien ? `${quien.nombre || ''} ${quien.apellidos || ''}`.trim() : null,
        limites: LIMITES,
      };
      if (!cuenta) return res.json({ ...base, cuenta: null });
      const [uso, envios, recibos, pendientes, mias, llaves] = await Promise.all([
        usado(id),
        db.from('aire_movimientos').select('id,emisor,receptor,importe,concepto,tipo,created_at').eq('emisor', id)
          .order('created_at', { ascending: false }).limit(40).then(requireResult),
        db.from('aire_movimientos').select('id,emisor,receptor,importe,concepto,tipo,created_at').eq('receptor', id)
          .order('created_at', { ascending: false }).limit(40).then(requireResult),
        db.from('aire_solicitudes').select('id,solicitante,importe,concepto,created_at').eq('pagador', id).eq('estado', 'pendiente')
          .order('created_at', { ascending: false }).limit(20).then(requireResult),
        db.from('aire_solicitudes').select('id,pagador,importe,concepto,estado,created_at').eq('solicitante', id)
          .order('created_at', { ascending: false }).limit(20).then(requireResult),
        db.from('aire_passkeys').select('credential_id,nombre,created_at,usada_at').eq('discord_id', id).then(requireResult),
      ]);
      const movs = [...(envios || []), ...(recibos || [])]
        .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
      const otros = await otrosMovimientos(id);
      const gente = await personas([
        ...movs.flatMap(m => [m.emisor, m.receptor]),
        ...(pendientes || []).map(s => s.solicitante), ...(mias || []).map(s => s.pagador),
      ]);
      res.json({
        ...base,
        cuenta: {
          iban: cuenta.iban, tarjeta: cuenta.tarjeta, tarjetaCaduca: cuenta.tarjeta_caduca, tarjetaActiva: cuenta.tarjeta_activa,
          bloqueadaHasta: cuenta.bloqueada_hasta, alta: cuenta.created_at,
          passkeys: (llaves || []).map(k => ({ id: k.credential_id, nombre: k.nombre, alta: k.created_at, uso: k.usada_at })),
        },
        usado: uso,
        movimientos: unirMovimientos(movs.map(m => {
          const sale = m.emisor === id;
          return { id: m.id, importe: sale ? -Number(m.importe) : Number(m.importe), concepto: m.concepto, tipo: m.tipo, origen: 'buckme',
            fecha: m.created_at, con: gente.get(sale ? m.receptor : m.emisor) || { id: sale ? m.receptor : m.emisor, usuario: null, avatar: null } };
        }), otros, id),
        solicitudes: {
          recibidas: (pendientes || []).map(s => ({ id: s.id, importe: Number(s.importe), concepto: s.concepto, fecha: s.created_at, de: gente.get(s.solicitante) || null })),
          enviadas: (mias || []).map(s => ({ id: s.id, importe: Number(s.importe), concepto: s.concepto, estado: s.estado, fecha: s.created_at, a: gente.get(s.pagador) || null })),
        },
      });
    } catch (e) { next(e); }
  });

  // ── Banco+: huchas, programadas, alertas y extracto (aireBancoPlus.js) ──
  montarBancoPlus(router, { db, appError, requireResult, exigirCuenta, autorizar, personas, titular, ERRORES_SQL, LIMITES });
  // ── Multas, puntos del carnet y panel de staff (aireMultas.js) ──────────
  montarMultas(router, { db, appError, requireResult, exigirCuenta, autorizar, personas });
  montarDonaciones(router, { db, appError, exigirCuenta, autorizar });

  // ── Movimientos del EFECTIVO (lo que el bot guarda fuera del banco) ──────
  // BetPan y Pokémon llevan libro propio; el resto sale de efectivo_movimientos
  // (sql/026). Si esa tabla no existe aún, solo se ven los otros dos.
  router.get('/aire/banco/efectivo', async (req, res, next) => {
    try {
      const id = req.citizenId;
      if (!DISCORD_ID.test(String(id))) throw appError(400, 'Usuario no válido.');
      const leer = q => q.then(r => (r.error ? [] : r.data || []), () => []);
      const [eco, bet, poke, efe] = await Promise.all([
        db.from('users_economy').select('cash').eq('id', id).limit(1).then(requireResult),
        leer(db.from('betpan_ledger').select('id,delta,reason,created_at').eq('user_id', id).eq('wallet_source', 'cash')
          .order('created_at', { ascending: false }).limit(40)),
        leer(db.from('pokemon_panedas_ledger').select('event_key,amount,reason,created_at').eq('discord_id', id)
          .order('created_at', { ascending: false }).limit(40)),
        leer(db.from('efectivo_movimientos').select('id,delta,motivo,created_at').eq('discord_id', id)
          .order('created_at', { ascending: false }).limit(60)),
      ]);
      const lista = [
        ...bet.map(b => ({ id: `bp-${b.id}`, importe: Number(b.delta), origen: 'betpan', etiqueta: etiquetaBetpan(b.reason), fecha: b.created_at })),
        ...poke.map(p => ({ id: `pk-${p.event_key}`, importe: Number(p.amount), origen: 'pokemon', etiqueta: 'Pokémon · Panedas', fecha: p.created_at })),
      ];
      const visto = new Set(lista.map(m => `${new Date(m.fecha).getTime()}|${m.importe}`));
      for (const e of efe) {
        const importe = Number(e.delta);
        if (visto.has(`${new Date(e.created_at).getTime()}|${importe}`)) continue;
        const [origen, etiqueta] = MOTIVO_EFECTIVO[e.motivo] || ['bot', importe > 0 ? 'Cobro en efectivo' : 'Gasto en efectivo'];
        lista.push({ id: `ef-${e.id}`, importe, origen, etiqueta, fecha: e.created_at });
      }
      res.set('Cache-Control', 'private, no-store');
      res.json({
        efectivo: eco?.[0] ? Number(eco[0].cash) || 0 : null,
        movimientos: lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 60)
          .map(m => ({ ...m, concepto: null, tipo: 'efectivo', con: null })),
      });
    } catch (e) { next(e); }
  });

  // Abrir la cuenta: genera IBAN y tarjeta y guarda el PIN cifrado.
  router.post('/aire/banco/abrir', async (req, res, next) => {
    try {
      const id = req.citizenId;
      if (!pinValido(req.body?.pin)) throw appError(400, 'Elige un PIN de 4 a 6 cifras que no sea 1234, 0000 ni parecido.');
      if (await cuentaDe(id)) throw appError(409, 'Ya tienes cuenta.');
      const eco = requireResult(await db.from('users_economy').select('id').eq('id', id).limit(1));
      if (!eco?.length) throw appError(409, 'Aún no tienes cartera en la economía del Estado. Usa el bot primero.');
      const pin_hash = await hashPin(req.body.pin);
      const caduca = new Date(); caduca.setUTCFullYear(caduca.getUTCFullYear() + 4, caduca.getUTCMonth() + 1, 0);
      for (let i = 0; i < 5; i++) {
        let cuenta16 = ''; while (cuenta16.length < 16) cuenta16 += randomInt(10);
        const { error } = await db.from('aire_cuentas').insert({
          discord_id: id, iban: crearIban(cuenta16), tarjeta: crearTarjeta(),
          tarjeta_caduca: caduca.toISOString().slice(0, 10), pin_hash,
        });
        if (!error) return res.status(201).json({ ok: true });
        if (error.code !== '23505') throw error;
        if (await cuentaDe(id)) throw appError(409, 'Ya tienes cuenta.');
      }
      throw appError(503, 'No se pudo generar el IBAN. Vuelve a intentarlo.');
    } catch (e) { next(e); }
  });

  router.post('/aire/banco/pin', async (req, res, next) => {
    try {
      const cuenta = await exigirCuenta(req.citizenId);
      await autorizar(req, cuenta);
      if (!pinValido(req.body?.nuevo)) throw appError(400, 'El PIN nuevo debe tener de 4 a 6 cifras y no ser 1234, 0000 ni parecido.');
      requireResult(await db.from('aire_cuentas').update({ pin_hash: await hashPin(req.body.nuevo), pin_fallos: 0, bloqueada_hasta: null })
        .eq('discord_id', cuenta.discord_id).select('discord_id'));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  router.post('/aire/banco/tarjeta', async (req, res, next) => {
    try {
      const cuenta = await exigirCuenta(req.citizenId);
      await autorizar(req, cuenta);
      const activa = req.body?.activa === true;
      requireResult(await db.from('aire_cuentas').update({ tarjeta_activa: activa }).eq('discord_id', cuenta.discord_id).select('discord_id'));
      res.json({ ok: true, activa });
    } catch (e) { next(e); }
  });

  // ── Buscar destinatario por @usuario o por IBAN ─────────────────────────
  router.get('/aire/banco/destinatarios', async (req, res, next) => {
    try {
      const iban = limpiarIban(req.query.iban);
      if (iban) {
        if (!ibanValido(iban)) throw appError(400, 'Ese IBAN no es válido. Revisa los dígitos.');
        const c = requireResult(await db.from('aire_cuentas').select('discord_id').eq('iban', iban).limit(1));
        if (!c?.length) throw appError(404, 'Ningún ciudadano tiene ese IBAN.');
        const p = (await personas([c[0].discord_id])).get(String(c[0].discord_id));
        return res.json({ personas: p ? [p] : [] });
      }
      // Por @usuario, nombre y apellidos o DPI; solo ciudadanos verificados con cartera.
      const q = String(req.query.q || '').trim();
      if (q.length < 2) return res.json({ personas: [] });
      if (q.length > 40) throw appError(400, 'Escribe menos de 40 letras.');
      const halladas = (await buscarPersonas(db, q, { soloVerificados: true })).filter(p => p.id !== req.citizenId);
      if (!halladas.length) return res.json({ personas: [] });
      const ids = halladas.map(p => p.id);
      const eco = requireResult(await db.from('users_economy').select('id').in('id', ids)) || [];
      const conEco = new Set(eco.map(e => String(e.id)));
      const gente = await personas(ids.filter(i => conEco.has(i)));
      const lista = halladas.filter(p => gente.has(p.id)).map(p => ({ ...gente.get(p.id), nombre: p.nombre }));
      res.json({ personas: lista.slice(0, 10) });
    } catch (e) { next(e); }
  });

  // ── Enviar dinero (a @usuario, a IBAN, pagar solicitud o pagar QR) ──────
  router.post('/aire/banco/enviar', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const cuenta = await exigirCuenta(id);
      const b = req.body || {};
      let destino = null, tipo = 'envio', solicitud = null, importe = b.importe, texto = concepto(b.concepto);

      if (b.qr) {
        const q = leerFicha(b.qr);
        if (!q || q.t !== 'cobro') throw appError(410, 'Este QR de cobro ha caducado. Pide uno nuevo.');
        destino = q.u; tipo = 'qr';
        if (q.i) importe = q.i;
        if (q.c) texto = q.c;
      } else if (b.solicitud) {
        if (!UUID.test(String(b.solicitud))) throw appError(400, 'Solicitud no válida.');
        const s = requireResult(await db.from('aire_solicitudes').select('*').eq('id', b.solicitud).eq('pagador', id).limit(1))?.[0];
        if (!s || s.estado !== 'pendiente') throw appError(409, 'Esa solicitud ya no está pendiente.');
        destino = s.solicitante; importe = Number(s.importe); texto = s.concepto; tipo = 'solicitud'; solicitud = s.id;
      } else if (b.iban) {
        const iban = limpiarIban(b.iban);
        if (!ibanValido(iban)) throw appError(400, 'Ese IBAN no es válido.');
        const c = requireResult(await db.from('aire_cuentas').select('discord_id').eq('iban', iban).limit(1));
        if (!c?.length) throw appError(404, 'Ningún ciudadano tiene ese IBAN.');
        destino = c[0].discord_id; tipo = 'iban';
      } else {
        destino = String(b.destino || '');
      }
      if (!DISCORD_ID.test(String(destino))) throw appError(400, 'Elige a quién envías el dinero.');
      if (destino === id) throw appError(400, 'No puedes enviarte dinero a ti mismo.');
      if (!importeValido(importe)) throw appError(400, `El importe debe estar entre 1 y ${LIMITES.envio.toLocaleString('es-ES')} Ᵽ.`);
      if (tipo === 'qr' && !cuenta.tarjeta_activa) throw appError(409, 'Tu tarjeta está desactivada. Actívala para pagar con QR.');
      if (!(await verificado(destino))) throw appError(404, 'El destinatario no tiene un DPI verificado.');

      // Clave única de la operación (la pone la app). Si la misma operación llega dos
      // veces (se perdió la respuesta y se repitió), no se cobra otra vez.
      const clave = UUID.test(String(b.clave || '')) ? String(b.clave) : null;
      await autorizar(req, cuenta);
      if (clave) {
        const hecha = requireResult(await db.from('aire_movimientos').select('id,receptor,importe')
          .eq('emisor', id).eq('clave', clave).limit(1))?.[0];
        if (hecha) {
          return res.json({ ok: true, repetida: true, movimiento: hecha.id, importe: Number(hecha.importe),
            destino: (await personas([hecha.receptor])).get(String(hecha.receptor)) || null });
        }
      }
      const { data, error } = await db.rpc('aire_transferir', {
        p_emisor: id, p_receptor: destino, p_importe: importe, p_concepto: texto, p_tipo: tipo, p_solicitud: solicitud, p_clave: clave,
      });
      if (error) {
        const clave = Object.keys(ERRORES_SQL).find(k => String(error.message || '').includes(k));
        if (clave) throw appError(...ERRORES_SQL[clave]);
        throw error;
      }
      // Desde un chat de WhatUP: el pago queda también en la conversación.
      const enChat = b.chat ? await apuntarDinero(db, { chat: b.chat, autor: id, otro: String(destino), tipo: 'pago', importe, concepto: texto, movimiento: data, solicitud })
        .catch(e => { console.error('[whatup dinero]', e?.message || e); return null; }) : null;
      const yo = (await personas([id])).get(id);
      await notificar(db, {
        discordId: destino, tipo: 'buckme', titulo: `Has recibido ${importe.toLocaleString('es-ES')} Ᵽ`,
        cuerpo: `${yo?.usuario ? '@' + yo.usuario : 'Un ciudadano'} te ha enviado dinero por BuckMe${texto ? ` · «${texto}»` : ''}.`,
        enlace: enChat ? `/app/whatup/${b.chat}` : '/app/banco',
      }).catch(() => {});
      res.status(201).json({ ok: true, movimiento: data, importe, destino: (await personas([destino])).get(String(destino)) || null });
    } catch (e) { next(e); }
  });

  // ── Pedir dinero ─────────────────────────────────────────────────────────
  router.post('/aire/banco/pedir', async (req, res, next) => {
    try {
      const id = req.citizenId;
      await exigirCuenta(id);
      const destino = String(req.body?.destino || ''), importe = req.body?.importe, texto = concepto(req.body?.concepto);
      if (!DISCORD_ID.test(destino) || destino === id) throw appError(400, 'Elige a quién le pides el dinero.');
      if (!importeValido(importe)) throw appError(400, `El importe debe estar entre 1 y ${LIMITES.envio.toLocaleString('es-ES')} Ᵽ.`);
      if (!(await verificado(destino))) throw appError(404, 'Esa persona no tiene un DPI verificado.');
      const abiertas = requireResult(await db.from('aire_solicitudes').select('id', { count: 'exact', head: false })
        .eq('solicitante', id).eq('estado', 'pendiente')) || [];
      if (abiertas.length >= 10) throw appError(429, 'Tienes 10 solicitudes pendientes. Cancela alguna antes de pedir más.');
      const fila = requireResult(await db.from('aire_solicitudes').insert({ solicitante: id, pagador: destino, importe, concepto: texto }).select('id'));
      const enChat = req.body?.chat ? await apuntarDinero(db, { chat: req.body.chat, autor: id, otro: destino, tipo: 'solicitud', importe, concepto: texto, solicitud: fila?.[0]?.id })
        .catch(e => { console.error('[whatup dinero]', e?.message || e); return null; }) : null;
      const yo = (await personas([id])).get(id);
      await notificar(db, {
        discordId: destino, tipo: 'buckme', titulo: `${yo?.usuario ? '@' + yo.usuario : 'Alguien'} te pide ${importe.toLocaleString('es-ES')} Ᵽ`,
        cuerpo: texto ? `«${texto}». Ábrelo en Aiяǝ para pagar o rechazar.` : 'Ábrelo en Aiяǝ para pagar o rechazar.',
        enlace: enChat ? `/app/whatup/${req.body.chat}` : '/app/banco',
      }).catch(() => {});
      res.status(201).json({ ok: true, id: fila?.[0]?.id });
    } catch (e) { next(e); }
  });

  router.post('/aire/banco/solicitudes/:id/:accion', async (req, res, next) => {
    try {
      const { id: sid, accion } = req.params;
      if (!UUID.test(sid) || !['rechazar', 'cancelar'].includes(accion)) throw appError(400, 'Acción no válida.');
      const campo = accion === 'rechazar' ? 'pagador' : 'solicitante';
      const data = requireResult(await db.from('aire_solicitudes')
        .update({ estado: accion === 'rechazar' ? 'rechazada' : 'cancelada', resuelta_at: new Date().toISOString() })
        .eq('id', sid).eq(campo, req.citizenId).eq('estado', 'pendiente').select('id'));
      if (!data?.length) throw appError(409, 'Esa solicitud ya no está pendiente.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // ── Cobrar con QR (válido 10 min) ────────────────────────────────────────
  router.post('/aire/banco/cobro', async (req, res, next) => {
    try {
      const id = req.citizenId;
      await exigirCuenta(id);
      const importe = req.body?.importe == null || req.body.importe === '' ? null : req.body.importe;
      if (importe !== null && !importeValido(importe)) throw appError(400, `El importe debe estar entre 1 y ${LIMITES.envio.toLocaleString('es-ES')} Ᵽ.`);
      const ficha = crearFicha({ t: 'cobro', u: id, i: importe, c: concepto(req.body?.concepto) }, 600);
      res.set('Cache-Control', 'no-store');
      res.json({ ficha, url: `${origen(req)}/app/banco/pagar?qr=${encodeURIComponent(ficha)}`, expira: Date.now() + 600_000 });
    } catch (e) { next(e); }
  });
  router.get('/aire/banco/cobro', async (req, res, next) => {
    try {
      const q = leerFicha(req.query.qr);
      if (!q || q.t !== 'cobro') throw appError(410, 'Este QR de cobro ha caducado o no es de Aiяǝ.');
      if (q.u === req.citizenId) throw appError(400, 'Este QR es tuyo: enséñaselo a quien te va a pagar.');
      res.json({ para: (await personas([q.u])).get(q.u) || { id: q.u }, importe: q.i || null, concepto: q.c || null, expira: q.e * 1000 });
    } catch (e) { next(e); }
  });

  // ── Passkeys (Face ID / huella) ─────────────────────────────────────────
  router.post('/aire/banco/passkey/alta', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const cuenta = await exigirCuenta(id);
      await autorizar(req, cuenta);   // añadir una passkey exige el PIN
      const llaves = requireResult(await db.from('aire_passkeys').select('credential_id,transports').eq('discord_id', id)) || [];
      if (llaves.length >= 5) throw appError(409, 'Ya tienes 5 dispositivos. Quita alguno primero.');
      const yo = (await personas([id])).get(id);
      const opciones = await generateRegistrationOptions({
        rpName: 'Aiяǝ · Estado Paniense', rpID: rpID(req),
        userID: Buffer.from(id), userName: yo?.usuario || id, userDisplayName: yo?.usuario || 'Ciudadano',
        attestationType: 'none',
        excludeCredentials: llaves.map(k => ({ id: k.credential_id, transports: k.transports || [] })),
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required', authenticatorAttachment: 'platform' },
      });
      res.set('Cache-Control', 'no-store');
      res.json({ opciones, ficha: crearFicha({ t: 'reg', u: id, r: opciones.challenge }, 180) });
    } catch (e) { next(e); }
  });
  router.post('/aire/banco/passkey', async (req, res, next) => {
    try {
      const id = req.citizenId;
      await exigirCuenta(id);
      const d = leerFicha(req.body?.ficha);
      if (!d || d.t !== 'reg' || d.u !== id) throw appError(401, 'El alta ha caducado. Vuelve a empezar.');
      let v;
      try {
        v = await verifyRegistrationResponse({
          response: req.body?.respuesta, expectedChallenge: d.r, expectedOrigin: origen(req), expectedRPID: rpID(req),
          requireUserVerification: true,
        });
      } catch { throw appError(400, 'No se pudo registrar el dispositivo.'); }
      if (!v.verified || !v.registrationInfo) throw appError(400, 'No se pudo registrar el dispositivo.');
      const { credential } = v.registrationInfo;
      const nombre = String(req.body?.nombre || '').trim().slice(0, 40) || 'Este dispositivo';
      requireResult(await db.from('aire_passkeys').insert({
        credential_id: credential.id, discord_id: id, public_key: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter || 0, transports: credential.transports || [], nombre,
      }).select('credential_id'));
      res.status(201).json({ ok: true });
    } catch (e) { next(e); }
  });
  // Reto para firmar una operación con passkey.
  router.post('/aire/banco/passkey/reto', async (req, res, next) => {
    try {
      const id = req.citizenId;
      await exigirCuenta(id);
      const llaves = requireResult(await db.from('aire_passkeys').select('credential_id,transports').eq('discord_id', id)) || [];
      if (!llaves.length) throw appError(404, 'No tienes Face ID / huella activado.');
      const opciones = await generateAuthenticationOptions({
        rpID: rpID(req), userVerification: 'required',
        allowCredentials: llaves.map(k => ({ id: k.credential_id, transports: k.transports || [] })),
      });
      res.set('Cache-Control', 'no-store');
      res.json({ opciones, ficha: crearFicha({ t: 'auth', u: id, r: opciones.challenge }, 180) });
    } catch (e) { next(e); }
  });
  router.delete('/aire/banco/passkey/:cred', async (req, res, next) => {
    try {
      const data = requireResult(await db.from('aire_passkeys').delete()
        .eq('credential_id', String(req.params.cred)).eq('discord_id', req.citizenId).select('credential_id'));
      if (!data?.length) throw appError(404, 'Ese dispositivo no está en tu cuenta.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // ── Carnet de conducir B ────────────────────────────────────────────────
  router.get('/aire/carnet', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [carnet, ultimo] = await Promise.all([
        db.from('aire_carnets').select('*').eq('discord_id', id).limit(1).then(requireResult),
        db.from('aire_examenes').select('aciertos,aprobado,corregido_at').eq('discord_id', id).eq('tipo', 'carnet').not('corregido_at', 'is', null)
          .order('created_at', { ascending: false }).limit(1).then(requireResult),
      ]);
      res.json({
        carnet: carnet?.[0] ? (({ numero, clase, expedido, caduca, sin_puntos_at, puntos }) => ({ numero, clase, expedido, caduca, puntos: puntos ?? 12, sinPuntos: !!sin_puntos_at }))(carnet[0]) : null,
        ultimoExamen: ultimo?.[0] || null,
        examen: { preguntas: PREGUNTAS_POR_EXAMEN, aprobar: ACIERTOS_PARA_APROBAR, banco: PREGUNTAS_CARNET.length },
      });
    } catch (e) { next(e); }
  });
  router.post('/aire/carnet/examen', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const vigente = requireResult(await db.from('aire_carnets').select('*').eq('discord_id', id).limit(1))?.[0];
      // Con el carnet sin puntos se puede volver a examinar para recuperarlo.
      if (vigente && new Date(vigente.caduca) > new Date() && !vigente.sin_puntos_at) throw appError(409, 'Ya tienes el carnet B en vigor.');
      const indices = [...PREGUNTAS_CARNET.keys()];
      for (let i = indices.length - 1; i > 0; i--) { const j = randomInt(i + 1); [indices[i], indices[j]] = [indices[j], indices[i]]; }
      const elegidas = indices.slice(0, PREGUNTAS_POR_EXAMEN);
      const fila = requireResult(await db.from('aire_examenes').insert({ discord_id: id, preguntas: elegidas }).select('id'));
      res.status(201).json({
        id: fila[0].id, aprobar: ACIERTOS_PARA_APROBAR,
        preguntas: elegidas.map(n => ({ texto: PREGUNTAS_CARNET[n].texto, opciones: PREGUNTAS_CARNET[n].opciones })),
      });
    } catch (e) { next(e); }
  });
  router.post('/aire/carnet/examen/:id', async (req, res, next) => {
    try {
      const id = req.citizenId;
      if (!UUID.test(req.params.id)) throw appError(400, 'Examen no válido.');
      const ex = requireResult(await db.from('aire_examenes').select('*').eq('id', req.params.id).eq('discord_id', id).eq('tipo', 'carnet').limit(1))?.[0];
      if (!ex) throw appError(404, 'Ese examen no existe.');
      if (ex.corregido_at) throw appError(409, 'Este examen ya está corregido. Empieza otro.');
      if (Date.now() - new Date(ex.created_at).getTime() > 30 * 60_000) throw appError(410, 'El examen ha caducado (30 min). Empieza otro.');
      const resp = req.body?.respuestas;
      if (!Array.isArray(resp) || resp.length !== ex.preguntas.length || !resp.every(r => Number.isInteger(r) && r >= 0 && r <= 2))
        throw appError(400, 'Responde todas las preguntas.');
      const correctas = ex.preguntas.map(n => PREGUNTAS_CARNET[n].c);
      const aciertos = resp.filter((r, i) => r === correctas[i]).length;
      const aprobado = aciertos >= ACIERTOS_PARA_APROBAR;
      const marcado = requireResult(await db.from('aire_examenes')
        .update({ respuestas: resp, aciertos, aprobado, corregido_at: new Date().toISOString() })
        .eq('id', ex.id).is('corregido_at', null).select('id'));
      if (!marcado?.length) throw appError(409, 'Este examen ya está corregido.');
      let carnet = null;
      if (aprobado) {
        const quien = await titular(id);
        const hoy = new Date();
        const caduca = new Date(hoy); caduca.setUTCFullYear(caduca.getUTCFullYear() + AÑOS_VALIDEZ_CARNET);
        const numero = quien?.dpi_number ? String(quien.dpi_number) : `B${String(randomInt(1e9)).padStart(9, '0')}`;
        const fila = { discord_id: id, numero, clase: 'B', expedido: hoy.toISOString().slice(0, 10), caduca: caduca.toISOString().slice(0, 10), examen: ex.id };
        // Con sql/031 el carnet vuelve a 12 puntos; sin esas columnas, se guarda igual.
        let r = await db.from('aire_carnets').upsert({ ...fila, puntos: 12, sin_puntos_at: null }, { onConflict: 'discord_id' }).select('numero,clase,expedido,caduca');
        if (r.error && /puntos/.test(String(r.error.message))) r = await db.from('aire_carnets').upsert(fila, { onConflict: 'discord_id' }).select('numero,clase,expedido,caduca');
        carnet = requireResult(r)?.[0] || null;
        if (carnet) carnet.puntos = 12;
        if (carnet) carnet.sinPuntos = false;
      }
      res.json({ aciertos, total: ex.preguntas.length, aprobado, correctas, carnet });
    } catch (e) { next(e); }
  });

  // ── Fotos de perfil y de documentos ──────────────────────────────────────
  router.get('/aire/fotos', async (req, res, next) => {
    try {
      const f = requireResult(await db.from('aire_fotos').select('perfil_url,documentos_url,firma_url,firma_at,updated_at').eq('discord_id', req.citizenId).limit(1))?.[0];
      res.json({ perfil: f?.perfil_url || null, documentos: f?.documentos_url || null, firma: f?.firma_url || null, firmaFecha: f?.firma_at || null, fecha: f?.updated_at || null });
    } catch (e) { next(e); }
  });
  router.post('/aire/fotos', raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '2mb' }), async (req, res, next) => {
    let ruta = null;
    try {
      const id = req.citizenId;
      const destino = String(req.query.destino || '');
      if (!['perfil', 'ambos'].includes(destino)) throw appError(400, 'Elige si cambias solo el perfil o también los documentos.');
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) throw appError(400, 'Selecciona una imagen JPG, PNG o WebP de hasta 2 MB.');
      const ct = (req.get('content-type') || '').split(';')[0].toLowerCase();
      const png = ct === 'image/png' && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const jpg = ct === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      const webp = ct === 'image/webp' && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
      if (!png && !jpg && !webp) throw appError(400, 'El archivo no es una imagen JPG, PNG o WebP válida.');
      const desde = new Date(Date.now() - 86_400_000).toISOString();
      const hoy = requireResult(await db.from('aire_fotos_registro').select('id').eq('discord_id', id)
        .eq('accion', 'cambio').gte('created_at', desde)) || [];
      if (hoy.length >= CAMBIOS_FOTO_DIA) throw appError(429, 'Has cambiado la foto muchas veces hoy. Prueba mañana.');
      ruta = `${id}/${randomUUID()}.${png ? 'png' : jpg ? 'jpg' : 'webp'}`;
      const { error: subida } = await db.storage.from(FOTO_BUCKET).upload(ruta, buf, { contentType: ct, upsert: false, cacheControl: '31536000' });
      if (subida) throw subida;
      const url = db.storage.from(FOTO_BUCKET).getPublicUrl(ruta).data?.publicUrl;
      if (!url?.startsWith('https://')) throw appError(500, 'No se pudo publicar la foto.');
      const cambios = { discord_id: id, perfil_url: url, updated_at: new Date().toISOString() };
      if (destino === 'ambos') cambios.documentos_url = url;
      requireResult(await db.from('aire_fotos').upsert(cambios, { onConflict: 'discord_id' }).select('discord_id'));
      requireResult(await db.from('aire_fotos_registro').insert({ discord_id: id, destino, accion: 'cambio', url, por: id }));
      const f = requireResult(await db.from('aire_fotos').select('perfil_url,documentos_url').eq('discord_id', id).limit(1))?.[0];
      res.status(201).json({ perfil: f?.perfil_url || null, documentos: f?.documentos_url || null });
    } catch (e) {
      if (ruta) await db.storage.from(FOTO_BUCKET).remove([ruta]).catch(() => {});
      next(e);
    }
  });
  // Firma del DPI: PNG transparente dibujado con el dedo en la app (máx. 300 KB).
  router.post('/aire/firma', raw({ type: 'image/png', limit: '300kb' }), async (req, res, next) => {
    let ruta = null;
    try {
      const id = req.citizenId;
      const buf = req.body;
      const png = Buffer.isBuffer(buf) && buf.length > 100 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      if (!png) throw appError(400, 'La firma no se ha podido leer. Vuelve a dibujarla.');
      const ancho = buf.readUInt32BE(16), alto = buf.readUInt32BE(20);
      if (ancho < 100 || alto < 40 || ancho > 2000 || alto > 1000) throw appError(400, 'La firma tiene un tamaño raro. Vuelve a dibujarla.');
      const desde = new Date(Date.now() - 86_400_000).toISOString();
      const hoy = requireResult(await db.from('aire_fotos_registro').select('id').eq('discord_id', id)
        .eq('accion', 'firma').gte('created_at', desde)) || [];
      if (hoy.length >= 5) throw appError(429, 'Has cambiado la firma muchas veces hoy. Prueba mañana.');
      ruta = `${id}/firma-${randomUUID()}.png`;
      const { error: subida } = await db.storage.from(FOTO_BUCKET).upload(ruta, buf, { contentType: 'image/png', upsert: false, cacheControl: '31536000' });
      if (subida) throw subida;
      const url = db.storage.from(FOTO_BUCKET).getPublicUrl(ruta).data?.publicUrl;
      if (!url?.startsWith('https://')) throw appError(500, 'No se pudo guardar la firma.');
      const ahora = new Date().toISOString();
      requireResult(await db.from('aire_fotos').upsert({ discord_id: id, firma_url: url, firma_at: ahora }, { onConflict: 'discord_id' }).select('discord_id'));
      requireResult(await db.from('aire_fotos_registro').insert({ discord_id: id, destino: 'firma', accion: 'firma', url, por: id }));
      res.status(201).json({ firma: url, firmaFecha: ahora });
    } catch (e) {
      if (ruta) await db.storage.from(FOTO_BUCKET).remove([ruta]).catch(() => {});
      next(e);
    }
  });

  // Volver a la foto de Discord.
  router.delete('/aire/fotos', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const destino = String(req.query.destino || '');
      if (!['perfil', 'documentos', 'ambos'].includes(destino)) throw appError(400, 'Destino no válido.');
      const cambios = { updated_at: new Date().toISOString() };
      if (destino !== 'documentos') cambios.perfil_url = null;
      if (destino !== 'perfil') cambios.documentos_url = null;
      requireResult(await db.from('aire_fotos').update(cambios).eq('discord_id', id).select('discord_id'));
      requireResult(await db.from('aire_fotos_registro').insert({ discord_id: id, destino, accion: 'retirada', por: id }));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}

/** Admin: ver los últimos cambios de foto y retirar una. */
export function montarAireAdmin(router, { supabaseAdmin: db, requireResult, appError }) {
  router.get('/aire/fotos', async (req, res, next) => {
    try {
      const filas = requireResult(await db.from('aire_fotos_registro').select('id,discord_id,destino,accion,url,por,created_at')
        .order('created_at', { ascending: false }).limit(60)) || [];
      const ids = [...new Set(filas.map(f => f.discord_id))];
      const [gente, actuales] = ids.length ? await Promise.all([
        db.from('usuarios').select('discord_id,username').in('discord_id', ids).then(requireResult),
        db.from('aire_fotos').select('discord_id,perfil_url,documentos_url').in('discord_id', ids).then(requireResult),
      ]) : [[], []];
      const nombre = new Map((gente || []).map(g => [String(g.discord_id), g.username]));
      const actual = new Map((actuales || []).map(a => [String(a.discord_id), a]));
      res.json({ cambios: filas.map(f => ({
        ...f, usuario: nombre.get(String(f.discord_id)) || null,
        vigente: f.url ? [actual.get(String(f.discord_id))?.perfil_url, actual.get(String(f.discord_id))?.documentos_url].includes(f.url) : false,
      })) });
    } catch (e) { next(e); }
  });
  router.post('/aire/fotos/:id/retirar', async (req, res, next) => {
    try {
      const id = String(req.params.id);
      if (!DISCORD_ID.test(id)) throw appError(400, 'Usuario no válido.');
      const destino = ['perfil', 'documentos'].includes(req.body?.destino) ? req.body.destino : 'ambos';
      const cambios = { updated_at: new Date().toISOString() };
      if (destino !== 'documentos') cambios.perfil_url = null;
      if (destino !== 'perfil') cambios.documentos_url = null;
      requireResult(await db.from('aire_fotos').update(cambios).eq('discord_id', id).select('discord_id'));
      requireResult(await db.from('aire_fotos_registro').insert({ discord_id: id, destino, accion: 'retirada', por: req.adminId }));
      notificar(db, { discordId: id, tipo: 'aviso', titulo: 'Se ha retirado tu foto',
        cuerpo: 'Un administrador ha retirado tu foto de Aiяǝ por no cumplir las normas. Puedes subir otra.', enlace: '/app/ajustes' }).catch(() => {});
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}
