/**
 * Aiяǝ · fase V (f): Banco+.
 *   · Huchas: meter/sacar dinero del banco, interés mensual pagado por el Estado.
 *   · Transferencias programadas (una vez, semanal o mensual), autorizadas con PIN.
 *   · Alertas: saldo por debajo de X, movimiento de Y o más.
 *   · Extracto mensual en PDF.
 * La lógica de dinero vive en SQL (sql/030_banco_plus.sql); aquí solo se valida y se presenta.
 * Se monta desde montarAire, que le pasa sus utilidades.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { LOGO_PNG_BASE64 } from './docs_logo.js';
import { winansi, partirLineas } from './firmaRoutes.js';

const DISCORD_ID = /^\d{17,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const TASA_HUCHAS = 0.005;
export const BASE_MAX_HUCHAS = 100000;
const MAX_HUCHAS = 10;
const MAX_PROGRAMADAS = 20;
const ERRORES_HUCHA = {
  HUCHA_INSUFICIENTE: [409, 'No hay tanto dinero en la hucha.'],
  HUCHA: [404, 'Esa hucha no existe o ya está cerrada.'],
  IMPORTE: [400, 'Importe no válido.'],
};

const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '') || null;
const entero = v => (v === null || v === '' || v === undefined ? null : Number(v));
/** 845320 → «845.320» (siempre con punto de miles, también con 4 cifras). */
export const miles = n => String(Math.abs(Math.trunc(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const conSigno = n => `${n < 0 ? '−' : n > 0 ? '+' : ''}${miles(n)}`;

/** Fecha de hoy en Madrid, «YYYY-MM-DD». */
export function hoyMadrid(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
/** Suma días a «YYYY-MM-DD». */
export function sumarDias(fecha, n) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Instante UTC de la medianoche de Madrid del día dado. */
export function medianocheMadrid(y, m, d) {
  const guess = Date.UTC(y, m - 1, d);
  const parte = t => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(new Date(t)).map(p => [p.type, Number(p.value)]));
  const p = parte(guess);
  const desfase = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess;
  return new Date(guess - desfase);
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function errorSql(appError, error, extra = {}) {
  const tabla = { ...extra, ...ERRORES_HUCHA };
  const clave = Object.keys(tabla).find(k => String(error?.message || '').includes(k));
  return clave ? appError(...tabla[clave]) : error;
}

export function montarBancoPlus(router, ctx) {
  const { db, appError, requireResult, exigirCuenta, autorizar, personas, titular, ERRORES_SQL, LIMITES } = ctx;

  // ── Huchas ───────────────────────────────────────────────────────────────
  async function huchasDe(id) {
    return requireResult(await db.from('aire_huchas').select('id,nombre,emoji,objetivo,saldo,minimo_mes,intereses,created_at')
      .eq('discord_id', id).is('cerrada_at', null).order('created_at')) || [];
  }
  const verHucha = h => ({
    id: h.id, nombre: h.nombre, emoji: h.emoji, objetivo: h.objetivo == null ? null : Number(h.objetivo),
    saldo: Number(h.saldo), intereses: Number(h.intereses), minimoMes: Number(h.minimo_mes), alta: h.created_at,
  });
  function leerHucha(body, parcial) {
    const b = body || {}, d = {};
    if (!parcial || 'nombre' in b) {
      d.nombre = texto(b.nombre, 40);
      if (!d.nombre) throw appError(400, 'Ponle un nombre a la hucha.');
    }
    if (!parcial || 'emoji' in b) {
      d.emoji = texto(b.emoji, 8);
      if (d.emoji && /[\p{L}\p{N}]/u.test(d.emoji)) throw appError(400, 'El icono tiene que ser un emoji.');
    }
    if (!parcial || 'objetivo' in b) {
      d.objetivo = entero(b.objetivo);
      if (d.objetivo !== null && !(Number.isSafeInteger(d.objetivo) && d.objetivo >= 1 && d.objetivo <= 100000000)) throw appError(400, 'Objetivo no válido.');
    }
    return d;
  }

  router.get('/aire/huchas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const [huchas, movs] = await Promise.all([
        huchasDe(id),
        db.from('aire_hucha_movimientos').select('id,hucha,tipo,importe,saldo,created_at').eq('discord_id', id)
          .order('created_at', { ascending: false }).limit(50).then(requireResult),
      ]);
      const base = Math.min(huchas.reduce((s, h) => s + Number(h.minimo_mes), 0), BASE_MAX_HUCHAS);
      res.set('Cache-Control', 'private, no-store');
      res.json({
        huchas: huchas.map(verHucha),
        movimientos: (movs || []).map(m => ({ id: m.id, hucha: m.hucha, tipo: m.tipo, importe: Number(m.importe), saldo: Number(m.saldo), fecha: m.created_at })),
        interes: { tasa: TASA_HUCHAS, baseMax: BASE_MAX_HUCHAS, estimado: Math.floor(base * TASA_HUCHAS) },
      });
    } catch (e) { next(e); }
  });

  router.post('/aire/huchas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      await exigirCuenta(id);
      const d = leerHucha(req.body, false);
      if ((await huchasDe(id)).length >= MAX_HUCHAS) throw appError(409, `Puedes tener como mucho ${MAX_HUCHAS} huchas.`);
      const fila = requireResult(await db.from('aire_huchas').insert({ discord_id: id, ...d }).select('*').single());
      res.status(201).json({ hucha: verHucha(fila) });
    } catch (e) { next(e); }
  });

  router.patch('/aire/huchas/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'Hucha no encontrada.');
      const d = leerHucha(req.body, true);
      if (!Object.keys(d).length) throw appError(400, 'Nada que cambiar.');
      const filas = requireResult(await db.from('aire_huchas').update(d).eq('id', req.params.id)
        .eq('discord_id', req.citizenId).is('cerrada_at', null).select('*'));
      if (!filas?.length) throw appError(404, 'Hucha no encontrada.');
      res.json({ hucha: verHucha(filas[0]) });
    } catch (e) { next(e); }
  });

  // importe > 0: del banco a la hucha. importe < 0: de la hucha al banco.
  router.post('/aire/huchas/:id/mover', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'Hucha no encontrada.');
      const importe = Number(req.body?.importe);
      if (!Number.isSafeInteger(importe) || importe === 0 || Math.abs(importe) > 100000000) throw appError(400, 'Importe no válido.');
      await exigirCuenta(req.citizenId);
      const { data, error } = await db.rpc('aire_hucha_mover', { p_usuario: req.citizenId, p_hucha: req.params.id, p_importe: importe });
      if (error) throw errorSql(appError, error, ERRORES_SQL);
      res.json({ saldo: Number(data) });
    } catch (e) { next(e); }
  });

  router.delete('/aire/huchas/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'Hucha no encontrada.');
      const { data, error } = await db.rpc('aire_hucha_cerrar', { p_usuario: req.citizenId, p_hucha: req.params.id });
      if (error) throw errorSql(appError, error, ERRORES_SQL);
      res.json({ devuelto: Number(data) || 0 });
    } catch (e) { next(e); }
  });

  // ── Transferencias programadas ───────────────────────────────────────────
  router.get('/aire/banco/programadas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const filas = requireResult(await db.from('aire_programadas').select('*').eq('emisor', id)
        .order('activa', { ascending: false }).order('created_at', { ascending: false }).limit(40)) || [];
      const gente = await personas(filas.map(f => f.receptor));
      res.set('Cache-Control', 'private, no-store');
      res.json({
        programadas: filas.map(f => ({
          id: f.id, importe: Number(f.importe), concepto: f.concepto, frecuencia: f.frecuencia, proxima: f.proxima, hasta: f.hasta,
          activa: f.activa, ejecuciones: f.ejecuciones, fallos: f.fallos, ultima: f.ultima_at, error: f.ultimo_error, alta: f.created_at,
          a: gente.get(f.receptor) || { id: f.receptor, usuario: null, avatar: null },
        })),
      });
    } catch (e) { next(e); }
  });

  router.post('/aire/banco/programadas', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const b = req.body || {};
      const destino = String(b.destino || '');
      const importe = Number(b.importe);
      const frecuencia = String(b.frecuencia || '');
      const inicio = String(b.inicio || '');
      const hasta = b.hasta ? String(b.hasta) : null;
      const manana = sumarDias(hoyMadrid(), 1);
      if (!DISCORD_ID.test(destino)) throw appError(400, 'Elige a quién enviar.');
      if (destino === id) throw appError(400, 'No puedes enviarte dinero a ti mismo.');
      if (!Number.isSafeInteger(importe) || importe < 1 || importe > LIMITES.envio) throw appError(400, `El importe tiene que estar entre 1 y ${miles(LIMITES.envio)} Ᵽ.`);
      if (!['una', 'semanal', 'mensual'].includes(frecuencia)) throw appError(400, 'Frecuencia no válida.');
      if (!FECHA.test(inicio) || inicio < manana || inicio > sumarDias(manana, 365)) throw appError(400, 'La primera fecha tiene que ser a partir de mañana y dentro de un año.');
      if (hasta && (frecuencia === 'una' || !FECHA.test(hasta) || hasta < inicio || hasta > sumarDias(inicio, 1100))) throw appError(400, 'Fecha de fin no válida.');
      const cuenta = await exigirCuenta(id);
      const activas = requireResult(await db.from('aire_programadas').select('id', { count: 'exact', head: false })
        .eq('emisor', id).eq('activa', true)) || [];
      if (activas.length >= MAX_PROGRAMADAS) throw appError(409, `Puedes tener como mucho ${MAX_PROGRAMADAS} transferencias programadas activas.`);
      const existe = requireResult(await db.from('users_economy').select('id').eq('id', destino).limit(1));
      if (!existe?.length) throw appError(...ERRORES_SQL.DESTINO_NO_EXISTE);
      await autorizar(req, cuenta);
      const fila = requireResult(await db.from('aire_programadas').insert({
        emisor: id, receptor: destino, importe, concepto: texto(b.concepto, 80), frecuencia, proxima: inicio, hasta,
      }).select('id').single());
      res.status(201).json({ id: fila.id });
    } catch (e) { next(e); }
  });

  router.delete('/aire/banco/programadas/:id', async (req, res, next) => {
    try {
      if (!UUID.test(req.params.id)) throw appError(404, 'No encontrada.');
      const filas = requireResult(await db.from('aire_programadas').update({ activa: false })
        .eq('id', req.params.id).eq('emisor', req.citizenId).select('id'));
      if (!filas?.length) throw appError(404, 'No encontrada.');
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  // ── Alertas ──────────────────────────────────────────────────────────────
  router.get('/aire/banco/alertas', async (req, res, next) => {
    try {
      const f = requireResult(await db.from('aire_alertas').select('saldo_minimo,movimiento_mayor').eq('discord_id', req.citizenId).limit(1))?.[0];
      res.set('Cache-Control', 'private, no-store');
      res.json({ saldoMinimo: f?.saldo_minimo == null ? null : Number(f.saldo_minimo), movimientoMayor: f?.movimiento_mayor == null ? null : Number(f.movimiento_mayor) });
    } catch (e) { next(e); }
  });

  router.put('/aire/banco/alertas', async (req, res, next) => {
    try {
      const valido = v => v === null || (Number.isSafeInteger(v) && v >= 1 && v <= 100000000);
      const saldoMinimo = entero(req.body?.saldoMinimo), movimientoMayor = entero(req.body?.movimientoMayor);
      if (!valido(saldoMinimo) || !valido(movimientoMayor)) throw appError(400, 'Importe no válido.');
      if (saldoMinimo === null && movimientoMayor === null) {
        requireResult(await db.from('aire_alertas').delete().eq('discord_id', req.citizenId).select('discord_id'));
      } else {
        requireResult(await db.from('aire_alertas').upsert({
          discord_id: req.citizenId, saldo_minimo: saldoMinimo, movimiento_mayor: movimientoMayor, updated_at: new Date().toISOString(),
        }, { onConflict: 'discord_id' }).select('discord_id'));
      }
      res.json({ saldoMinimo, movimientoMayor });
    } catch (e) { next(e); }
  });

  // ── Extracto mensual (PDF) ──────────────────────────────────────────────
  router.get('/aire/banco/extracto', async (req, res, next) => {
    try {
      const id = req.citizenId;
      const m = /^(\d{4})-(\d{2})$/.exec(String(req.query.mes || ''));
      if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw appError(400, 'Mes no válido.');
      const y = Number(m[1]), mes = Number(m[2]);
      if (`${m[1]}-${m[2]}` > hoyMadrid().slice(0, 7) || y < 2024) throw appError(400, 'Ese mes aún no tiene extracto.');
      const cuenta = await exigirCuenta(id);
      const desde = medianocheMadrid(y, mes, 1).toISOString();
      const hasta = medianocheMadrid(mes === 12 ? y + 1 : y, mes === 12 ? 1 : mes + 1, 1).toISOString();
      const enMes = q => q.gte('created_at', desde).lt('created_at', hasta);
      const leer = q => q.then(r => (r.error ? [] : r.data || []), () => []);
      const [banco, previo, envios, recibos, caixa, bet, hacienda, huchas, quien] = await Promise.all([
        leer(enMes(db.from('banco_movimientos').select('id,delta,saldo,efectivo_delta,inventario,created_at').eq('discord_id', id))
          .order('created_at').order('id').limit(3000)),
        leer(db.from('banco_movimientos').select('saldo').eq('discord_id', id).lt('created_at', desde)
          .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1)),
        leer(enMes(db.from('aire_movimientos').select('emisor,receptor,importe,concepto,tipo,created_at').eq('emisor', id)).limit(2000)),
        leer(enMes(db.from('aire_movimientos').select('emisor,receptor,importe,concepto,tipo,created_at').eq('receptor', id)).limit(2000)),
        leer(enMes(db.from('caixapan_transactions').select('sender_id,recipient_id,kind,amount,created_at').or(`sender_id.eq.${id},recipient_id.eq.${id}`)).limit(2000)),
        leer(enMes(db.from('betpan_ledger').select('delta,reason,created_at').eq('user_id', id).eq('wallet_source', 'bank')).limit(2000)),
        leer(db.from('aire_recibos').select('impuesto,concepto,importe,pagado_at').eq('discord_id', id).eq('estado', 'pagado')
          .gte('pagado_at', desde).lt('pagado_at', hasta).limit(500)),
        leer(enMes(db.from('aire_hucha_movimientos').select('tipo,importe,created_at,aire_huchas(nombre)').eq('discord_id', id)).limit(2000)),
        titular(id),
      ]);
      const gente = await personas([...envios, ...recibos].flatMap(x => [x.emisor, x.receptor]));
      const nombre = pid => (gente.get(pid)?.usuario ? `@${gente.get(pid).usuario}` : 'otra persona');

      // Etiquetas de los otros libros, por instante e importe (como en el historial de la app).
      const etiquetas = new Map();
      const poner = (fecha, importe, etiqueta) => {
        const k = `${new Date(fecha).getTime()}|${importe}`;
        if (!etiquetas.has(k)) etiquetas.set(k, etiqueta);
      };
      for (const x of envios) poner(x.created_at, -Number(x.importe), `BuckMe a ${nombre(x.receptor)}${x.concepto ? ` · ${x.concepto}` : ''}`);
      for (const x of recibos) poner(x.created_at, Number(x.importe), `BuckMe de ${nombre(x.emisor)}${x.concepto ? ` · ${x.concepto}` : ''}`);
      for (const c of caixa) {
        const sale = c.sender_id === id && c.recipient_id !== id;
        poner(c.created_at, sale ? -Number(c.amount) : Number(c.amount), 'CaixaPan');
      }
      for (const b of bet) poner(b.created_at, Number(b.delta), 'BetPan');
      for (const r of hacienda) poner(r.pagado_at, -Number(r.importe), `Hacienda · ${r.concepto || (r.impuesto === 'ivtm' ? 'IVTM' : 'IBI')}`);
      let intereses = 0;
      for (const h of huchas) {
        if (h.tipo === 'interes') { intereses += Number(h.importe); continue; }
        poner(h.created_at, h.tipo === 'deposito' ? -Number(h.importe) : Number(h.importe),
          `${h.tipo === 'deposito' ? 'A la hucha' : 'Desde la hucha'} «${h.aire_huchas?.nombre || 'Hucha'}»`);
      }
      const filas = banco.map(b => {
        const importe = Number(b.delta), efectivo = Number(b.efectivo_delta) || 0;
        const etiqueta = etiquetas.get(`${new Date(b.created_at).getTime()}|${importe}`)
          || (efectivo === -importe ? (importe > 0 ? 'Ingreso desde efectivo' : 'Retirada a efectivo')
            : b.inventario && importe < 0 ? 'Compra en tienda' : importe > 0 ? 'Abono en cuenta' : 'Cargo en cuenta');
        return { fecha: b.created_at, etiqueta, importe, saldo: Number(b.saldo) };
      });
      const inicial = filas.length ? filas[0].saldo - filas[0].importe : previo[0] ? Number(previo[0].saldo) : null;
      const final = filas.length ? filas[filas.length - 1].saldo : inicial;
      const entradas = filas.filter(f => f.importe > 0).reduce((s, f) => s + f.importe, 0);
      const salidas = filas.filter(f => f.importe < 0).reduce((s, f) => s - f.importe, 0);

      const pdf = await generarExtracto({
        periodo: `${MESES[mes - 1]} de ${y}`,
        titular: quien ? `${quien.nombre || ''} ${quien.apellidos || ''}`.trim() : null,
        iban: cuenta.iban, inicial, final, entradas, salidas, intereses, filas,
      });
      res.set('Cache-Control', 'private, no-store');
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="extracto-${m[1]}-${m[2]}.pdf"`);
      res.send(Buffer.from(pdf));
    } catch (e) { next(e); }
  });
}

/** PDF del extracto: cabecera del Estado, resumen y tabla de movimientos. */
export async function generarExtracto(d) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winansi(`Extracto de cuenta · ${d.periodo}`));
  pdf.setAuthor('Estado Paniense');
  pdf.setCreator('Carpeta Ciudadana del Estado Paniense');
  pdf.setProducer('Estado Paniense');
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG_BASE64, 'base64'));
  const morado = rgb(0.39, 0.25, 0.44), gris = rgb(0.42, 0.37, 0.45), tinta = rgb(0.12, 0.09, 0.14);
  const verde = rgb(0.09, 0.5, 0.29), rojo = rgb(0.72, 0.16, 0.2), fondo = rgb(0.97, 0.95, 0.98), borde = rgb(0.87, 0.82, 0.9);
  const A4 = [595.28, 841.89], M = 48, ANCHO = A4[0] - M * 2;
  const COL = { fecha: M + 8, concepto: M + 74, importe: M + ANCHO - 98, saldo: M + ANCHO - 8 };
  const paginas = [];
  let pag, y;
  const derecha = (t, x, yy, tam, fuente, color) => pag.drawText(t, { x: x - fuente.widthOfTextAtSize(t, tam), y: yy, size: tam, font: fuente, color });
  const fechaCorta = iso => new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(iso));

  function cabeceraTabla() {
    pag.drawRectangle({ x: M, y: y - 20, width: ANCHO, height: 20, color: morado });
    pag.drawText('Fecha', { x: COL.fecha, y: y - 14, size: 8.5, font: negrita, color: rgb(1, 1, 1) });
    pag.drawText('Concepto', { x: COL.concepto, y: y - 14, size: 8.5, font: negrita, color: rgb(1, 1, 1) });
    derecha('Importe', COL.importe, y - 14, 8.5, negrita, rgb(1, 1, 1));
    derecha('Saldo', COL.saldo, y - 14, 8.5, negrita, rgb(1, 1, 1));
    y -= 20;
  }
  function nuevaPagina(tabla) {
    pag = pdf.addPage(A4); paginas.push(pag); y = A4[1] - M;
    if (paginas.length === 1) {
      pag.drawImage(logo, { x: M, y: y - 48, width: 48, height: 48 });
      pag.drawText('ESTADO PANIENSE', { x: M + 60, y: y - 18, size: 15, font: negrita, color: morado });
      pag.drawText('Banco del Estado · Carpeta Ciudadana', { x: M + 60, y: y - 34, size: 9, font: normal, color: gris });
      y -= 60;
      pag.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 1.5, color: morado });
      y -= 28;
    } else if (tabla) cabeceraTabla();
  }

  nuevaPagina(false);
  pag.drawText(winansi(`Extracto de cuenta · ${d.periodo}`), { x: M, y: y - 20, size: 20, font: negrita, color: tinta });
  y -= 36;
  const resumen = [
    ['Titular', d.titular || '—'],
    ['IBAN', d.iban || '—'],
    ['Periodo', d.periodo],
    ['Saldo inicial', d.inicial == null ? '—' : `${miles(d.inicial)} Panedas`],
    ['Entradas', `+${miles(d.entradas)} Panedas`],
    ['Salidas', `${d.salidas ? '-' : ''}${miles(d.salidas)} Panedas`],
    ['Saldo final', d.final == null ? '—' : `${miles(d.final)} Panedas`],
  ];
  if (d.intereses) resumen.push(['Intereses huchas', `+${miles(d.intereses)} Panedas (abonados en tus huchas)`]);
  const alto = resumen.length * 17 + 14;
  pag.drawRectangle({ x: M, y: y - alto, width: ANCHO, height: alto, color: fondo, borderColor: borde, borderWidth: 0.8 });
  let fy = y - 19;
  for (const [k, v] of resumen) {
    pag.drawText(winansi(k), { x: M + 12, y: fy, size: 9.5, font: negrita, color: gris });
    pag.drawText(winansi(v).slice(0, 80), { x: M + 130, y: fy, size: 10, font: normal, color: tinta });
    fy -= 17;
  }
  y -= alto + 24;

  pag.drawText('Movimientos de la cuenta', { x: M, y: y - 12, size: 12, font: negrita, color: morado });
  y -= 22;
  cabeceraTabla();
  if (!d.filas.length) {
    y -= 8;
    pag.drawText('No hubo movimientos en este periodo.', { x: COL.fecha, y: y - 10, size: 9.5, font: normal, color: gris });
    y -= 20;
  }
  d.filas.forEach((f, i) => {
    const lineas = partirLineas(f.etiqueta, normal, 9, COL.importe - COL.concepto - 70).slice(0, 2);
    const altoFila = 8 + lineas.length * 11;
    if (y - altoFila < M + 30) nuevaPagina(true);
    if (i % 2) pag.drawRectangle({ x: M, y: y - altoFila, width: ANCHO, height: altoFila, color: fondo });
    pag.drawText(winansi(fechaCorta(f.fecha)), { x: COL.fecha, y: y - 13, size: 8.5, font: normal, color: gris });
    lineas.forEach((l, j) => pag.drawText(l, { x: COL.concepto, y: y - 13 - j * 11, size: 9, font: normal, color: tinta }));
    derecha(winansi(conSigno(f.importe).replace('−', '-')), COL.importe, y - 13, 9, negrita, f.importe < 0 ? rojo : verde);
    derecha(miles(f.saldo), COL.saldo, y - 13, 9, normal, tinta);
    y -= altoFila;
  });
  pag.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.8, color: borde });

  const generado = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(new Date());
  paginas.forEach((p, i) => {
    p.drawText(winansi(`Importes en Panedas. Documento generado el ${generado}. Sin validez como certificado.`), { x: M, y: 26, size: 7.5, font: normal, color: gris });
    const t = `${i + 1} / ${paginas.length}`;
    p.drawText(t, { x: A4[0] - M - normal.widthOfTextAtSize(t, 7.5), y: 26, size: 7.5, font: normal, color: gris });
  });
  return pdf.save();
}
