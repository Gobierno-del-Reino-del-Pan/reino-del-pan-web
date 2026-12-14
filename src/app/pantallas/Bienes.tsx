import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Car, Bike, Truck, Bus, Home, Building2, Store, Plus, Landmark, Loader2, Trash2, Check, Clock, MapPin, Star } from "lucide-react";
import { type Yo, api, useDatos, pd, num, fecha, refrescar } from "../datos";
import { Pantalla, Fila, Hoja, Segmentado, avisar, muelle } from "../componentes";

const URL = "/api/citizen/aire/bienes";
type TipoV = "ciclomotor" | "moto" | "turismo" | "furgoneta" | "camion" | "autobus";
type TipoH = "piso" | "casa" | "chalet" | "atico" | "local";
type Vehiculo = { id: string; matricula: string; tipo: TipoV; marca: string; modelo: string; color: string | null; valor: number; alta: string; ivtm: number };
type Vivienda = { id: string; referencia: string; tipo: TipoH; municipio: string | null; pueblo: string | null; region: string; direccion: string; m2: number; valor: number; habitual: boolean; alta: string; lugar: string; ibi: number };
type Recibo = { id: string; impuesto: "ivtm" | "ibi"; bien: string; periodo: string; concepto: string; importe: number; estado: "pendiente" | "pagado" | "anulado"; emitido: string; pagado: string | null };
type Municipio = { id: string; nombre: string; region: string; precioM2: number };
type Bienes = {
  region: string | null; municipios: Municipio[]; vehiculos: Vehiculo[]; viviendas: Vivienda[]; recibos: Recibo[];
  tipos: { vehiculo: Record<TipoV, { nombre: string; min: number; max: number }>; vivienda: Record<TipoH, string> };
};

// Mismos cálculos que el servidor (aireBienes.js), solo para enseñar el importe antes de confirmar.
const ivtmAnual = (t: TipoV, v: number) => t === "ciclomotor" ? 30 : Math.min(5000, Math.max(30, Math.round(v * 0.015)));
const ibiTri = (v: number) => Math.max(1, Math.round(v * 0.005 / 4));
const COEF_PUEBLO = 0.6;
const REGION_TXT: Record<string, string> = { BAGUETTE: "Baguette", PIMBO: "Pimbo", PRETZEL: "Pretzel", CROISSANT: "Croissant", "SIN GLUTEN": "Sin Gluten", "PAN PLANO": "Pan Plano" };
const ICONO_V: Record<TipoV, typeof Car> = { ciclomotor: Bike, moto: Bike, turismo: Car, furgoneta: Truck, camion: Truck, autobus: Bus };
const ICONO_H: Record<TipoH, typeof Home> = { piso: Building2, casa: Home, chalet: Home, atico: Building2, local: Store };

/** Matrícula con la banda azul del Estado Paniense. */
function Matricula({ m }: { m: string }) {
  return <span style={{ display: "inline-flex", alignItems: "stretch", borderRadius: 6, overflow: "hidden", border: "2px solid #111", background: "#fff", color: "#111", fontWeight: 800, fontSize: 17, letterSpacing: 1.5, fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace" }}>
    <span style={{ background: "#1d4ed8", color: "#fff", fontSize: 9, fontWeight: 800, padding: "3px 4px", display: "grid", placeItems: "end center", letterSpacing: 0 }}>EP</span>
    <span style={{ padding: "3px 9px" }}>{m}</span>
  </span>;
}

function Recibos({ lista, pagar, ocupado }: { lista: Recibo[]; pagar: (r: Recibo) => void; ocupado: string | null }) {
  if (!lista.length) return <div className="g ap-vacio">Aún no tienes recibos.</div>;
  return <div className="g ap-lista">
    {lista.map(r => <Fila key={r.id} icono={r.estado === "pagado" ? <Check size={18} /> : <Clock size={18} />} color={r.estado === "pagado" ? "#34c759" : "#ff9500"}
      titulo={r.concepto} sub={r.estado === "pagado" ? `Pagado ${fecha(r.pagado!)}` : "Pendiente: se cobrará en cuanto haya saldo en el banco"}
      derecha={r.estado === "pendiente"
        ? <button className="ap-btn" style={{ padding: "7px 12px", fontSize: 13 }} disabled={!!ocupado} onClick={e => { e.stopPropagation(); pagar(r); }}>{ocupado === r.id ? <Loader2 size={14} className="ap-gira" /> : null}Pagar {pd(r.importe)}</button>
        : <b>{pd(r.importe)}</b>} flecha={false} />)}
  </div>;
}

export default function Bienes({ yo }: { yo: Yo }) {
  const d = useDatos<Bienes>(URL);
  const [pestana, setPestana] = useState<"vehiculos" | "viviendas" | "recibos">("vehiculos");
  const [nuevoV, setNuevoV] = useState(false);
  const [nuevoH, setNuevoH] = useState(false);
  const [ver, setVer] = useState<Vehiculo | Vivienda | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const b = d.datos;

  // Formulario de vehículo
  const [tv, setTv] = useState<TipoV>("turismo");
  const [marca, setMarca] = useState(""); const [modelo, setModelo] = useState(""); const [color, setColor] = useState(""); const [valor, setValor] = useState("");
  // Formulario de vivienda
  const [th, setTh] = useState<TipoH>("piso");
  const [donde, setDonde] = useState<"ciudad" | "pueblo">("ciudad");
  const [muni, setMuni] = useState(""); const [pueblo, setPueblo] = useState(""); const [regionP, setRegionP] = useState("");
  const [dir, setDir] = useState(""); const [m2, setM2] = useState(""); const [habitual, setHabitual] = useState(false);

  const pendiente = useMemo(() => (b?.recibos ?? []).filter(r => r.estado === "pendiente").reduce((s, r) => s + r.importe, 0), [b]);
  const valorN = Number(valor.replace(/\D/g, "")) || 0;
  const lim = b?.tipos.vehiculo[tv];
  const trimRestantes = 4 - Math.floor(new Date().getMonth() / 3);
  const munis = b?.municipios ?? [];
  const capitalDe = (region: string) => munis.find(m => m.region === region);
  const precioM2 = donde === "ciudad" ? munis.find(m => m.id === muni)?.precioM2 ?? 0 : (capitalDe(regionP)?.precioM2 ?? 0) * COEF_PUEBLO;
  const m2N = Number(m2) || 0;
  const catastral = Math.round(m2N * precioM2);

  function abrirV() { setTv("turismo"); setMarca(""); setModelo(""); setColor(""); setValor(""); setNuevoV(true); }
  function abrirH() {
    const r = b?.region ?? ""; const cap = r ? capitalDe(r) : undefined;
    setTh("piso"); setDonde("ciudad"); setMuni(cap?.id ?? munis[0]?.id ?? ""); setPueblo(""); setRegionP(r || "BAGUETTE"); setDir(""); setM2(""); setHabitual(!(b?.viviendas.length)); setNuevoH(true);
  }

  async function matricular() {
    setOcupado("v");
    try {
      const r = await api<{ vehiculo: Vehiculo; recibo: { importe: number; pagado: boolean } }>("/api/citizen/aire/vehiculos", { method: "POST", body: JSON.stringify({ tipo: tv, marca, modelo, color, valor: valorN }) });
      setNuevoV(false); navigator.vibrate?.(20);
      avisar(r.recibo.pagado ? `Matriculado: ${r.vehiculo.matricula} · IVTM ${pd(r.recibo.importe)} pagado` : `Matriculado: ${r.vehiculo.matricula} · IVTM pendiente`);
      refrescar(URL); refrescar("/api/citizen/aire/banco");
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(null); }
  }
  async function inscribir() {
    setOcupado("h");
    try {
      const body = { tipo: th, direccion: dir, m2: m2N, habitual, ...(donde === "ciudad" ? { municipio: muni } : { pueblo, region: regionP }) };
      const r = await api<{ vivienda: Vivienda }>("/api/citizen/aire/viviendas", { method: "POST", body: JSON.stringify(body) });
      setNuevoH(false); navigator.vibrate?.(20); avisar(`Vivienda inscrita: ${r.vivienda.referencia}`); refrescar(URL);
    } catch (e) { avisar((e as Error).message); } finally { setOcupado(null); }
  }
  async function pagar(r: Recibo) {
    setOcupado(r.id);
    try { await api(`/api/citizen/aire/recibos/${r.id}/pagar`, { method: "POST", body: "{}" }); avisar(`Recibo pagado: ${pd(r.importe)}`); refrescar(URL); refrescar("/api/citizen/aire/banco"); }
    catch (e) { avisar((e as Error).message); } finally { setOcupado(null); }
  }
  async function baja(x: Vehiculo | Vivienda) {
    const esV = "matricula" in x;
    setOcupado("baja");
    try { await api(`/api/citizen/aire/${esV ? "vehiculos" : "viviendas"}/${x.id}`, { method: "DELETE" }); avisar(esV ? "Vehículo dado de baja" : "Vivienda dada de baja"); setVer(null); refrescar(URL); }
    catch (e) { avisar((e as Error).message); } finally { setOcupado(null); }
  }

  const sinDpi = !yo.dpi;
  return (
    <Pantalla titulo="Vehículos y vivienda" sub="Registro, IVTM e IBI" volver="/mas">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={muelle} className="g ap-tarjeta" style={{ display: "flex", gap: 14, alignItems: "center", padding: "16px 18px" }}>
        <span style={{ width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", background: "color-mix(in srgb,#7c3aed 18%,transparent)", color: "#7c3aed", flexShrink: 0 }}><Landmark size={22} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>Hacienda del Estado Paniense</div>
          <div className="ap-sub" style={{ fontSize: 13, margin: 0 }}>{pendiente ? `Tienes ${pd(pendiente)} pendientes` : "Estás al corriente de pago"} · domiciliado en tu banco</div>
        </div>
      </motion.div>

      <div style={{ margin: "16px 0 12px" }}>
        <Segmentado id="bienes" valor={pestana} cambiar={setPestana} opciones={[{ v: "vehiculos", t: "Vehículos" }, { v: "viviendas", t: "Vivienda" }, { v: "recibos", t: "Recibos" }]} />
      </div>

      {!b ? <div className="g ap-vacio">{d.error || "Cargando…"}</div> : pestana === "vehiculos" ? <>
        {b.vehiculos.length ? <div className="g ap-lista">
          {b.vehiculos.map(v => { const I = ICONO_V[v.tipo]; return <Fila key={v.id} icono={<I size={18} />} color="#0a84ff" titulo={`${v.marca} ${v.modelo}`}
            sub={<span style={{ display: "inline-flex", gap: 8, alignItems: "center", marginTop: 4 }}><Matricula m={v.matricula} /></span>} derecha={`${pd(v.ivtm)}/año`} onClick={() => setVer(v)} />; })}
        </div> : <div className="g ap-vacio">No tienes vehículos matriculados.</div>}
        <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} disabled={sinDpi} onClick={abrirV}><Plus size={19} />Matricular un vehículo</button>
        <p className="ap-sub" style={{ fontSize: 12.5 }}>IVTM: 1,5 % del valor al año (mín. 30 Ᵽ, máx. 5.000 Ᵽ; ciclomotores 30 Ᵽ). Se cobra al matricular, por los trimestres que quedan, y cada 1 de enero.</p>
      </> : pestana === "viviendas" ? <>
        {b.viviendas.length ? <div className="g ap-lista">
          {b.viviendas.map(h => { const I = ICONO_H[h.tipo]; return <Fila key={h.id} icono={<I size={18} />} color="#34c759"
            titulo={<>{h.direccion}{h.habitual && <Star size={13} style={{ marginLeft: 6, color: "#ffcc00", verticalAlign: -1 }} fill="#ffcc00" />}</>}
            sub={`${h.lugar} · ${REGION_TXT[h.region] ?? h.region} · ${num(h.m2)} m²`} derecha={`${pd(h.ibi)}/trim.`} onClick={() => setVer(h)} />; })}
        </div> : <div className="g ap-vacio">No tienes viviendas inscritas.</div>}
        <button className="ap-btn" style={{ width: "100%", marginTop: 14 }} disabled={sinDpi} onClick={abrirH}><Plus size={19} />Inscribir una vivienda</button>
        <p className="ap-sub" style={{ fontSize: 12.5 }}>IBI: 0,5 % del valor catastral al año, en 4 recibos (1 de enero, abril, julio y octubre). El trimestre en que la inscribes no se paga.</p>
      </> : <Recibos lista={b.recibos} pagar={r => void pagar(r)} ocupado={ocupado} />}
      {sinDpi && <p className="ap-sub" style={{ textAlign: "center", fontSize: 13 }}>Necesitas un DPI para registrar bienes.</p>}

      {/* Matricular */}
      <Hoja abierta={nuevoV} cerrar={() => setNuevoV(false)} titulo="Matricular un vehículo">
        {b && <>
          <div className="ap-chips" style={{ marginBottom: 14 }}>
            {(Object.keys(b.tipos.vehiculo) as TipoV[]).map(t => { const I = ICONO_V[t]; return <button key={t} className="ap-chip g" aria-pressed={tv === t}
              style={tv === t ? { background: "var(--acento)", color: "#fff" } : undefined} onClick={() => setTv(t)}><I size={15} />{b.tipos.vehiculo[t].nombre}</button>; })}
          </div>
          <label className="ap-campo"><span>Marca</span><input className="ap-input" value={marca} maxLength={40} onChange={e => setMarca(e.target.value)} placeholder="Panault" /></label>
          <label className="ap-campo"><span>Modelo</span><input className="ap-input" value={modelo} maxLength={40} onChange={e => setModelo(e.target.value)} placeholder="Miga Sport" /></label>
          <label className="ap-campo"><span>Color (opcional)</span><input className="ap-input" value={color} maxLength={24} onChange={e => setColor(e.target.value)} placeholder="Tostado" /></label>
          <label className="ap-campo"><span>Valor del vehículo</span>
            <input className="ap-input" inputMode="numeric" value={valor ? num(valorN) : ""} onChange={e => setValor(e.target.value)} placeholder={lim ? `De ${num(lim.min)} a ${num(lim.max)} Ᵽ` : ""} />
            <small>Cuanto más caro, más IVTM.</small></label>
          <div className="g ap-lista" style={{ marginBottom: 14 }}>
            <Fila titulo="IVTM al año" derecha={<b>{pd(valorN || tv === "ciclomotor" ? ivtmAnual(tv, valorN) : 0)}</b>} flecha={false} />
            <Fila titulo={`Pagas ahora (${trimRestantes} de 4 trimestres)`} derecha={<b>{pd(valorN || tv === "ciclomotor" ? Math.max(1, Math.round(ivtmAnual(tv, valorN) * trimRestantes / 4)) : 0)}</b>} flecha={false} />
          </div>
          <button className="ap-btn" style={{ width: "100%" }} disabled={!!ocupado || !marca.trim() || !modelo.trim() || !lim || valorN < lim.min || valorN > lim.max} onClick={() => void matricular()}>
            {ocupado === "v" ? <Loader2 size={18} className="ap-gira" /> : <Car size={18} />}Matricular y pagar</button>
        </>}
      </Hoja>

      {/* Inscribir vivienda */}
      <Hoja abierta={nuevoH} cerrar={() => setNuevoH(false)} titulo="Inscribir una vivienda">
        {b && <>
          <div className="ap-chips" style={{ marginBottom: 14 }}>
            {(Object.keys(b.tipos.vivienda) as TipoH[]).map(t => { const I = ICONO_H[t]; return <button key={t} className="ap-chip g" aria-pressed={th === t}
              style={th === t ? { background: "var(--acento)", color: "#fff" } : undefined} onClick={() => setTh(t)}><I size={15} />{b.tipos.vivienda[t]}</button>; })}
          </div>
          <div style={{ marginBottom: 14 }}><Segmentado id="donde" valor={donde} cambiar={setDonde} opciones={[{ v: "ciudad", t: "Ciudad" }, { v: "pueblo", t: "Pueblo" }]} /></div>
          {donde === "ciudad"
            ? <label className="ap-campo"><span>Ciudad</span>
              <select className="ap-input" value={muni} onChange={e => setMuni(e.target.value)}>
                {munis.map(m => <option key={m.id} value={m.id}>{m.nombre} ({REGION_TXT[m.region] ?? m.region}) · {num(m.precioM2)} Ᵽ/m²</option>)}
              </select></label>
            : <>
              <label className="ap-campo"><span>Región</span>
                <select className="ap-input" value={regionP} onChange={e => setRegionP(e.target.value)}>
                  {Object.entries(REGION_TXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select></label>
              <label className="ap-campo"><span>Pueblo</span><input className="ap-input" value={pueblo} maxLength={40} onChange={e => setPueblo(e.target.value)} placeholder="Villamiga" />
                <small>Un pueblo vale el 60 % del m² de la capital de su región.</small></label>
            </>}
          <label className="ap-campo"><span>Dirección</span><input className="ap-input" value={dir} maxLength={80} onChange={e => setDir(e.target.value)} placeholder="Calle de la Miga, 12, 3.º B" /></label>
          <label className="ap-campo"><span>Metros cuadrados</span><input className="ap-input" inputMode="numeric" value={m2} onChange={e => setM2(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="90" /></label>
          <label className="ap-campo" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input type="checkbox" checked={habitual} onChange={e => setHabitual(e.target.checked)} style={{ width: 20, height: 20 }} /><span style={{ margin: 0 }}>Es mi vivienda habitual</span></label>
          <div className="g ap-lista" style={{ marginBottom: 14 }}>
            <Fila icono={<MapPin size={18} />} color="#34c759" titulo="Valor catastral" derecha={<b>{pd(catastral)}</b>} flecha={false} />
            <Fila titulo="IBI por trimestre" derecha={<b>{pd(catastral ? ibiTri(catastral) : 0)}</b>} flecha={false} />
          </div>
          <button className="ap-btn" style={{ width: "100%" }} disabled={!!ocupado || dir.trim().length < 3 || m2N < 15 || m2N > 2000 || (donde === "ciudad" ? !muni : pueblo.trim().length < 2)} onClick={() => void inscribir()}>
            {ocupado === "h" ? <Loader2 size={18} className="ap-gira" /> : <Home size={18} />}Inscribir vivienda</button>
        </>}
      </Hoja>

      {/* Ficha */}
      <Hoja abierta={!!ver} cerrar={() => setVer(null)} titulo={ver ? ("matricula" in ver ? `${ver.marca} ${ver.modelo}` : ver.direccion) : ""}>
        {ver && b && <>
          {"matricula" in ver ? <>
            <div style={{ textAlign: "center", margin: "4px 0 16px" }}><Matricula m={ver.matricula} /></div>
            <div className="g ap-lista">
              <Fila titulo="Tipo" derecha={b.tipos.vehiculo[ver.tipo].nombre} flecha={false} />
              {ver.color && <Fila titulo="Color" derecha={ver.color} flecha={false} />}
              <Fila titulo="Valor" derecha={pd(ver.valor)} flecha={false} />
              <Fila titulo="IVTM al año" derecha={pd(ver.ivtm)} flecha={false} />
              <Fila titulo="Matriculado" derecha={fecha(ver.alta)} flecha={false} />
            </div>
          </> : <div className="g ap-lista">
            <Fila titulo="Referencia catastral" derecha={<span className="ap-mono">{ver.referencia}</span>} flecha={false} />
            <Fila titulo="Tipo" derecha={b.tipos.vivienda[ver.tipo]} flecha={false} />
            <Fila titulo="Lugar" derecha={`${ver.lugar} (${REGION_TXT[ver.region] ?? ver.region})`} flecha={false} />
            <Fila titulo="Superficie" derecha={`${num(ver.m2)} m²`} flecha={false} />
            <Fila titulo="Valor catastral" derecha={pd(ver.valor)} flecha={false} />
            <Fila titulo="IBI por trimestre" derecha={pd(ver.ibi)} flecha={false} />
            <Fila titulo="Inscrita" derecha={fecha(ver.alta)} flecha={false} />
          </div>}
          <div className="ap-seccion">Recibos</div>
          <Recibos lista={b.recibos.filter(r => r.bien === ver.id)} pagar={r => void pagar(r)} ocupado={ocupado} />
          <button className="ap-btn ap-btn-2" style={{ width: "100%", marginTop: 14, color: "var(--mal, #ff3b30)" }} disabled={!!ocupado} onClick={() => void baja(ver)}>
            {ocupado === "baja" ? <Loader2 size={18} className="ap-gira" /> : <Trash2 size={18} />}{"matricula" in ver ? "Dar de baja el vehículo" : "Dar de baja la vivienda"}</button>
          <p className="ap-sub" style={{ fontSize: 12.5, textAlign: "center" }}>Los recibos ya emitidos siguen pendientes de pago.</p>
        </>}
      </Hoja>
    </Pantalla>
  );
}
