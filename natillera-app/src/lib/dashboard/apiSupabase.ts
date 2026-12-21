// Implementación del API contra Supabase.
// Reproduce la misma interfaz que `apiHttp` (backend Express).
//
// Los queries se apoyan en el schema portado desde SQLite:
//   tablas: socios, periodos, transacciones, prestamos, abonos_prestamos,
//           multas, movimientos_banco, movimientos
//   vistas: vw_saldo_por_socio, vw_matriz_ahorro, vw_matriz_actividades,
//           vw_liquidacion_anual, vw_totales_globales
//
// Cálculos derivados (mora, matriz de préstamos, resúmenes) se hacen en
// cliente porque no hay backend intermedio.

import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase, requireSupabaseEnv } from "@/lib/supabase/client";
import type {
  CargoActividad,
  InteresPendiente,
  PrestamoActivo,
  ResultadoEliminarPagoPrestamo,
  ResultadoCorregirPrestamo,
  CuadreCaja,
  CajaContada,
  RubroLiquidacion,
  RubroAjustable,
  Resumen,
  Socio,
  ConceptoMatriz,
  AhorroBloqueado,
  LineaReparto,
  PagoCelda,
  Matriz,
  MatrizPrestamos,
  ValidacionMensual,
  MarcaValidacion,
  HistorialRegistrado,
  AhorroSocio,
  ResultadoRetiro,
  MoraReporte,
  MoraAhorroReporte,
  Liquidacion,
  Banco,
  PeriodoResumen,
  Deudor,
  Moroso,
  HistorialSocio,
  Periodo,
  ExtractosPage,
  Extracto,
  PrestamoReferido,
  Referido,
  TasasPrestamo,
  EstadoExtracto,
  CategoriaBanco,
  SugerenciaConciliacion,
  LineaDesgloseExtracto,
  PrestamoDetallado,
  ExtractoDescarga,
  ResultadoDeshacerDesglose,
  ResultadoSugerencias,
  ParamsSugerenciasIA,
  RespuestaSugerenciasIA,
  ReglaBanco,
  Panel,
  FiltrosExtracto,
  Transaccion,
  NuevaTransaccion,
  DesglosePago,
  SimuladorParams,
  SimuladorResultado,
  TotalesGenerales,
  ActividadResumen,
  ActividadPatch,
  ActividadBoleta,
  ActividadDetalle,
  PagoPremio,
  ResultadoDesglose,
  PagoSinBanco,
  AporteActividad,
} from "./api";
import { CONCEPTOS_VALIDACION, type ConceptoValidacion } from "./api";
import { periodoPorCorte } from "./periodos";
import type { MovimientoBanco } from "@/lib/natillera/duplicadosBanco";

async function q<T>(builder: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  requireSupabaseEnv();
  const { data, error } = await builder;
  if (error) throw new Error(error.message);
  return (data ?? ([] as unknown as T)) as T;
}

function noImpl(fn: string): never {
  throw new Error(
    `apiSupabase: '${fn}' aún no está implementado. Cambia VITE_NAT_DATA_SOURCE=express o pídeme el port de este endpoint.`,
  );
}
// Reservado para futuros endpoints; silencia TS6133 mientras no haya ninguno pendiente.
void noImpl;

// -------------------- lecturas simples --------------------

async function socios(): Promise<Socio[]> {
  const filas = await q<any[]>(
    supabase
      .from("vw_saldo_por_socio")
      .select("*")
      .order("nombre", { ascending: true }),
  );
  return filas.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    tipo: r.tipo,
    estado: r.estado,
    cuota_sostenimiento: r.cuota_sostenimiento ?? 0,
    ahorro: r.ahorro ?? 0,
    actividades: r.actividades ?? 0,
    rifa_chance: r.rifa_chance ?? 0,
    intereses_pagados: r.intereses_pagados ?? 0,
    abonado_a_prestamos: r.abonado_a_prestamos ?? 0,
    prestamos_recibidos: r.prestamos_recibidos ?? 0,
    multas_pagadas: r.multas_pagadas ?? 0,
    total_aportado: r.total_aportado ?? 0,
    saldo_prestamos: r.saldo_prestamos ?? 0,
    saldo_referidos: Number(r.saldo_referidos ?? 0),
  }));
}

// -------------------- préstamos a referidos --------------------

async function prestamosReferidos(): Promise<PrestamoReferido[]> {
  requireSupabaseEnv();
  const filas = await q<any[]>(
    supabase.from("vw_prestamos_referidos").select("*").order("fecha_desembolso", { ascending: false }),
  );
  return filas.map((p) => ({
    ...p,
    monto_prestado: Number(p.monto_prestado),
    tasa_interes: Number(p.tasa_interes),
    saldo: Number(p.saldo),
    intereses_pagados: Number(p.intereses_pagados),
  }));
}

async function referidos(): Promise<Referido[]> {
  requireSupabaseEnv();
  return q<Referido[]>(
    supabase
      .from("socios")
      .select("id, nombre, identificacion, telefono, referido_por, estado")
      .eq("tipo", "referido")
      .order("nombre"),
  );
}

async function crearReferido(r: { nombre: string; identificacion?: string; telefono?: string; referido_por: number }) {
  requireSupabaseEnv();
  return q<{ id: number }>(
    supabase
      .from("socios")
      .insert({
        nombre: r.nombre.trim(),
        identificacion: r.identificacion?.trim() || null,
        telefono: r.telefono?.trim() || null,
        referido_por: r.referido_por,
        tipo: "referido",
        estado: "activo",
        cuota_sostenimiento: 0,
      })
      .select("id")
      .single(),
  );
}

async function tasasPrestamo(): Promise<TasasPrestamo> {
  requireSupabaseEnv();
  const filas = await q<{ clave: string; valor: number }[]>(
    supabase.from("configuracion_natillera").select("clave, valor").like("clave", "tasa_prestamo_%"),
  );
  const de = (c: string) => {
    const f = filas.find((x) => x.clave === c);
    return f ? Number(f.valor) : null;
  };
  return { socios: de("tasa_prestamo_socios"), referidos: de("tasa_prestamo_referidos") };
}

async function guardarTasa(tipo: "socios" | "referidos", valor: number) {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("configuracion_natillera")
    .update({ valor, actualizado_en: new Date().toISOString() })
    .eq("clave", `tasa_prestamo_${tipo}`);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

/** Préstamo entregado en efectivo (sin movimiento del banco). */
async function crearPrestamo(p: {
  socio_id: number;
  monto: number;
  fecha: string;
  intereses_descontados?: number;
  notas?: string;
  periodo_id?: number | null;
}) {
  requireSupabaseEnv();
  const r = await q<{ ok: true; prestamo_id: number; entregado: number }>(
    supabase.rpc("natillera_crear_prestamo", {
      p_socio_id: p.socio_id,
      p_monto: p.monto,
      p_fecha: p.fecha,
      p_intereses_descontados: p.intereses_descontados ?? 0,
      p_notas: p.notas ?? null,
    }),
  );
  if (p.periodo_id != null) {
    // La función de la base no recibe el mes: se le pone al préstamo y a sus
    // intereses descontados para que salgan en ese mes del Control de pagos.
    const [prest, abonos] = await Promise.all([
      q<{ transaccion_id: number | null }>(
        supabase.from("prestamos").select("transaccion_id").eq("id", r.prestamo_id).single(),
      ),
      q<{ transaccion_id: number | null }[]>(
        supabase.from("abonos_prestamos").select("transaccion_id").eq("prestamo_id", r.prestamo_id),
      ),
    ]);
    const ids = [prest.transaccion_id, ...abonos.map((a) => a.transaccion_id)].filter((x): x is number => x != null);
    if (ids.length > 0) {
      const { error } = await supabase.from("transacciones").update({ periodo_id: p.periodo_id }).in("id", ids);
      if (error) throw new Error(`El préstamo #${r.prestamo_id} quedó creado, pero sin mes: ${error.message}`);
    }
  }
  return r;
}

/** Salidas del banco aún sin conciliar (para entregar un préstamo por banco). */
async function egresosPendientes(): Promise<Extracto[]> {
  const r = await extractos({ banco: "Bancolombia", estado: "pendiente", limit: 300 });
  return r.filas.filter((f) => f.monto < 0);
}

async function periodos(): Promise<Periodo[]> {
  return q<Periodo[]>(
    supabase.from("periodos").select("*").order("orden", { ascending: true }),
  );
}

async function ahorrosPorPeriodo(): Promise<PeriodoResumen[]> {
  const ps = await periodos();
  const txs = await q<any[]>(
    supabase.from("transacciones").select("*").eq("concepto", "AHORRO"),
  );
  const agg = new Map<number, { total: number; n: number }>();
  for (const t of txs) {
    if (t.periodo_id == null || t.bloqueado) continue;
    const a = agg.get(t.periodo_id) ?? { total: 0, n: 0 };
    a.total += t.valor;
    a.n += 1;
    agg.set(t.periodo_id, a);
  }
  return ps.map((p) => {
    const a = agg.get(p.id) ?? { total: 0, n: 0 };
    return {
      id: p.id,
      nombre: p.nombre,
      orden: p.orden,
      fecha_corte_ahorro: p.fecha_corte_ahorro,
      ahorro: a.total,
      n_pagos: a.n,
    };
  });
}

/**
 * Préstamos escondidos mientras se actualizan (prestamos.oculto) y las
 * transacciones unidas a ellos (el desembolso y sus abonos/intereses). Antes
 * de correr supabase-ocultar-corregir-prestamos.sql la columna no existe: no
 * hay ocultos.
 */
async function prestamosOcultos(): Promise<{ prestamos: Set<number>; tx: Set<number> }> {
  const { data, error } = await supabase.from("prestamos").select("id, transaccion_id").eq("oculto", true);
  if (error || !data?.length) return { prestamos: new Set(), tx: new Set() };
  const filas = data as { id: number; transaccion_id: number | null }[];
  const ids = filas.map((p) => p.id);
  const abonos = await todasLasFilas<{ transaccion_id: number | null }>((desde, hasta) =>
    supabase.from("abonos_prestamos").select("transaccion_id").in("prestamo_id", ids).order("id").range(desde, hasta),
  );
  const tx = new Set<number>();
  for (const f of [...filas, ...abonos]) if (f.transaccion_id != null) tx.add(f.transaccion_id);
  return { prestamos: new Set(ids), tx };
}

async function deudores(conOcultos = false): Promise<Deudor[]> {
  const [todos, ocultos] = await Promise.all([
    q<any[]>(
      supabase
        .from("prestamos")
        // prestamos tiene dos relaciones con socios (deudor y responsable):
        // hay que decir cuál, o PostgREST responde "more than one relationship".
        .select("id, socio_id, monto_prestado, fecha_desembolso, socios!prestamos_socio_id_fkey(nombre)")
        .eq("estado", "activo")
        .gt("monto_prestado", 0),
    ),
    prestamosOcultos(),
  ]);
  const prestamos = conOcultos ? todos : todos.filter((p) => !ocultos.prestamos.has(p.id));
  const abonos = await q<any[]>(
    supabase.from("abonos_prestamos").select("prestamo_id, capital_pagado, intereses_pagados"),
  );
  const abonoByPrestamo = new Map<number, { capital: number; intereses: number }>();
  for (const a of abonos) {
    const acc = abonoByPrestamo.get(a.prestamo_id) ?? { capital: 0, intereses: 0 };
    acc.capital += a.capital_pagado ?? 0;
    acc.intereses += a.intereses_pagados ?? 0;
    abonoByPrestamo.set(a.prestamo_id, acc);
  }
  return prestamos
    .map((p) => {
      const acc = abonoByPrestamo.get(p.id) ?? { capital: 0, intereses: 0 };
      return {
        id: p.socio_id,
        nombre: p.socios?.nombre ?? "?",
        prestamo_id: p.id,
        monto_prestado: p.monto_prestado,
        saldo: p.monto_prestado - acc.capital,
        intereses_pagados: acc.intereses,
        fecha_desembolso: p.fecha_desembolso,
        oculto: ocultos.prestamos.has(p.id),
      };
    })
    .sort((a, b) => b.saldo - a.saldo);
}

// Totales sumados en la base (vw_banco_resumen): sumar en el navegador
// pasaba el tope de 1000 filas de la API y daba totales cortos.
async function bancos(): Promise<Banco[]> {
  const filas = await q<any[]>(supabase.from("vw_banco_resumen").select("*"));
  return filas.map((b) => ({
    banco: b.banco,
    n_movs: Number(b.n_movs),
    ingresos: Number(b.ingresos),
    egresos: Number(b.egresos),
    ingresos_natillera: Number(b.ingresos_natillera),
  }));
}

// -------------------- panel financiero (vistas agregadas) --------------------

async function panel(): Promise<Panel> {
  requireSupabaseEnv();
  const [f, periodos, conc] = await Promise.all([
    q<any>(supabase.from("vw_panel_financiero").select("*").single()),
    q<any[]>(supabase.from("vw_panel_ahorro_periodo").select("*").order("orden")),
    q<any[]>(supabase.from("vw_panel_conciliacion").select("*").eq("banco", "Bancolombia")),
  ]);
  const n = (v: unknown) => Number(v ?? 0);
  return {
    financiero: {
      socios_activos: n(f.socios_activos),
      ahorro: n(f.ahorro),
      actividades: n(f.actividades),
      rifa: n(f.rifa),
      intereses: n(f.intereses),
      multas: n(f.multas),
      prestamos_desembolsados: n(f.prestamos_desembolsados),
      abonos_prestamos: n(f.abonos_prestamos),
      ingresos: n(f.ingresos),
      egresos: n(f.egresos),
      cartera: n(f.cartera),
      caja_libros: n(f.caja_libros),
      rendimientos: n(f.rendimientos),
      saldo_banco: f.saldo_banco == null ? null : n(f.saldo_banco),
      fecha_saldo_banco: f.fecha_saldo_banco ?? null,
      ultimo_pago: f.ultimo_pago ?? null,
    },
    ahorroPeriodos: periodos.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      orden: p.orden,
      fecha_corte_ahorro: p.fecha_corte_ahorro ?? null,
      ahorro: n(p.ahorro),
      socios_pagaron: n(p.socios_pagaron),
    })),
    conciliacion: conc.map((c) => ({
      tipo: c.tipo,
      estado: c.estado,
      n: n(c.n),
      monto: n(c.monto),
      pendiente: n(c.pendiente),
    })),
  };
}

// Helpers de mes y 30 días: formateo YYYY-MM-DD para los filtros de Supabase.
function inicioMesISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function hace30DiasISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

async function resumen(): Promise<Resumen> {
  // Totales desde vistas agregadas: traer todas las transacciones pasaba el
  // tope de 1000 filas de la API y los totales salían cortos.
  const [fin, bs, pendientesResp, alDiaMesRaw, activaResp, prestamosActivos] = await Promise.all([
    q<any>(supabase.from("vw_panel_financiero").select("*").single()),
    q<any[]>(supabase.from("vw_banco_resumen").select("banco")),
    supabase
      .from("vw_extracto_estado")
      .select("id", { count: "exact", head: true })
      .is("socio_id", null)
      .is("detalle_origen", null)
      .eq("n_transacciones", 0),
    q<any[]>(
      supabase
        .from("transacciones")
        .select("*")
        .eq("concepto", "AHORRO")
        .gte("fecha_pago", inicioMesISO()),
    ),
    q<any[]>(
      supabase
        .from("vw_actividades_resumen")
        .select("id, nombre, boletas_pagadas, boletas_asignadas, estado, fecha_evento")
        .eq("estado", "activa")
        // La rifa polla es otro rubro: el indicador es de actividades.
        .neq("tipo", "rifa_polla")
        .not("nombre", "ilike", "Rifa polla%")
        .order("fecha_evento", { ascending: false })
        .limit(1),
    ),
    q<any[]>(
      supabase
        .from("prestamos")
        .select("id, fecha_desembolso")
        .eq("estado", "activo")
        .gt("monto_prestado", 0),
    ),
  ]);
  if (pendientesResp.error) throw new Error(pendientesResp.error.message);
  const pendientes_conciliar = pendientesResp.count ?? 0;

  // Préstamos sin abono reciente: para cada activo, traer MAX(fecha_abono) y filtrar en JS.
  // Un solo query a abonos_prestamos agrupado por prestamo_id es la forma más barata.
  let prestamos_sin_abono_reciente = 0;
  const ocultos = await prestamosOcultos();
  const prestamosVisibles = prestamosActivos.filter((p) => !ocultos.prestamos.has(p.id));
  if (prestamosVisibles.length > 0) {
    const ids = prestamosVisibles.map((p) => p.id);
    const abonos = await q<any[]>(
      supabase
        .from("abonos_prestamos")
        .select("prestamo_id, fecha_abono")
        .in("prestamo_id", ids),
    );
    const ultimoAbono = new Map<number, string>();
    for (const a of abonos) {
      const prev = ultimoAbono.get(a.prestamo_id);
      if (!prev || a.fecha_abono > prev) ultimoAbono.set(a.prestamo_id, a.fecha_abono);
    }
    const limite = hace30DiasISO();
    prestamos_sin_abono_reciente = prestamosVisibles.filter((p) => {
      const ultimo = ultimoAbono.get(p.id) ?? p.fecha_desembolso;
      return ultimo < limite;
    }).length;
  }

  const n = (v: unknown) => Number(v ?? 0);
  const ahorros = n(fin.ahorro);
  const actividades = n(fin.actividades);
  const rifa = n(fin.rifa);
  const intereses = n(fin.intereses);
  const prestamos_desembolsados = n(fin.prestamos_desembolsados);
  const abonos_prestamos_tot = n(fin.abonos_prestamos);
  const multas_tot = n(fin.multas);
  const deuda_pendiente = n(fin.cartera);
  const total_aportado = n(fin.ingresos);
  const socios_activos = n(fin.socios_activos);
  const al_dia_mes = {
    al_dia: new Set(alDiaMesRaw.filter((t) => !t.bloqueado).map((t) => t.socio_id).filter(Boolean)).size,
    total: socios_activos,
  };
  const activa = activaResp[0];
  const actividad_activa = activa
    ? {
        id: activa.id as number,
        nombre: activa.nombre as string,
        pagadas: (activa.boletas_pagadas ?? 0) as number,
        total: (activa.boletas_asignadas ?? 0) as number,
      }
    : null;
  return {
    socios_activos,
    cuentas_admin: n(fin.cuentas_admin),
    n_transacciones: n(fin.n_transacciones),
    n_bancos: new Set(bs.map((b) => b.banco)).size,
    pendientes_conciliar,
    ahorros,
    actividades,
    rifa,
    intereses,
    prestamos_desembolsados,
    abonos_prestamos: abonos_prestamos_tot,
    multas: multas_tot,
    deuda_pendiente,
    utilidad_ciclo: intereses + multas_tot + rifa,
    total_aportado,
    al_dia_mes,
    actividad_activa,
    prestamos_sin_abono_reciente,
  };
}

async function matrizAhorro(): Promise<Matriz> {
  const filas = await q<any[]>(
    supabase.from("vw_matriz_ahorro").select("*").order("orden_periodo"),
  );
  return armarMatriz(filas);
}

async function matrizActividades(): Promise<Matriz> {
  const filas = await q<any[]>(
    supabase.from("vw_matriz_actividades").select("*").order("orden_periodo"),
  );
  return armarMatriz(filas);
}

/**
 * Socio por periodo de un concepto (rifa chance, préstamos, intereses…). No
 * hay vista en la base: se arma con las transacciones del concepto, con el
 * mismo formato de las otras matrices (todos los periodos, solo socios tipo
 * persona).
 */
async function matrizConcepto(concepto: ConceptoMatriz): Promise<Matriz> {
  requireSupabaseEnv();
  type Fila = { id: number; socio_id: number; periodo_id: number | null; valor: number; socios: { nombre: string; tipo: string } | null };
  const [ps, todos, ocultos] = await Promise.all([
    q<{ id: number; nombre: string; orden: number }[]>(supabase.from("periodos").select("id, nombre, orden").order("orden")),
    todasLasFilas<Fila>((desde, hasta) =>
      supabase
        .from("transacciones")
        .select("id, socio_id, periodo_id, valor, socios(nombre, tipo)")
        .eq("concepto", concepto)
        .order("id")
        .range(desde, hasta),
    ),
    concepto === "RIFA_CHANCE" ? Promise.resolve(null) : prestamosOcultos(),
  ]);
  // Lo de préstamos escondidos no sale en Control de pagos.
  const pagos = ocultos ? todos.filter((t) => !ocultos.tx.has(t.id)) : todos;
  const periodo = new Map(ps.map((p) => [p.id, p]));
  const suma = new Map<string, { socio_id: number; nombre: string; periodo: string; orden_periodo: number; valor: number }>();
  for (const t of pagos) {
    const p = t.periodo_id != null ? periodo.get(t.periodo_id) : undefined;
    if (!p || t.socios?.tipo !== "persona") continue;
    const k = `${t.socio_id}|${p.id}`;
    const f = suma.get(k) ?? { socio_id: t.socio_id, nombre: t.socios.nombre, periodo: p.nombre, orden_periodo: p.orden, valor: 0 };
    f.valor += Number(t.valor);
    suma.set(k, f);
  }
  const m = armarMatriz([...suma.values()]);
  // Todos los periodos, aunque no haya pagos (como en las vistas de la base).
  return { ...m, meses: ps.map((p) => ({ nombre: p.nombre, orden: p.orden })) };
}

/** Pagos de un socio en un concepto y mes, con su unión al banco y sus boletas. */
async function pagosDeCelda(socioId: number, concepto: string, periodoId: number): Promise<PagoCelda[]> {
  requireSupabaseEnv();
  type Fila = {
    id: number;
    valor: number;
    fecha_pago: string | null;
    notas: string | null;
    conciliaciones: { extracto_id: number; valor: number }[] | null;
    actividad_boletas: { id: number }[] | null;
    bloqueado?: boolean;
  };
  const filas = await q<Fila[]>(
    supabase
      .from("transacciones")
      .select(
        // "*" y no la lista de columnas: así funciona antes y después de crear la columna "bloqueado".
        "*, conciliaciones(extracto_id, valor), actividad_boletas!actividad_boletas_transaccion_id_fkey(id)",
      )
      .eq("socio_id", socioId)
      .eq("concepto", concepto)
      .eq("periodo_id", periodoId)
      .order("fecha_pago")
      .order("id"),
  );
  return filas.map((f) => ({
    id: f.id,
    valor: Number(f.valor),
    fecha_pago: f.fecha_pago,
    notas: f.notas,
    banco: (f.conciliaciones ?? []).map((c) => ({ extracto_id: c.extracto_id, valor: Number(c.valor) })),
    boletas: (f.actividad_boletas ?? []).length,
    bloqueado: f.bloqueado === true,
  }));
}

// -------------------- intereses pendientes (Control de pagos → IP) --------------------

const FALTA_IP = "Falta correr en Supabase el archivo supabase-intereses-pendientes.sql para registrar intereses pendientes.";
const faltaTablaIP = (m: string) => /intereses_pendientes/.test(m) && /(does not exist|schema cache|could not find)/i.test(m);

/** Intereses pendientes (sin pagar) por socio y mes. Sin la tabla aún, la matriz queda vacía. */
async function matrizInteresesPendientes(): Promise<Matriz> {
  requireSupabaseEnv();
  const ps = await q<{ id: number; nombre: string; orden: number }[]>(
    supabase.from("periodos").select("id, nombre, orden").order("orden"),
  );
  const { data, error } = await supabase
    .from("intereses_pendientes")
    .select("socio_id, periodo_id, valor, socios(nombre, tipo)")
    .eq("estado", "pendiente");
  if (error) {
    if (faltaTablaIP(error.message)) return { meses: ps.map((p) => ({ nombre: p.nombre, orden: p.orden })), socios: [] };
    throw new Error(error.message);
  }
  type Fila = { socio_id: number; periodo_id: number; valor: number; socios: { nombre: string; tipo: string } | null };
  const periodo = new Map(ps.map((p) => [p.id, p]));
  const suma = new Map<string, { socio_id: number; nombre: string; periodo: string; orden_periodo: number; valor: number }>();
  for (const t of (data ?? []) as unknown as Fila[]) {
    const p = periodo.get(t.periodo_id);
    if (!p || t.socios?.tipo !== "persona") continue;
    const k = `${t.socio_id}|${p.id}`;
    const f = suma.get(k) ?? { socio_id: t.socio_id, nombre: t.socios.nombre, periodo: p.nombre, orden_periodo: p.orden, valor: 0 };
    f.valor += Number(t.valor);
    suma.set(k, f);
  }
  const m = armarMatriz([...suma.values()]);
  return { ...m, meses: ps.map((p) => ({ nombre: p.nombre, orden: p.orden })) };
}

/**
 * Cuadre de caja: lo recaudado (fuentes), dónde debe estar (prestado, banco,
 * efectivo) y el saldo del banco con lo que aún no se ha registrado.
 */
async function cuadreCaja(): Promise<CuadreCaja> {
  requireSupabaseEnv();
  type Tx = { id: number; tipo: string; concepto: string; valor: number; bloqueado?: boolean };
  type Mov = {
    id: number;
    fecha: string | null;
    monto: number;
    saldo_cuenta: number | null;
    estado: string;
    categoria: string | null;
    valor_pendiente: number | null;
  };
  const [f, txs, conc, movs] = await Promise.all([
    q<any>(supabase.from("vw_panel_financiero").select("*").single()),
    todasLasFilas<Tx>((d, h) => supabase.from("transacciones").select("*").order("id").range(d, h)),
    todasLasFilas<{ transaccion_id: number }>((d, h) =>
      supabase.from("conciliaciones").select("transaccion_id").order("transaccion_id").range(d, h),
    ),
    todasLasFilas<Mov>((d, h) =>
      supabase
        .from("vw_extracto_estado")
        .select("id, fecha, monto, saldo_cuenta, estado, categoria, valor_pendiente")
        .eq("banco", "Bancolombia")
        .order("fecha")
        .order("id")
        .range(d, h),
    ),
  ]);
  const n = (v: unknown) => Number(v ?? 0);
  const conBanco = new Set(conc.map((c) => c.transaccion_id));
  let enBanco = 0;
  let enEfectivo = 0;
  let bloqueado = 0;
  for (const t of txs) {
    const v = (t.tipo === "egreso" ? -1 : 1) * n(t.valor);
    if (conBanco.has(t.id)) enBanco += v;
    else enEfectivo += v;
    if (t.bloqueado && t.concepto === "AHORRO") bloqueado += n(t.valor);
  }

  let rend = 0;
  let gastos = 0;
  let personal = 0;
  let sinRegistrar = 0;
  let nSinRegistrar = 0;
  for (const m of movs) {
    const monto = n(m.monto);
    if (m.categoria === "rendimiento_bancario") rend += monto;
    else if (m.categoria === "gasto_bancario") gastos -= monto;
    else if (m.estado === "personal") personal += monto;
    else if ((m.estado === "pendiente" || m.estado === "parcial") && n(m.valor_pendiente) > 0) {
      sinRegistrar += Math.sign(monto) * n(m.valor_pendiente);
      nSinRegistrar++;
    }
  }
  // Saldo: el último que trajo el extracto más lo que se cargó después.
  let iUlt = -1;
  for (let i = movs.length - 1; i >= 0; i--) {
    if (movs[i].saldo_cuenta != null && movs[i].fecha) {
      iUlt = i;
      break;
    }
  }
  const ult = iUlt >= 0 ? movs[iUlt] : null;
  const saldo = ult ? n(ult.saldo_cuenta) + movs.slice(iUlt + 1).reduce((t, m) => t + n(m.monto), 0) : null;
  const primero = movs[0];
  const saldoInicial = primero && primero.saldo_cuenta != null ? n(primero.saldo_cuenta) - n(primero.monto) : null;

  return {
    fuentes: {
      ahorro: n(f.ahorro),
      ahorro_bloqueado: bloqueado,
      rifa: n(f.rifa),
      premios: n(f.premios),
      actividades: n(f.actividades),
      intereses: n(f.intereses),
      multas: n(f.multas),
      rendimientos_banco: rend,
      gastos_banco: gastos,
    },
    prestado: n(f.cartera),
    en_banco: enBanco + rend - gastos,
    en_efectivo: enEfectivo,
    banco: {
      saldo,
      fecha: movs.length ? movs[movs.length - 1].fecha : null,
      ultimo_saldo_extracto: ult ? n(ult.saldo_cuenta) : null,
      fecha_ultimo_saldo: ult?.fecha ?? null,
      saldo_inicial: saldoInicial,
      fecha_inicial: primero?.fecha ?? null,
      personal,
      sin_registrar: sinRegistrar,
      n_sin_registrar: nSinRegistrar,
    },
  };
}

/** Mes desde el que le tocan utilidades al socio (null = desde el inicio). */
async function liquidaDesde(socioId: number, periodoId: number | null): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const { error } = await supabase.from("socios").update({ liquida_desde_periodo_id: periodoId }).eq("id", socioId);
  if (error) {
    throw new Error(
      /liquida_desde/.test(error.message)
        ? "Falta correr en Supabase el archivo supabase-utilidades-desde-mes.sql."
        : error.message,
    );
  }
  return { ok: true };
}

/** Socios marcados como listos en Control de pagos; null si falta el SQL. */
async function sociosListos(): Promise<Set<number> | null> {
  requireSupabaseEnv();
  const { data, error } = await supabase.from("socios").select("id").eq("listo_control", true);
  if (error) {
    if (/listo_control/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return new Set((data ?? []).map((s: { id: number }) => s.id));
}

async function marcarListo(socioId: number, listo: boolean): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const { error } = await supabase.from("socios").update({ listo_control: listo }).eq("id", socioId);
  if (error) {
    throw new Error(
      /listo_control/.test(error.message)
        ? "Falta correr en Supabase el archivo supabase-socios-listos.sql para marcar socios listos."
        : error.message,
    );
  }
  return { ok: true };
}

const FALTA_ACEPTADA = "Falta correr en Supabase el archivo supabase-liquidacion-aceptada.sql para marcar liquidaciones aceptadas.";

/** Socios que ya aceptaron su liquidación para pago (id → fecha); null si falta el SQL. */
async function liquidacionesAceptadas(): Promise<Map<number, string> | null> {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("socios")
    .select("id, liquidacion_aceptada_en")
    .not("liquidacion_aceptada_en", "is", null);
  if (error) {
    if (/liquidacion_aceptada_en/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return new Map(
    (data ?? []).map((s: { id: number; liquidacion_aceptada_en: string }) => [s.id, s.liquidacion_aceptada_en]),
  );
}

const FALTA_PAGADA = "Falta correr en Supabase el archivo supabase-cuadre-liquidacion.sql para marcar liquidaciones pagadas.";

/** Socios a los que ya se les pagó la liquidación; null si falta el SQL. */
async function liquidacionesPagadas(): Promise<Set<number> | null> {
  requireSupabaseEnv();
  const { data, error } = await supabase.from("socios").select("id").not("liquidacion_pagada_en", "is", null);
  if (error) {
    if (/liquidacion_pagada_en/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return new Set((data ?? []).map((s: { id: number }) => s.id));
}

async function marcarLiquidacionPagada(socioId: number, pagada: boolean): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("socios")
    .update({ liquidacion_pagada_en: pagada ? new Date().toISOString() : null })
    .eq("id", socioId);
  if (error) throw new Error(/liquidacion_pagada_en/.test(error.message) ? FALTA_PAGADA : error.message);
  return { ok: true };
}

/** Lo contado en caja (configuracion_natillera: caja_banco y caja_efectivo). */
async function cajaContada(): Promise<CajaContada> {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("configuracion_natillera")
    .select("clave, valor, descripcion")
    .in("clave", ["caja_banco", "caja_efectivo"]);
  if (error) throw new Error(error.message);
  const fila = (c: string) => (data ?? []).find((x: { clave: string }) => x.clave === c) as
    | { valor: number | string; descripcion: string | null }
    | undefined;
  const b = fila("caja_banco");
  const e = fila("caja_efectivo");
  return {
    banco: b ? Number(b.valor) : null,
    efectivo: e ? Number(e.valor) : null,
    efectivoQuien: e?.descripcion ?? null,
  };
}

async function guardarCaja(clave: "caja_banco" | "caja_efectivo", valor: number, descripcion?: string): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const fila: { clave: string; valor: number; actualizado_en: string; descripcion?: string } = {
    clave,
    valor,
    actualizado_en: new Date().toISOString(),
  };
  if (descripcion !== undefined) fila.descripcion = descripcion;
  const { error } = await supabase.from("configuracion_natillera").upsert(fila, { onConflict: "clave" });
  if (error) throw new Error(error.message);
  return { ok: true };
}

async function marcarLiquidacionAceptada(socioId: number, aceptada: boolean): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("socios")
    .update({ liquidacion_aceptada_en: aceptada ? new Date().toISOString() : null })
    .eq("id", socioId);
  if (error) throw new Error(/liquidacion_aceptada_en/.test(error.message) ? FALTA_ACEPTADA : error.message);
  return { ok: true };
}

/** Rubros que no le cuentan al socio en la liquidación (quedan para la casa). */
/** Ajusta a mano una utilidad del socio en su liquidación (null = vuelve a lo calculado). */
async function ajustarUtilidad(socioId: number, rubro: RubroAjustable, valor: number | null, motivo?: string): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const falta = (m: string) =>
    /ajuste_utilidades/.test(m) ? "Falta correr en Supabase el archivo supabase-ajuste-utilidades.sql para ajustar utilidades." : m;
  const { data, error } = await supabase.from("socios").select("ajuste_utilidades").eq("id", socioId).single();
  if (error) throw new Error(falta(error.message));
  const ajuste: Record<string, number | string> = { ...((data as { ajuste_utilidades: Record<string, number | string> | null }).ajuste_utilidades ?? {}) };
  if (valor == null) {
    delete ajuste[rubro];
    delete ajuste[`motivo_${rubro}`];
  } else {
    ajuste[rubro] = Math.round(valor);
    if (motivo?.trim()) ajuste[`motivo_${rubro}`] = motivo.trim();
    else delete ajuste[`motivo_${rubro}`];
  }
  const upd = await supabase.from("socios").update({ ajuste_utilidades: ajuste }).eq("id", socioId);
  if (upd.error) throw new Error(falta(upd.error.message));
  return { ok: true };
}

async function rubrosLiquidacion(socioId: number, sin: RubroLiquidacion[]): Promise<{ ok: true }> {
  requireSupabaseEnv();
  const { error } = await supabase.from("socios").update({ liquida_sin: sin }).eq("id", socioId);
  if (error) {
    throw new Error(
      /liquida_sin/.test(error.message)
        ? "Falta correr en Supabase el archivo supabase-rubros-liquidacion.sql para quitar rubros."
        : error.message,
    );
  }
  return { ok: true };
}

/** Total de intereses pendientes registrados (sin pagar) por socio. Sin la tabla aún, vacío. */
async function interesesPendientesPorSocio(): Promise<Map<number, number>> {
  requireSupabaseEnv();
  const { data, error } = await supabase.from("intereses_pendientes").select("socio_id, valor").eq("estado", "pendiente");
  if (error) {
    if (faltaTablaIP(error.message)) return new Map();
    throw new Error(error.message);
  }
  const m = new Map<number, number>();
  for (const f of (data ?? []) as { socio_id: number; valor: number }[]) m.set(f.socio_id, (m.get(f.socio_id) ?? 0) + Number(f.valor));
  return m;
}

async function interesesPendientesDeCelda(socioId: number, periodoId: number): Promise<InteresPendiente[]> {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("intereses_pendientes")
    .select("id, socio_id, prestamo_id, periodo_id, valor, fecha, notas, estado, pagado_en")
    .eq("socio_id", socioId)
    .eq("periodo_id", periodoId)
    .order("id");
  if (error) {
    if (faltaTablaIP(error.message)) return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as InteresPendiente[]).map((r) => ({ ...r, valor: Number(r.valor) }));
}

async function crearInteresPendiente(d: {
  socio_id: number;
  periodo_id: number;
  valor: number;
  prestamo_id?: number | null;
  notas?: string;
}) {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("intereses_pendientes")
    .insert({
      socio_id: d.socio_id,
      periodo_id: d.periodo_id,
      valor: d.valor,
      prestamo_id: d.prestamo_id ?? null,
      notas: d.notas?.trim() ? d.notas.trim() : null,
    })
    .select("id")
    .single();
  if (error) throw new Error(faltaTablaIP(error.message) ? FALTA_IP : error.message);
  return data as { id: number };
}

async function marcarInteresPendiente(id: number, estado: "pendiente" | "pagado") {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("intereses_pendientes")
    .update({ estado, pagado_en: estado === "pagado" ? new Date().toISOString().slice(0, 10) : null })
    .eq("id", id);
  if (error) throw new Error(faltaTablaIP(error.message) ? FALTA_IP : error.message);
  return { ok: true as const };
}

async function borrarInteresPendiente(id: number) {
  requireSupabaseEnv();
  const { error } = await supabase.from("intereses_pendientes").delete().eq("id", id);
  if (error) throw new Error(faltaTablaIP(error.message) ? FALTA_IP : error.message);
  return { ok: true as const };
}

// -------------------- deuda de actividades (cargos_actividades) --------------------

/** Lo que cada socio debe de actividades por mes (cargos pendientes). */
async function matrizDeudaActividades(): Promise<Matriz> {
  requireSupabaseEnv();
  type Fila = { socio_id: number; periodo_id: number | null; valor: number; socios: { nombre: string; tipo: string } | null };
  const [ps, res] = await Promise.all([
    q<{ id: number; nombre: string; orden: number }[]>(supabase.from("periodos").select("id, nombre, orden").order("orden")),
    supabase.from("cargos_actividades").select("socio_id, periodo_id, valor, socios(nombre, tipo)").eq("estado", "pendiente"),
  ]);
  if (res.error) throw new Error(res.error.message);
  // PostgREST tipa el embebido como arreglo; aquí es uno a uno.
  const filas = (res.data ?? []) as unknown as Fila[];
  const periodo = new Map(ps.map((p) => [p.id, p]));
  const suma = new Map<string, { socio_id: number; nombre: string; periodo: string; orden_periodo: number; valor: number }>();
  for (const t of filas) {
    const p = t.periodo_id != null ? periodo.get(t.periodo_id) : undefined;
    if (!p || t.socios?.tipo !== "persona") continue;
    const k = `${t.socio_id}|${p.id}`;
    const f = suma.get(k) ?? { socio_id: t.socio_id, nombre: t.socios.nombre, periodo: p.nombre, orden_periodo: p.orden, valor: 0 };
    f.valor += Number(t.valor);
    suma.set(k, f);
  }
  const m = armarMatriz([...suma.values()]);
  return { ...m, meses: ps.map((p) => ({ nombre: p.nombre, orden: p.orden })) };
}

async function cargosActividadDeCelda(socioId: number, periodoId: number): Promise<CargoActividad[]> {
  requireSupabaseEnv();
  const filas = await q<CargoActividad[]>(
    supabase
      .from("cargos_actividades")
      .select("id, socio_id, periodo_id, valor, descripcion, fecha_cargo, fecha_pago, estado")
      .eq("socio_id", socioId)
      .eq("periodo_id", periodoId)
      .neq("estado", "anulada")
      .order("id"),
  );
  return filas.map((r) => ({ ...r, valor: Number(r.valor) }));
}

async function crearCargoActividad(d: { socio_id: number; periodo_id: number; valor: number; descripcion?: string }) {
  requireSupabaseEnv();
  return q<{ id: number }>(
    supabase
      .from("cargos_actividades")
      .insert({
        socio_id: d.socio_id,
        periodo_id: d.periodo_id,
        valor: d.valor,
        descripcion: d.descripcion?.trim() ? d.descripcion.trim() : null,
        fecha_cargo: new Date().toISOString().slice(0, 10),
      })
      .select("id")
      .single(),
  );
}

async function marcarCargoActividad(id: number, estado: "pendiente" | "pagada") {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("cargos_actividades")
    .update({ estado, fecha_pago: estado === "pagada" ? new Date().toISOString().slice(0, 10) : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function borrarCargoActividad(id: number) {
  requireSupabaseEnv();
  const { error } = await supabase.from("cargos_actividades").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

/** Elimina un abono o pago de intereses (natillera_eliminar_pago_prestamo). */
async function eliminarPagoPrestamo(transaccionId: number, motivo?: string): Promise<ResultadoEliminarPagoPrestamo> {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_eliminar_pago_prestamo", {
    p_transaccion_id: transaccionId,
    p_motivo: motivo?.trim() ? motivo.trim() : null,
  });
  if (error) {
    if (/natillera_eliminar_pago_prestamo/.test(error.message) && /(find|exist)/i.test(error.message)) {
      throw new Error("Falta correr en Supabase el archivo supabase-eliminar-pago-prestamo.sql para eliminar abonos.");
    }
    throw new Error(error.message);
  }
  return data as ResultadoEliminarPagoPrestamo;
}

const FALTA_SQL_OCULTAR = "Falta correr en Supabase el archivo supabase-ocultar-corregir-prestamos.sql.";

/** Esconde (o vuelve a mostrar) todos los préstamos de un socio. */
async function ocultarPrestamosSocio(socioId: number, oculto: boolean): Promise<{ prestamos: number }> {
  requireSupabaseEnv();
  const { data, error } = await supabase.from("prestamos").update({ oculto }).eq("socio_id", socioId).select("id");
  if (error) throw new Error(/oculto/.test(error.message) ? FALTA_SQL_OCULTAR : error.message);
  return { prestamos: data?.length ?? 0 };
}

/** Corrige el valor de un préstamo mal digitado (natillera_corregir_monto_prestamo). */
async function corregirMontoPrestamo(prestamoId: number, monto: number, motivo?: string): Promise<ResultadoCorregirPrestamo> {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_corregir_monto_prestamo", {
    p_prestamo_id: prestamoId,
    p_monto: monto,
    p_motivo: motivo?.trim() ? motivo.trim() : null,
  });
  if (error) {
    if (/natillera_corregir_monto_prestamo/.test(error.message) && /(find|exist)/i.test(error.message)) {
      throw new Error(FALTA_SQL_OCULTAR);
    }
    throw new Error(error.message);
  }
  return data as ResultadoCorregirPrestamo;
}

/**
 * Reparte, mueve, corrige o quita un pago (natillera_repartir_pago). La 1ª
 * línea se queda con el pago; las demás crean pagos nuevos; sin líneas lo quita.
 */
async function repartirPago(id: number, lineas: LineaReparto[]) {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_repartir_pago", { p_transaccion_id: id, p_lineas: lineas });
  if (error) {
    if (/natillera_repartir_pago/.test(error.message) && /(find|exist)/i.test(error.message)) {
      throw new Error("Falta correr en Supabase el archivo supabase-repartir-pago.sql para poder repartir pagos.");
    }
    throw new Error(error.message);
  }
  return data as { ok: true; transacciones: number[] };
}

/**
 * Pagos de ahorro bloqueados (no suman). Si la columna aún no existe en la
 * base (falta correr supabase-bloquear-ahorro.sql), no hay ninguno.
 */
async function ahorrosBloqueados(): Promise<AhorroBloqueado[]> {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("transacciones")
    .select("id, socio_id, periodo_id, valor")
    .eq("concepto", "AHORRO")
    .eq("bloqueado", true);
  if (error) {
    if (/bloqueado/.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map((t) => ({ id: t.id, socio_id: t.socio_id, periodo_id: t.periodo_id, valor: Number(t.valor) }));
}

/** Bloquea o desbloquea ahorros de un socio: unos pagos (ids) o todos (null). */
async function bloquearAhorro(socioId: number, ids: number[] | null, bloquear: boolean) {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_bloquear_ahorro", {
    p_socio_id: socioId,
    p_ids: ids,
    p_bloquear: bloquear,
  });
  if (error) {
    if (/natillera_bloquear_ahorro/.test(error.message) && /(find|exist)/i.test(error.message)) {
      throw new Error("Falta correr en Supabase el archivo supabase-bloquear-ahorro.sql para poder bloquear ahorros.");
    }
    throw new Error(error.message);
  }
  return data as { ok: true; cambiados: number; valor: number };
}

/**
 * Validación mes a mes: suma por periodo (fila) de ahorro, rifa, intereses,
 * préstamos entregados, actividades y abonos (columnas). Con socioId, solo
 * ese socio. Un pago sin periodo cuenta en el mes de su corte.
 */
async function validacionMensual(socioId: number | null): Promise<ValidacionMensual> {
  requireSupabaseEnv();
  type Fila = { periodo_id: number | null; concepto: ConceptoValidacion; valor: number; fecha_pago: string | null; bloqueado?: boolean };
  const [ps, todas, ocultos] = await Promise.all([
    q<Periodo[]>(supabase.from("periodos").select("*").order("orden")),
    todasLasFilas<Fila & { id: number }>((desde, hasta) => {
      let consulta = supabase
        .from("transacciones")
        .select("*")
        .in("concepto", [...CONCEPTOS_VALIDACION]);
      if (socioId != null) consulta = consulta.eq("socio_id", socioId);
      return consulta.order("id").range(desde, hasta);
    }),
    prestamosOcultos(),
  ]);
  const txs = todas.filter((t) => !ocultos.tx.has(t.id));
  const meses = ps.map((p) => ({ id: p.id, nombre: p.nombre, orden: p.orden, valores: {} as ValidacionMensual["meses"][number]["valores"] }));
  const porId = new Map(meses.map((m) => [m.id, m]));
  for (const t of txs) {
    if (t.bloqueado) continue; // ahorro bloqueado: no suma
    const id = t.periodo_id ?? (t.fecha_pago ? periodoPorCorte(t.fecha_pago, ps)?.id : undefined);
    const mes = id != null ? porId.get(id) : undefined;
    if (!mes) continue;
    mes.valores[t.concepto] = (mes.valores[t.concepto] ?? 0) + Number(t.valor);
  }
  return { meses: meses.map(({ id, nombre, orden, valores }) => ({ periodo_id: id, nombre, orden, valores })) };
}

/** Cuenta lo que el socio tiene registrado (pagos, préstamos, boletas…). */
async function historialRegistrado(socioId: number): Promise<HistorialRegistrado> {
  requireSupabaseEnv();
  const contar = async (tabla: string, columna: string) => {
    const { count, error } = await supabase
      .from(tabla)
      .select("*", { count: "exact", head: true })
      .eq(columna, socioId);
    if (error) throw new Error(error.message);
    // Sin conteo no se sabe si tiene historial: mejor no dejar borrar.
    if (count == null) throw new Error(`No se pudo revisar ${tabla} del socio; intenta de nuevo.`);
    return count;
  };
  const [pagos, prestamos, boletas, auditoria, responsable, recomendados, banco] = await Promise.all([
    contar("transacciones", "socio_id"),
    contar("prestamos", "socio_id"),
    contar("actividad_boletas", "socio_id"),
    contar("movimientos", "socio_id"),
    contar("prestamos", "responsable_socio_id"),
    contar("socios", "referido_por"),
    contar("movimientos_banco", "socio_id"),
  ]);
  return { pagos, prestamos, boletas, auditoria, referidos: responsable + recomendados, banco };
}

/**
 * Borra un socio de la base, solo si no tiene nada registrado. Con pagos,
 * préstamos o boletas el borrado arrastraría esa plata (se pierde de los
 * totales y del banco), así que se rechaza: a ese socio se le retira.
 */
async function eliminarSocio(socioId: number) {
  const h = await historialRegistrado(socioId);
  const pendiente = [
    h.pagos && `${h.pagos} pagos`,
    h.prestamos && `${h.prestamos} préstamos`,
    h.boletas && `${h.boletas} boletas`,
    h.auditoria && `${h.auditoria} registros de historial`,
    h.referidos && `${h.referidos} referidos a su cargo`,
  ].filter(Boolean);
  if (pendiente.length > 0) {
    throw new Error(`No se puede borrar: tiene ${pendiente.join(", ")}. Retíralo para ocultarlo sin perder su historial.`);
  }
  const { error } = await supabase.from("socios").delete().eq("id", socioId);
  if (error) {
    // El historial de auditoría (movimientos) no deja borrar socios con registros.
    if (/foreign key|violates/i.test(error.message)) {
      throw new Error("No se puede borrar: el socio tiene registros en el historial. Retíralo para ocultarlo.");
    }
    throw new Error(error.message);
  }
  return { ok: true as const };
}

/** Pagos de ahorro del socio (cuántos, cuánto y cuántos unidos al banco). */
async function ahorroDeSocio(socioId: number): Promise<AhorroSocio> {
  requireSupabaseEnv();
  // Todos, también los bloqueados: es lo que borra "Retirar socio".
  const filas = await q<{ valor: number; conciliaciones: { id: number }[] | null }[]>(
    supabase.from("transacciones").select("valor, conciliaciones(id)").eq("socio_id", socioId).eq("concepto", "AHORRO"),
  );
  return {
    pagos: filas.length,
    valor: filas.reduce((t, f) => t + Number(f.valor), 0),
    conBanco: filas.filter((f) => (f.conciliaciones ?? []).length > 0).length,
  };
}

/**
 * Retira al socio: borra sus pagos de ahorro (queda en $0, con constancia en
 * el historial) y lo deja inactivo. Lo hace la base en una sola operación.
 */
async function retirarSocio(socioId: number): Promise<ResultadoRetiro> {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_retirar_socio", { p_socio_id: socioId });
  if (error) {
    if (/natillera_retirar_socio/.test(error.message) && /does not exist|schema cache|could not find/i.test(error.message)) {
      throw new Error("Falta crear la función de retiro: corre supabase-retirar-socio.sql en Supabase.");
    }
    throw new Error(error.message);
  }
  return data as ResultadoRetiro;
}

/** Retira (inactivo) o reactiva a un socio; su historial no se toca. */
async function cambiarEstadoSocio(socioId: number, estado: "activo" | "inactivo") {
  requireSupabaseEnv();
  const { error } = await supabase.from("socios").update({ estado }).eq("id", socioId);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

/** Celdas marcadas en rojo en la validación por mes de un socio. */
async function marcasValidacion(socioId: number): Promise<MarcaValidacion[]> {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("validacion_marcas")
    .select("periodo_id, concepto")
    .eq("socio_id", socioId);
  if (error) {
    if (/validacion_marcas/.test(error.message) && /does not exist|schema cache/i.test(error.message)) {
      throw new Error("Falta crear la tabla de marcas: corre supabase-validacion-marcas.sql en Supabase.");
    }
    throw new Error(error.message);
  }
  return (data ?? []) as MarcaValidacion[];
}

/** Marca (rojo) o desmarca una celda en blanco de la validación por mes. */
async function marcarValidacion(socioId: number, m: MarcaValidacion, marcar: boolean) {
  requireSupabaseEnv();
  const { error } = marcar
    ? await supabase
        .from("validacion_marcas")
        .upsert({ socio_id: socioId, periodo_id: m.periodo_id, concepto: m.concepto }, { ignoreDuplicates: true })
    : await supabase
        .from("validacion_marcas")
        .delete()
        .eq("socio_id", socioId)
        .eq("periodo_id", m.periodo_id)
        .eq("concepto", m.concepto);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

function armarMatriz(filas: any[]): Matriz {
  const mesesMap = new Map<string, number>();
  const socios = new Map<number, { socio_id: number; nombre: string; total: number; celdas: Record<string, number> }>();
  for (const f of filas) {
    if (!mesesMap.has(f.periodo)) mesesMap.set(f.periodo, f.orden_periodo);
    const s = socios.get(f.socio_id) ?? {
      socio_id: f.socio_id,
      nombre: f.nombre,
      total: 0,
      celdas: {} as Record<string, number>,
    };
    s.celdas[f.periodo] = f.valor ?? 0;
    s.total += f.valor ?? 0;
    socios.set(f.socio_id, s);
  }
  return {
    meses: Array.from(mesesMap.entries())
      .map(([nombre, orden]) => ({ nombre, orden }))
      .sort((a, b) => a.orden - b.orden),
    socios: Array.from(socios.values()).sort((a, b) => a.nombre.localeCompare(b.nombre)),
  };
}

async function matrizPrestamos(conOcultos = false): Promise<MatrizPrestamos> {
  const [ps, todos, ocultos] = await Promise.all([
    q<any[]>(supabase.from("periodos").select("id, nombre, orden").order("orden")),
    q<any[]>(
      supabase
        .from("abonos_prestamos")
        .select("prestamo_id, socio_id, capital_pagado, intereses_pagados, fecha_abono, transaccion_id, socios(nombre)"),
    ),
    prestamosOcultos(),
  ]);
  const abonos = conOcultos ? todos : todos.filter((a) => !ocultos.prestamos.has(a.prestamo_id));
  // Necesitamos el periodo_id de la transacción. Simplificación: por fecha del abono.
  // Aproximación: usar mes/año contra periodos.orden si el nombre incluye ese mes.
  // Solo las transacciones de estos abonos: traer todas pasaba el tope de
  // 1000 filas de la API y se perdían periodos.
  const txIds = [...new Set(abonos.map((a) => a.transaccion_id).filter((id) => id != null))];
  const txPeriodos = txIds.length
    ? await q<any[]>(supabase.from("transacciones").select("id, periodo_id").in("id", txIds))
    : [];
  const periodoDeTx = new Map(txPeriodos.map((t) => [t.id, t.periodo_id]));
  const nombreDePeriodo = new Map(ps.map((p) => [p.id, p.nombre]));

  const socios = new Map<number, MatrizPrestamos["socios"][number]>();
  for (const a of abonos) {
    const periodoId = periodoDeTx.get(a.transaccion_id);
    if (periodoId == null) continue;
    const mesNombre = nombreDePeriodo.get(periodoId);
    if (!mesNombre) continue;
    const cur = socios.get(a.socio_id) ?? {
      socio_id: a.socio_id,
      nombre: a.socios?.nombre ?? "?",
      celdas: {} as Record<string, { abono: number; intereses: number; total: number }>,
      totalAbono: 0,
      totalIntereses: 0,
      total: 0,
    };
    const c = cur.celdas[mesNombre] ?? { abono: 0, intereses: 0, total: 0 };
    c.abono += a.capital_pagado ?? 0;
    c.intereses += a.intereses_pagados ?? 0;
    c.total = c.abono + c.intereses;
    cur.celdas[mesNombre] = c;
    cur.totalAbono += a.capital_pagado ?? 0;
    cur.totalIntereses += a.intereses_pagados ?? 0;
    cur.total = cur.totalAbono + cur.totalIntereses;
    socios.set(a.socio_id, cur);
  }
  return {
    meses: ps.map((p) => ({ nombre: p.nombre, orden: p.orden })),
    socios: Array.from(socios.values()).sort((a, b) => a.nombre.localeCompare(b.nombre)),
  };
}

async function liquidacion(): Promise<Liquidacion[]> {
  return q<Liquidacion[]>(
    supabase.from("vw_liquidacion_anual").select("*").order("nombre"),
  );
}

async function socioById(id: number): Promise<HistorialSocio> {
  const [socio, todo, ocultos] = await Promise.all([
    q<any>(supabase.from("vw_saldo_por_socio").select("*").eq("id", id).limit(1).single()),
    q<any[]>(
      supabase
        .from("transacciones")
        .select("*, periodos(nombre)")
        .eq("socio_id", id)
        .order("fecha_pago", { ascending: false }),
    ),
    prestamosOcultos(),
  ]);
  // Los movimientos de préstamos escondidos no salen en el estado de cuenta.
  const historial = todo.filter((h) => !ocultos.tx.has(h.id));
  return {
    socio: {
      id: socio.id,
      nombre: socio.nombre,
      tipo: socio.tipo,
      estado: socio.estado,
      cuota_sostenimiento: socio.cuota_sostenimiento ?? 0,
      ahorro: socio.ahorro ?? 0,
      actividades: socio.actividades ?? 0,
      rifa_chance: socio.rifa_chance ?? 0,
      intereses_pagados: socio.intereses_pagados ?? 0,
      abonado_a_prestamos: socio.abonado_a_prestamos ?? 0,
      prestamos_recibidos: socio.prestamos_recibidos ?? 0,
      multas_pagadas: socio.multas_pagadas ?? 0,
      total_aportado: socio.total_aportado ?? 0,
      saldo_prestamos: socio.saldo_prestamos ?? 0,
    },
    historial: historial.map((h) => ({
      id: h.id,
      fecha_pago: h.fecha_pago,
      concepto: h.concepto,
      tipo: h.tipo,
      valor: h.valor,
      periodo: h.periodos?.nombre ?? null,
      notas: h.notas ?? null,
      bloqueado: h.bloqueado === true,
    })),
  };
}

// -------------------- mora (desactivada por defecto) --------------------
// Con MORA_HABILITADA=false en el backend Express respondemos vacío. En
// Supabase no hay backend, así que aplicamos la misma regla en cliente.

const MORA_HABILITADA = false;

async function moraIntereses(_detalle = false): Promise<MoraReporte> {
  return {
    hoy: new Date().toISOString().slice(0, 10),
    regla: {
      habilitada: MORA_HABILITADA,
      mora_por_dia: 1000,
      aniversario: "mensual",
      aplica_desde: "2026-08-01",
    },
    totales: { mora_pagada: 0, mora_pendiente: 0, mora_total: 0, sin_pagar: 0 },
    prestamos: [],
  };
}

async function moraAhorros(_detalle = false): Promise<MoraAhorroReporte> {
  return {
    hoy: new Date().toISOString().slice(0, 10),
    regla: {
      habilitada: MORA_HABILITADA,
      mora_por_dia: 1000,
      criterio: "fecha_corte_ahorro",
      aplica_desde: "2026-08-01",
    },
    totales: { mora_pagada: 0, mora_pendiente: 0, mora_total: 0, sin_pagar: 0 },
    socios: [],
  };
}

// -------------------- morosos --------------------

async function morosos(dias = 60): Promise<Moroso[]> {
  const [ss, ts] = await Promise.all([
    q<any[]>(
      supabase
        .from("socios")
        .select("id, nombre, cuota_sostenimiento, tipo, estado")
        .eq("tipo", "persona")
        .eq("estado", "activo"),
    ),
    q<any[]>(
      supabase
        .from("transacciones")
        .select("*")
        .eq("concepto", "AHORRO"),
    ),
  ]);
  const ultimoPorSocio = new Map<number, string>();
  for (const t of ts) {
    if (!t.fecha_pago || t.bloqueado) continue;
    const prev = ultimoPorSocio.get(t.socio_id);
    if (!prev || t.fecha_pago > prev) ultimoPorSocio.set(t.socio_id, t.fecha_pago);
  }
  const corte = new Date();
  corte.setDate(corte.getDate() - dias);
  const corteStr = corte.toISOString().slice(0, 10);
  return ss
    .filter((s) => {
      const u = ultimoPorSocio.get(s.id);
      return !u || u < corteStr;
    })
    .map((s) => ({
      id: s.id,
      nombre: s.nombre,
      cuota_sostenimiento: s.cuota_sostenimiento,
      ultimo_aporte: ultimoPorSocio.get(s.id) ?? null,
    }));
}

// -------------------- extractos bancarios --------------------

// Estados que todavía requieren trabajo de tesorería.
const ESTADOS_ABIERTOS: EstadoExtracto[] = ["pendiente", "parcial", "excedido"];

/** Quita los caracteres que rompen la sintaxis de filtros de PostgREST (.or). */
function textoBusqueda(q: string): string {
  return q.replace(/[,()*%\\:"]/g, " ").trim();
}

async function extractos(filtros: FiltrosExtracto = {}): Promise<ExtractosPage> {
  requireSupabaseEnv();
  // vw_extracto_estado es la única fuente del estado de conciliación
  // (tabla conciliaciones; ver scripts/natillera-migracion/supabase-conciliaciones.sql).
  let query = supabase.from("vw_extracto_estado").select("*", { count: "exact" });

  if (filtros.banco) query = query.eq("banco", filtros.banco);
  if (filtros.origen) query = query.eq("detalle_origen", filtros.origen);
  if (filtros.estado) query = query.eq("estado", filtros.estado);
  else if (filtros.conciliado === "true") query = query.eq("estado", "conciliado");
  else if (filtros.conciliado === "false") query = query.in("estado", ESTADOS_ABIERTOS);
  if (filtros.desde) query = query.gte("fecha", filtros.desde);
  if (filtros.hasta) query = query.lte("fecha", filtros.hasta);
  const texto = filtros.q ? textoBusqueda(filtros.q) : "";
  if (texto) query = query.or(`descripcion.ilike.*${texto}*,socio_nombre.ilike.*${texto}*`);
  if (filtros.socio_id) query = query.eq("socio_id", filtros.socio_id);

  const limit = filtros.limit ?? 50;
  const offset = filtros.offset ?? 0;
  query = query.order("fecha", { ascending: false }).range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const filas = (data ?? []).map((m: any) => ({
    id: m.id,
    banco: m.banco,
    fecha: m.fecha,
    descripcion: m.descripcion,
    monto: m.monto,
    saldo_cuenta: m.saldo_cuenta,
    detalle_origen: m.detalle_origen,
    dependencia: m.dependencia ?? null,
    socio_id: m.socio_id,
    socio_nombre: m.socio_nombre ?? null,
    transaccion_id: (m.transaccion_ids as number[] | null)?.[0] ?? null,
    estado: m.estado as EstadoExtracto,
    valor_conciliado: Number(m.valor_conciliado ?? 0),
    valor_pendiente: Number(m.valor_pendiente ?? 0),
    n_transacciones: Number(m.n_transacciones ?? 0),
    categoria: (m.categoria ?? null) as CategoriaBanco | null,
  }));
  return { total: count ?? filas.length, limit, offset, filas };
}

/** Todos los movimientos del banco entre dos fechas (todas las cuentas), para descargar. */
async function extractosRango(desde: string, hasta: string): Promise<ExtractoDescarga[]> {
  requireSupabaseEnv();
  type Fila = {
    banco: string;
    fecha: string | null;
    descripcion: string | null;
    dependencia: string | null;
    socio_nombre: string | null;
    monto: number;
    saldo_cuenta: number | null;
    estado: EstadoExtracto;
    detalle_origen: string | null;
    categoria: CategoriaBanco | null;
    valor_pendiente: number | null;
  };
  const filas = await todasLasFilas<Fila>((d, h) =>
    supabase
      .from("vw_extracto_estado")
      .select("banco, fecha, descripcion, dependencia, socio_nombre, monto, saldo_cuenta, estado, detalle_origen, categoria, valor_pendiente")
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("banco")
      .order("fecha")
      .order("id")
      .range(d, h),
  );
  return filas.map((f) => ({ ...f, valor_pendiente: Number(f.valor_pendiente ?? 0) }));
}

// -------------------- conciliación fase 2 --------------------

async function sugerenciasConciliacion(): Promise<SugerenciaConciliacion[]> {
  requireSupabaseEnv();
  const filas = await q<any[]>(
    supabase.from("vw_sugerencias_conciliacion").select("*").order("fecha", { ascending: false }),
  );
  return filas.map((s) => ({
    ...s,
    monto: Number(s.monto),
    socio_id: Number(s.socio_id),
    dias: Number(s.dias),
    transaccion_ids: (s.transaccion_ids ?? []).map(Number),
  }));
}

async function aceptarSugerencias(ids: number[]): Promise<ResultadoSugerencias> {
  requireSupabaseEnv();
  return q<ResultadoSugerencias>(supabase.rpc("natillera_aceptar_sugerencias", { p_extracto_ids: ids }));
}

/**
 * Pide a la Edge Function sugerir-desglose una propuesta de socio y desglose
 * para movimientos pendientes. La función solo lee: no guarda nada.
 */
async function sugerirDesgloseIA(p: ParamsSugerenciasIA = {}): Promise<RespuestaSugerenciasIA> {
  requireSupabaseEnv();
  const { data, error } = await supabase.functions.invoke<RespuestaSugerenciasIA>("sugerir-desglose", { body: p });
  if (error) {
    // El motivo real viene en el cuerpo de la respuesta de la función.
    if (error instanceof FunctionsHttpError) {
      const respuesta = error.context as Response;
      const cuerpo: unknown = await respuesta.json().catch(() => null);
      const detalle = (cuerpo as { error?: unknown } | null)?.error;
      if (typeof detalle === "string" && detalle) throw new Error(detalle);
      if (respuesta.status === 404) {
        throw new Error("La función sugerir-desglose no está desplegada en Supabase.");
      }
    }
    throw new Error("No se pudo consultar la IA. Revisa la conexión e intenta de nuevo.");
  }
  if (!data) throw new Error("La IA no devolvió sugerencias.");
  return data;
}

async function categorizarExtractos(ids: number[], categoria: CategoriaBanco | null) {
  requireSupabaseEnv();
  return q<{ actualizados: number }>(
    supabase.rpc("natillera_categorizar_extractos", { p_ids: ids, p_categoria: categoria }),
  );
}

async function aplicarReglas(): Promise<number> {
  requireSupabaseEnv();
  return q<number>(supabase.rpc("natillera_aplicar_reglas", {}));
}

async function reglasBanco(): Promise<ReglaBanco[]> {
  requireSupabaseEnv();
  return q<ReglaBanco[]>(
    supabase.from("reglas_banco").select("id, nombre, patron, tipo, categoria, activa").order("id"),
  );
}

async function guardarRegla(r: Omit<ReglaBanco, "id" | "activa">): Promise<ReglaBanco> {
  requireSupabaseEnv();
  return q<ReglaBanco>(
    supabase
      .from("reglas_banco")
      .insert({ nombre: r.nombre.trim(), patron: r.patron.trim(), tipo: r.tipo, categoria: r.categoria })
      .select("id, nombre, patron, tipo, categoria, activa")
      .single(),
  );
}

async function cambiarRegla(id: number, patch: Partial<Pick<ReglaBanco, "activa">>) {
  requireSupabaseEnv();
  const { error } = await supabase.from("reglas_banco").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

// -------------------- conciliación (RPC, todo o nada) --------------------

interface LineaConciliacion {
  valor: number;
  transaccion_id?: number;
  socio_id?: number;
  concepto?: string;
  periodo_id?: number | null;
  fecha_pago?: string;
  notas?: string;
  prestamo_id?: number;
}

interface ResultadoConciliacion {
  ok: true;
  extracto_id: number;
  creadas: { id: number; socio_id: number; concepto: string; tipo: "ingreso" | "egreso"; valor: number }[];
  vinculadas: number;
  valor_conciliado: number;
  valor_pendiente: number;
  estado: EstadoExtracto;
}

async function conciliarExtracto(extracto_id: number, lineas: LineaConciliacion[]) {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_conciliar_extracto", {
    p_extracto_id: extracto_id,
    p_lineas: lineas,
  });
  if (error) throw new Error(await explicarErrorPrestamo(error.message, lineas));
  return data as ResultadoConciliacion;
}

/**
 * La base dice "Línea N: el socio no tiene un préstamo activo…" sin decir quién.
 * Las líneas se numeran como las procesa la base: primero los préstamos, luego
 * el resto en su orden. Se reescribe con el nombre del socio.
 */
async function explicarErrorPrestamo(mensaje: string, lineas: LineaConciliacion[]): Promise<string> {
  const m = /Línea (\d+): el socio no tiene un préstamo activo al cual aplicar (.+)$/.exec(mensaje);
  if (!m) return mensaje;
  const esPrestamo = (l: LineaConciliacion) => ("concepto" in l ? String(l.concepto ?? "").toUpperCase() : "") === "PRESTAMO";
  const orden = lineas
    .map((l, i) => ({ l, i }))
    .sort((a, b) => Number(esPrestamo(b.l)) - Number(esPrestamo(a.l)) || a.i - b.i);
  const linea = orden[Number(m[1]) - 1]?.l;
  const socioId = linea && "socio_id" in linea ? linea.socio_id : null;
  let nombre = "El socio";
  if (socioId) {
    const { data } = await supabase.from("socios").select("nombre").eq("id", socioId).limit(1).single();
    if (data?.nombre) nombre = data.nombre;
  }
  return `${nombre} no tiene un préstamo activo al cual aplicar ${m[2]}: regístralo en Préstamos o cambia el concepto.`;
}

/** Todos los movimientos del banco, para buscar duplicados. */
async function movimientosParaDuplicados(): Promise<MovimientoBanco[]> {
  requireSupabaseEnv();
  type Fila = {
    id: number;
    banco: string;
    fecha: string;
    monto: number;
    descripcion: string | null;
    dependencia: string | null;
    saldo_cuenta: number | null;
    fila_origen: number | null;
    transaccion_id: number | null;
  };
  const [movs, concs] = await Promise.all([
    todasLasFilas<Fila>((desde, hasta) =>
      supabase
        .from("movimientos_banco")
        .select("id, banco, fecha, monto, descripcion, dependencia, saldo_cuenta, fila_origen, transaccion_id")
        .order("id")
        .range(desde, hasta),
    ),
    todasLasFilas<{ extracto_id: number }>((desde, hasta) =>
      supabase.from("conciliaciones").select("extracto_id").order("id").range(desde, hasta),
    ),
  ]);
  const unidos = new Set(concs.map((c) => c.extracto_id));
  return movs
    .filter((m) => m.fecha)
    .map((m) => ({
      id: m.id,
      banco: m.banco,
      fecha: m.fecha,
      monto: Number(m.monto),
      descripcion: m.descripcion,
      dependencia: m.dependencia,
      saldo: m.saldo_cuenta == null ? null : Number(m.saldo_cuenta),
      // fila_origen negativa = -microsegundos de la carga (importación desde la app).
      cargado:
        m.fila_origen != null && m.fila_origen < -1e12
          ? new Date(-m.fila_origen / 1000).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })
          : null,
      unido: m.transaccion_id != null || unidos.has(m.id),
    }));
}

/** Borra copias del banco (natillera_borrar_movimientos_duplicados). */
async function borrarDuplicadosBanco(ids: number[]) {
  requireSupabaseEnv();
  const { data, error } = await supabase.rpc("natillera_borrar_movimientos_duplicados", { p_ids: ids });
  if (error) {
    if (/natillera_borrar_movimientos_duplicados/.test(error.message) && /(find|exist)/i.test(error.message)) {
      throw new Error("Falta correr en Supabase el archivo supabase-banco-duplicados.sql para poder borrar duplicados.");
    }
    throw new Error(error.message);
  }
  return data as { borrados: number[]; omitidos: { id: number; motivo: string }[] };
}

/** Préstamos activos de estos socios, del más antiguo al más nuevo. */
async function prestamosActivos(ids: number[]): Promise<PrestamoActivo[]> {
  requireSupabaseEnv();
  if (ids.length === 0) return [];
  const [todas, ocultos] = await Promise.all([
    q<{ id: number; socio_id: number; fecha_desembolso: string | null; monto_prestado: number; saldo_pendiente: number }[]>(
      supabase
        .from("prestamos")
        .select("id, socio_id, fecha_desembolso, monto_prestado, saldo_pendiente")
        .eq("estado", "activo")
        .in("socio_id", ids)
        .order("fecha_desembolso", { ascending: true })
        .order("id", { ascending: true }),
    ),
    prestamosOcultos(),
  ]);
  const filas = todas.filter((f) => !ocultos.prestamos.has(f.id));
  return filas.map((f) => ({
    id: f.id,
    socio_id: f.socio_id,
    fecha_desembolso: f.fecha_desembolso,
    monto: Number(f.monto_prestado),
    saldo: Number(f.saldo_pendiente),
  }));
}

/** Trae todas las filas de una consulta en páginas de 1000 (tope de la API). */
async function todasLasFilas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde, desde + 999);
    if (error) throw new Error(error.message);
    const pagina = (data ?? []) as T[];
    filas.push(...pagina);
    if (pagina.length < 1000) return filas;
  }
}

/**
 * Préstamos con sus abonos, intereses y la salida del banco con que se
 * entregaron. Sin socioId trae los de todos los socios.
 */
async function detalladoPrestamos(socioId?: number | null): Promise<PrestamoDetallado[]> {
  requireSupabaseEnv();
  type FilaPrestamo = {
    id: number;
    socio_id: number;
    transaccion_id: number | null;
    monto_prestado: number;
    tasa_interes: number | string | null;
    saldo_pendiente: number;
    fecha_desembolso: string | null;
    estado: string;
    deudor: { nombre: string } | null;
    responsable: { nombre: string } | null;
  };
  const [todosPrestamos, ocultos] = await Promise.all([todasLasFilas<FilaPrestamo>((desde, hasta) => {
    // prestamos tiene dos relaciones con socios: se nombra cada una.
    let q2 = supabase
      .from("prestamos")
      .select(
        "id, socio_id, transaccion_id, monto_prestado, tasa_interes, saldo_pendiente, fecha_desembolso, estado, " +
          "deudor:socios!prestamos_socio_id_fkey(nombre), responsable:socios!prestamos_responsable_socio_id_fkey(nombre)",
      )
      .order("fecha_desembolso")
      .order("id")
      .range(desde, hasta);
    if (socioId != null) q2 = q2.eq("socio_id", socioId);
    return q2;
  }), prestamosOcultos()]);
  // Los préstamos escondidos no salen en estado de cuenta, recibo ni Excel.
  const prestamos = todosPrestamos.filter((p) => !ocultos.prestamos.has(p.id));
  if (prestamos.length === 0) return [];
  const ids = prestamos.map((p) => p.id);
  const txIds = prestamos.map((p) => p.transaccion_id).filter((id): id is number => id != null);

  type FilaAbono = {
    prestamo_id: number;
    fecha_abono: string | null;
    intereses_pagados: number | null;
    capital_pagado: number | null;
    transaccion_id: number | null;
  };
  type FilaBanco = { transaccion_id: number; movimientos_banco: { fecha: string | null; descripcion: string | null; monto: number } | null };
  const [abonos, bancos] = await Promise.all([
    todasLasFilas<FilaAbono>((desde, hasta) =>
      supabase
        .from("abonos_prestamos")
        .select("prestamo_id, fecha_abono, intereses_pagados, capital_pagado, transaccion_id")
        .in("prestamo_id", ids)
        .order("fecha_abono")
        .order("id")
        .range(desde, hasta),
    ),
    txIds.length
      ? todasLasFilas<FilaBanco>((desde, hasta) =>
          supabase
            .from("conciliaciones")
            .select("transaccion_id, movimientos_banco(fecha, descripcion, monto)")
            .in("transaccion_id", txIds)
            .range(desde, hasta),
        )
      : Promise.resolve([] as FilaBanco[]),
  ]);

  const abonosDe = new Map<number, PrestamoDetallado["abonos"]>();
  for (const a of abonos) {
    const lista = abonosDe.get(a.prestamo_id) ?? [];
    lista.push({
      fecha: a.fecha_abono,
      intereses: a.intereses_pagados ?? 0,
      capital: a.capital_pagado ?? 0,
      transaccion_id: a.transaccion_id,
    });
    abonosDe.set(a.prestamo_id, lista);
  }
  // Qué pagos de abono están unidos al banco (al eliminarlos, el movimiento vuelve a pendiente).
  const txAbonos = [...new Set(abonos.map((a) => a.transaccion_id).filter((id): id is number => id != null))];
  const conBanco = new Set<number>();
  for (let i = 0; i < txAbonos.length; i += 200) {
    const filas = await q<{ transaccion_id: number }[]>(
      supabase.from("conciliaciones").select("transaccion_id").in("transaccion_id", txAbonos.slice(i, i + 200)),
    );
    for (const f of filas) conBanco.add(f.transaccion_id);
  }
  for (const lista of abonosDe.values()) {
    for (const a of lista) a.con_banco = a.transaccion_id != null && conBanco.has(a.transaccion_id);
  }
  const bancoDe = new Map(bancos.filter((b) => b.movimientos_banco).map((b) => [b.transaccion_id, b.movimientos_banco!]));

  return prestamos.map((p) => ({
    prestamo_id: p.id,
    socio_id: p.socio_id,
    socio: p.deudor?.nombre ?? "?",
    responsable: p.responsable?.nombre ?? null,
    fecha_desembolso: p.fecha_desembolso,
    monto_prestado: p.monto_prestado,
    tasa: p.tasa_interes == null ? null : Number(p.tasa_interes),
    saldo: p.saldo_pendiente,
    estado: p.estado,
    banco: p.transaccion_id != null ? (bancoDe.get(p.transaccion_id) ?? null) : null,
    abonos: abonosDe.get(p.id) ?? [],
  }));
}

/** Pagos unidos a un movimiento del banco, para ver o corregir su desglose. */
async function desgloseExtracto(id: number): Promise<LineaDesgloseExtracto[]> {
  type Fila = {
    valor: number;
    transacciones: {
      id: number;
      concepto: string;
      tipo: "ingreso" | "egreso";
      fecha_pago: string | null;
      fila_origen: number | null;
      socios: { nombre: string } | null;
    } | null;
  };
  // PostgREST tipa los embebidos como arreglos; aquí son uno a uno.
  const filas = (await q(
    supabase
      .from("conciliaciones")
      .select("valor, transacciones(id, concepto, tipo, fecha_pago, fila_origen, socios(nombre))")
      .eq("extracto_id", id)
      .order("id"),
  )) as unknown as Fila[];
  return filas
    .filter((f) => f.transacciones)
    .map((f) => ({
      transaccion_id: f.transacciones!.id,
      concepto: f.transacciones!.concepto,
      tipo: f.transacciones!.tipo,
      valor: f.valor,
      fecha_pago: f.transacciones!.fecha_pago,
      socio_nombre: f.transacciones!.socios?.nombre ?? null,
      del_excel: (f.transacciones!.fila_origen ?? 0) >= 0,
    }));
}

/**
 * Deshace el desglose completo: borra los pagos creados desde la app (y su
 * préstamo o abono) y suelta los del Excel. El movimiento queda pendiente.
 */
async function deshacerDesglose(id: number): Promise<ResultadoDeshacerDesglose> {
  return q<ResultadoDeshacerDesglose>(
    supabase.rpc("natillera_deshacer_desglose", { p_extracto_id: id }),
  );
}

/** Une una transacción existente al movimiento (o quita todas las uniones con null). */
async function vincularExtracto(id: number, transaccion_id: number | null) {
  requireSupabaseEnv();
  if (transaccion_id === null) {
    await q(supabase.rpc("natillera_desconciliar_extracto", { p_extracto_id: id }));
    return { ok: true as const };
  }
  const tx = await q<{ valor: number }>(
    supabase.from("transacciones").select("valor").eq("id", transaccion_id).single(),
  );
  await conciliarExtracto(id, [{ transaccion_id, valor: tx.valor }]);
  return { ok: true as const };
}

async function marcarOrigenExtracto(id: number, detalle_origen: string | null) {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("movimientos_banco")
    .update({ detalle_origen })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function asignarSocioExtracto(id: number, socio_id: number | null) {
  requireSupabaseEnv();
  const payload: Record<string, unknown> = { socio_id };
  if (socio_id !== null) {
    payload.asociado_manual = true;
    payload.asociado_manual_fecha = new Date().toISOString();
  }
  const { error } = await supabase
    .from("movimientos_banco")
    .update(payload)
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function sugerenciasDependencia() {
  requireSupabaseEnv();
  const { data, error } = await supabase
    .from("vw_dependencia_socio")
    .select("dependencia, socio_id, socio_nombre, frecuencia");
  if (error) throw new Error(error.message);
  return { sugerencias: (data ?? []) as any[] };
}

async function crearMovimientoBanco(m: {
  banco: string;
  fecha: string;
  descripcion?: string;
  monto: number;
  saldo_cuenta?: number | null;
  detalle_origen?: string | null;
  socio_id?: number | null;
  dependencia?: string | null;
}) {
  requireSupabaseEnv();
  const fila_origen = -Date.now();
  const depRaw = m.dependencia != null ? String(m.dependencia).trim() : "";
  const dependencia = depRaw && depRaw.toLowerCase() !== "null" ? depRaw : null;
  const { data, error } = await supabase
    .from("movimientos_banco")
    .insert({
      banco: m.banco,
      fecha: m.fecha,
      descripcion: m.descripcion ?? null,
      monto: m.monto,
      saldo_cuenta: m.saldo_cuenta ?? null,
      detalle_origen: m.detalle_origen ?? null,
      socio_id: m.socio_id ?? null,
      dependencia,
      fila_origen,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { creado: true as const, id: data?.id };
}

/**
 * Importa el extracto en bloque en la base (natillera_importar_extracto):
 * omite los movimientos que ya existen y, si una fila es inválida, no
 * importa nada y devuelve los errores por fila.
 */
async function importarExtracto(banco: string, movimientos: unknown[]) {
  requireSupabaseEnv();
  // Pesos enteros: el banco a veces trae centavos (p. ej. intereses).
  const entero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : v ?? null);
  const filas = movimientos.map((raw) => {
    const m = raw as Record<string, unknown>;
    return {
      fecha: m.fecha ?? null,
      descripcion: m.descripcion ?? null,
      monto: entero(m.monto),
      saldo_cuenta: entero(m.saldo_cuenta ?? m.saldo),
      detalle_origen: m.detalle_origen ?? m.detalle ?? null,
      dependencia: m.dependencia ?? m.cuenta ?? null,
    };
  });
  return q<{ insertados: number; duplicados: number; clasificados?: number; errores: { fila: number; motivo: string }[] }>(
    supabase.rpc("natillera_importar_extracto", { p_banco: banco, p_filas: filas }),
  );
}

async function contarExtractosRango(desde: string, hasta: string, banco?: string | null) {
  requireSupabaseEnv();
  let qTotal = supabase
    .from("movimientos_banco")
    .select("id", { count: "exact", head: true })
    .gte("fecha", desde)
    .lte("fecha", hasta);
  let qConTx = supabase
    .from("vw_extracto_estado")
    .select("id", { count: "exact", head: true })
    .gte("fecha", desde)
    .lte("fecha", hasta)
    .gt("n_transacciones", 0);
  if (banco) {
    qTotal = qTotal.eq("banco", banco);
    qConTx = qConTx.eq("banco", banco);
  }
  const [tot, ct] = await Promise.all([qTotal, qConTx]);
  if (tot.error) throw new Error(tot.error.message);
  if (ct.error) throw new Error(ct.error.message);
  return { total: tot.count ?? 0, con_transaccion: ct.count ?? 0 };
}

async function borrarExtractosRango(desde: string, hasta: string, banco?: string | null) {
  requireSupabaseEnv();
  // Supabase .delete() necesita un filtro; usamos gte/lte + eq opcional.
  let qDelete = supabase
    .from("movimientos_banco")
    .delete({ count: "exact" })
    .gte("fecha", desde)
    .lte("fecha", hasta);
  if (banco) qDelete = qDelete.eq("banco", banco);
  const { error, count } = await qDelete;
  if (error) throw new Error(error.message);
  return { borrados: count ?? 0 };
}

// -------------------- transacciones --------------------

function tipoDeConcepto(c: string): "ingreso" | "egreso" {
  return c === "PRESTAMO" ? "egreso" : "ingreso";
}

async function crearTransaccion(t: NuevaTransaccion) {
  requireSupabaseEnv();
  if (t.extracto_id != null) {
    // Ligada a un movimiento del banco: crear + unir en una sola operación.
    const r = await conciliarExtracto(t.extracto_id, [
      {
        socio_id: t.socio_id,
        concepto: t.concepto,
        valor: t.valor,
        periodo_id: t.periodo_id ?? null,
        fecha_pago: t.fecha_pago,
        notas: t.notas,
        ...(t.prestamo_id != null ? { prestamo_id: t.prestamo_id } : {}),
      },
    ]);
    return r.creadas[0];
  }
  // Abono o intereses sin banco: se aplican al préstamo con las reglas de Banco.
  if (t.concepto === "ABONO_PRESTAMO" || t.concepto === "INTERESES_PRESTAMO") {
    const { data, error } = await supabase.rpc("natillera_pago_prestamo", {
      p_socio_id: t.socio_id,
      p_concepto: t.concepto,
      p_valor: t.valor,
      p_fecha: t.fecha_pago ?? null,
      p_periodo_id: t.periodo_id ?? null,
      p_notas: t.notas ?? null,
      // Solo si se eligió a mano: así sigue funcionando antes de correr supabase-prestamos-abonos.sql.
      ...(t.prestamo_id != null ? { p_prestamo_id: t.prestamo_id } : {}),
    });
    if (error) {
      if (t.prestamo_id != null && /natillera_pago_prestamo/.test(error.message) && /(find|exist)/i.test(error.message)) {
        throw new Error("Falta correr en Supabase el archivo supabase-prestamos-abonos.sql para elegir el préstamo a mano.");
      }
      if (/natillera_pago_prestamo/.test(error.message) && /(find|exist)/i.test(error.message)) {
        throw new Error("Falta correr en Supabase el archivo supabase-pago-prestamo-sin-banco.sql para registrar abonos e intereses sin banco.");
      }
      throw new Error(error.message);
    }
    return data as { id: number; socio_id: number; concepto: string; tipo: string; valor: number };
  }
  const fila_origen = -Date.now();
  const { data, error } = await supabase
    .from("transacciones")
    .insert({
      socio_id: t.socio_id,
      periodo_id: t.periodo_id ?? null,
      concepto: t.concepto,
      tipo: tipoDeConcepto(t.concepto),
      valor: t.valor,
      fecha_pago: t.fecha_pago ?? null,
      notas: t.notas ?? null,
      fila_origen,
    })
    .select("id, socio_id, concepto, tipo, valor")
    .single();
  if (error) throw new Error(error.message);
  return data!;
}

async function crearDesglose(d: DesglosePago): Promise<ResultadoDesglose> {
  requireSupabaseEnv();
  if (d.extracto_id != null) {
    // Todas las líneas se crean y se unen al movimiento juntas, o ninguna.
    const r = await conciliarExtracto(
      d.extracto_id,
      d.lineas.map((l) =>
        // Un pago ya registrado se une tal cual; el resto se crea.
        l.transaccion_id != null
          ? { transaccion_id: l.transaccion_id, valor: l.valor }
          : {
              socio_id: l.socio_id ?? d.socio_id,
              concepto: l.concepto,
              valor: l.valor,
              periodo_id: l.periodo_id ?? d.periodo_id ?? null,
              fecha_pago: d.fecha_pago,
              notas: l.notas ?? d.notas,
              ...(l.prestamo_id != null ? { prestamo_id: l.prestamo_id } : {}),
            },
      ),
    );
    // La base crea primero los préstamos y luego el resto en orden: así se sabe
    // de qué línea salió cada transacción creada.
    const orden = d.lineas
      .map((l, i) => ({ l, i }))
      .filter((x) => x.l.transaccion_id == null)
      .sort((a, b) => Number(b.l.concepto === "PRESTAMO") - Number(a.l.concepto === "PRESTAMO") || a.i - b.i)
      .map((x) => x.i);
    return {
      ids: r.creadas.map((c) => c.id),
      extracto_id: d.extracto_id,
      total: r.creadas.reduce((s, c) => s + c.valor, 0),
      creadas: r.creadas.map((c, k) => ({
        id: c.id,
        concepto: c.concepto,
        valor: c.valor,
        socio_id: c.socio_id,
        indice: orden[k],
      })),
    };
  }
  const ids: number[] = [];
  const creadas: { id: number; concepto: string; valor: number; socio_id: number; indice: number }[] = [];
  let total = 0;
  for (const [indice, linea] of d.lineas.entries()) {
    const socio = linea.socio_id ?? d.socio_id;
    const res = await crearTransaccion({
      socio_id: socio,
      concepto: linea.concepto,
      valor: linea.valor,
      fecha_pago: d.fecha_pago,
      periodo_id: linea.periodo_id ?? d.periodo_id,
      notas: linea.notas ?? d.notas,
      prestamo_id: linea.prestamo_id,
    });
    ids.push(res.id);
    creadas.push({ id: res.id, concepto: linea.concepto, valor: linea.valor, socio_id: socio, indice });
    total += linea.valor;
  }
  return { ids, extracto_id: null, total, creadas };
}

/**
 * Pagos de entrada del socio, a ±7 días de la fecha, que no están unidos a
 * ningún movimiento del banco: si el movimiento es uno de ellos, se une en vez
 * de registrarlo otra vez.
 */
async function pagosSinBanco(socioId: number, fecha: string): Promise<PagoSinBanco[]> {
  requireSupabaseEnv();
  const dia = (n: number) => {
    const d = new Date(`${fecha}T12:00:00`);
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const filas = await q<{ id: number; concepto: string; valor: number; fecha_pago: string | null; conciliaciones: { id: number }[] }[]>(
    supabase
      .from("transacciones")
      .select("id, concepto, valor, fecha_pago, conciliaciones(id)")
      .eq("socio_id", socioId)
      .eq("tipo", "ingreso")
      .gte("fecha_pago", dia(-7))
      .lte("fecha_pago", dia(7))
      .order("fecha_pago"),
  );
  return filas
    .filter((t) => (t.conciliaciones ?? []).length === 0)
    .map((t) => ({ id: t.id, concepto: t.concepto, valor: Number(t.valor), fecha_pago: t.fecha_pago }));
}

/**
 * Une un aporte (Rifa chance o Actividades) a la rifa polla o actividad del
 * mes. Si el socio ya tiene boletas asignadas sin pagar (p. ej. una rifa con
 * números de lotería), marca como pagadas las que alcance el valor; si no,
 * crea su boleta pagada con el número siguiente.
 */
async function vincularAporteActividad(a: AporteActividad) {
  requireSupabaseEnv();
  const [actividad, existentes] = await Promise.all([
    q<{ valor_boleta: number }>(
      supabase.from("actividades").select("valor_boleta").eq("id", a.actividad_id).limit(1).single(),
    ),
    q<{ id: number; numero: string; socio_id: number | null; pagada: boolean }[]>(
      supabase.from("actividad_boletas").select("id, numero, socio_id, pagada").eq("actividad_id", a.actividad_id),
    ),
  ]);
  const sinPagar = existentes
    .filter((b) => b.socio_id === a.socio_id && !b.pagada)
    .sort((x, y) => x.numero.localeCompare(y.numero));
  if (sinPagar.length > 0) {
    const precio = Number(actividad.valor_boleta) || 0;
    const cuantas = precio > 0 ? Math.max(1, Math.floor(a.valor / precio)) : 1;
    const ids = sinPagar.slice(0, cuantas).map((b) => b.id);
    const { error } = await supabase
      .from("actividad_boletas")
      .update({ pagada: true, fecha_pago: a.fecha, transaccion_id: a.transaccion_id })
      .in("id", ids);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  }
  const mayor = existentes.reduce((m, b) => Math.max(m, Number.parseInt(b.numero, 10) || 0), 0);
  const ancho = Math.max(3, ...existentes.map((b) => b.numero.length));
  const { error } = await supabase.from("actividad_boletas").insert({
    actividad_id: a.actividad_id,
    numero: String(mayor + 1).padStart(ancho, "0"),
    socio_id: a.socio_id,
    pagada: true,
    fecha_pago: a.fecha,
    transaccion_id: a.transaccion_id,
    notas: "Aportó $" + a.valor.toLocaleString("es-CO"),
  });
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function eliminarTransaccion(id: number) {
  requireSupabaseEnv();
  const { error } = await supabase.from("transacciones").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function buscarTransacciones(params: {
  socio_id?: number;
  concepto?: string;
  desde?: string;
  hasta?: string;
  limit?: number;
}): Promise<Transaccion[]> {
  requireSupabaseEnv();
  let query = supabase
    .from("transacciones")
    .select("id, socio_id, concepto, tipo, valor, fecha_pago, periodo_id, socios(nombre), periodos(nombre), fila_origen");
  if (params.socio_id) query = query.eq("socio_id", params.socio_id);
  if (params.concepto) query = query.eq("concepto", params.concepto);
  if (params.desde) query = query.gte("fecha_pago", params.desde);
  if (params.hasta) query = query.lte("fecha_pago", params.hasta);
  query = query.order("fecha_pago", { ascending: false });
  if (params.limit) query = query.limit(params.limit);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((t: any) => ({
    id: t.id,
    socio_id: t.socio_id,
    socio: t.socios?.nombre ?? "?",
    concepto: t.concepto,
    tipo: t.tipo,
    valor: t.valor,
    fecha_pago: t.fecha_pago,
    periodo: t.periodos?.nombre ?? null,
    origen: (t.fila_origen ?? 0) < 0 ? "manual" : "excel",
  }));
}

// -------------------- simulador --------------------

async function simularLiquidacion(params: SimuladorParams): Promise<SimuladorResultado> {
  const base = await q<any[]>(supabase.from("vw_liquidacion_anual").select("*"));

  const aplicarModo = (bruto: number, cfg?: { modo: string; valor?: number }) => {
    const modo = cfg?.modo ?? "cobrar";
    if (modo === "condonar") return 0;
    if (modo === "manual") return Math.max(0, Math.round(Number(cfg?.valor) || 0));
    if (modo === "porcentaje") return Math.round(bruto * (Number(cfg?.valor) || 0));
    return bruto;
  };

  // Con MORA_HABILITADA=false la mora es siempre 0 (regla desactivada).
  const filas = base.map((r: any) => {
    const moraAhorroBruta = 0;
    const moraIntBruta = 0;
    return {
      id: r.id,
      nombre: r.nombre,
      ahorro: r.ahorro ?? 0,
      actividades: r.actividades ?? 0,
      rifa_chance: r.rifa_chance ?? 0,
      intereses_pagados: r.intereses_pagados ?? 0,
      total_aportes: r.total_aportes ?? 0,
      deducc_multas: r.deducc_multas ?? 0,
      deducc_prestamo: r.deducc_prestamo ?? 0,
      mora_ahorro_bruta: moraAhorroBruta,
      mora_intereses_bruta: moraIntBruta,
      deducc_mora_ahorro: aplicarModo(moraAhorroBruta, params.mora_ahorros),
      deducc_mora_intereses: aplicarModo(moraIntBruta, params.mora_intereses),
      deducc_prestamo_aplicada:
        params.prestamos?.modo === "no_descontar" ? 0 : r.deducc_prestamo ?? 0,
      participacion_utilidad: 0,
      proporcion: 0,
      neto_a_recibir: 0,
    };
  });

  const totalIntPagados = filas.reduce((a, f) => a + f.intereses_pagados, 0);
  const totalMultasCobradas = filas.reduce((a, f) => a + f.deducc_multas, 0);
  const totalRifa = filas.reduce((a, f) => a + f.rifa_chance, 0);
  const totalMoraAhCobrada = filas.reduce((a, f) => a + f.deducc_mora_ahorro, 0);
  const totalMoraIntCobrada = filas.reduce((a, f) => a + f.deducc_mora_intereses, 0);

  const utilidadTotal =
    totalIntPagados + totalMoraAhCobrada + totalMoraIntCobrada + totalRifa;

  const cfgUtil = params.utilidad ?? { modo: "toda" as const };
  let utilidadARepartir = utilidadTotal;
  let reserva = 0;
  if (cfgUtil.modo === "no_repartir") utilidadARepartir = 0;
  else if (cfgUtil.modo === "reserva") {
    reserva = Math.max(0, Math.round(Number(cfgUtil.reserva) || 0));
    utilidadARepartir = Math.max(0, utilidadTotal - reserva);
  } else if (cfgUtil.modo === "porcentaje") {
    utilidadARepartir = Math.round(utilidadTotal * (Number(cfgUtil.porcentaje) || 0));
    reserva = utilidadTotal - utilidadARepartir;
  }

  const reparto = params.reparto?.modo || "proporcional_ahorro";
  const totalAhorro = filas.reduce((a, f) => a + f.ahorro, 0);
  const totalAportes = filas.reduce((a, f) => a + f.total_aportes, 0);
  const nSocios = filas.length;

  for (const f of filas) {
    let base = 0;
    let denom = 0;
    if (reparto === "igual") {
      base = 1;
      denom = nSocios;
    } else if (reparto === "proporcional_aportes") {
      base = f.total_aportes;
      denom = totalAportes;
    } else {
      base = f.ahorro;
      denom = totalAhorro;
    }
    const prop = denom > 0 ? base / denom : 0;
    f.participacion_utilidad = Math.round(utilidadARepartir * prop);
    f.proporcion = prop;
    f.neto_a_recibir =
      f.total_aportes +
      f.participacion_utilidad -
      f.deducc_prestamo_aplicada -
      f.deducc_multas -
      f.deducc_mora_ahorro -
      f.deducc_mora_intereses;
  }
  filas.sort((a, b) => b.neto_a_recibir - a.neto_a_recibir);

  const fechaCorte = params.fecha_corte || new Date().toISOString().slice(0, 10);

  return {
    parametros: {
      fecha_corte: fechaCorte,
      mora_ahorros: params.mora_ahorros ?? { modo: "cobrar" },
      mora_intereses: params.mora_intereses ?? { modo: "cobrar" },
      prestamos: params.prestamos ?? { modo: "total" },
      utilidad: cfgUtil,
      reparto: params.reparto ?? { modo: "proporcional_ahorro" },
    },
    totales: {
      total_ahorros: totalAhorro,
      total_aportes: totalAportes,
      utilidad_total: utilidadTotal,
      utilidad_a_repartir: utilidadARepartir,
      reserva,
      total_prestamos: filas.reduce((a, f) => a + f.deducc_prestamo_aplicada, 0),
      total_multas: totalMultasCobradas,
      total_mora_ahorro_bruta: filas.reduce((a, f) => a + f.mora_ahorro_bruta, 0),
      total_mora_intereses_bruta: filas.reduce((a, f) => a + f.mora_intereses_bruta, 0),
      total_mora_ahorro_cobrada: totalMoraAhCobrada,
      total_mora_intereses_cobrada: totalMoraIntCobrada,
      total_neto: filas.reduce((a, f) => a + f.neto_a_recibir, 0),
      socios_negativos: filas.filter((f) => f.neto_a_recibir < 0).length,
      socios_positivos: filas.filter((f) => f.neto_a_recibir > 0).length,
    },
    socios: filas,
  };
}

// -------------------- totales sin nombres (RPC de supabase-acceso.sql) --------------------

async function totalesGenerales(): Promise<TotalesGenerales> {
  return q<TotalesGenerales>(supabase.rpc("nat_totales_generales"));
}

// -------------------- health --------------------

async function health() {
  requireSupabaseEnv();
  const { error } = await supabase.from("socios").select("id", { head: true, count: "exact" }).limit(1);
  if (error) throw new Error(error.message);
  return { ok: true as const, db: "supabase" };
}

// -------------------- actividades --------------------

async function listarActividades(): Promise<ActividadResumen[]> {
  const filas = await q<any[]>(
    supabase
      .from("vw_actividades_resumen")
      .select("*")
      .order("fecha_evento", { ascending: false, nullsFirst: false }),
  );
  return filas.map((r) => ({
    id: r.id,
    nombre: r.nombre,
    tipo: r.tipo,
    descripcion: r.descripcion ?? null,
    fecha_evento: r.fecha_evento ?? null,
    valor_boleta: r.valor_boleta ?? 0,
    total_boletas: r.total_boletas ?? null,
    premios: r.premios ?? {},
    estado: r.estado,
    notas: r.notas ?? null,
    boletas_asignadas: Number(r.boletas_asignadas ?? 0),
    boletas_pagadas: Number(r.boletas_pagadas ?? 0),
    boletas_pendientes: Number(r.boletas_pendientes ?? 0),
    participantes: Number(r.participantes ?? 0),
    recaudado: Number(r.recaudado ?? 0),
    por_cobrar: Number(r.por_cobrar ?? 0),
    premios_pagados: Number(r.premios_pagados ?? 0),
    ganadoras: Number(r.ganadoras ?? 0),
    premios_por_pagar: Number(r.premios_por_pagar ?? 0),
  }));
}

async function actividadDetalle(id: number): Promise<ActividadDetalle> {
  const resumen = await q<any>(
    supabase.from("vw_actividades_resumen").select("*").eq("id", id).limit(1).single(),
  );
  const boletas = await q<any[]>(
    supabase
      .from("actividad_boletas")
      .select("*, socios(nombre)")
      .eq("actividad_id", id)
      .order("numero", { ascending: true }),
  );
  // Pago de cada premio: fecha de la transacción PREMIO y los abonos que eligió el ganador.
  const pagadas = boletas.filter((b: any) => b.premio_transaccion_id != null);
  const idsPremio = pagadas.flatMap((b: any) => [b.premio_transaccion_id, ...(b.premio_aplicaciones ?? [])]);
  const txPremio = new Map<number, { fecha_pago: string | null; concepto: string; valor: number }>();
  if (idsPremio.length > 0) {
    const pagos = await q<any[]>(supabase.from("transacciones").select("id, fecha_pago, concepto, valor").in("id", idsPremio));
    for (const t of pagos) {
      txPremio.set(Number(t.id), { fecha_pago: t.fecha_pago ?? null, concepto: t.concepto, valor: Number(t.valor) });
    }
  }
  return {
    actividad: {
      id: resumen.id,
      nombre: resumen.nombre,
      tipo: resumen.tipo,
      descripcion: resumen.descripcion ?? null,
      fecha_evento: resumen.fecha_evento ?? null,
      valor_boleta: resumen.valor_boleta ?? 0,
      total_boletas: resumen.total_boletas ?? null,
      premios: resumen.premios ?? {},
      estado: resumen.estado,
      notas: resumen.notas ?? null,
      boletas_asignadas: Number(resumen.boletas_asignadas ?? 0),
      boletas_pagadas: Number(resumen.boletas_pagadas ?? 0),
      boletas_pendientes: Number(resumen.boletas_pendientes ?? 0),
      participantes: Number(resumen.participantes ?? 0),
      recaudado: Number(resumen.recaudado ?? 0),
      por_cobrar: Number(resumen.por_cobrar ?? 0),
      premios_pagados: Number(resumen.premios_pagados ?? 0),
      ganadoras: Number(resumen.ganadoras ?? 0),
      premios_por_pagar: Number(resumen.premios_por_pagar ?? 0),
    },
    boletas: boletas.map((b: any) => ({
      id: b.id,
      actividad_id: b.actividad_id,
      numero: b.numero,
      socio_id: b.socio_id,
      socio_nombre: b.socios?.nombre ?? null,
      nombre_externo: b.nombre_externo ?? null,
      pagada: !!b.pagada,
      fecha_pago: b.fecha_pago ?? null,
      transaccion_id: b.transaccion_id,
      es_ganadora: !!b.es_ganadora,
      premio_tipo: b.premio_tipo ?? null,
      notas: b.notas ?? null,
      premio_transaccion_id: b.premio_transaccion_id ?? null,
      premio_valor: b.premio_transaccion_id != null && b.premio_valor != null ? Number(b.premio_valor) : null,
      premio_fecha: b.premio_transaccion_id != null ? (txPremio.get(Number(b.premio_transaccion_id))?.fecha_pago ?? null) : null,
      premio_abonos:
        b.premio_transaccion_id != null
          ? ((b.premio_aplicaciones ?? []) as number[])
              .map((id) => txPremio.get(Number(id)))
              .filter((t): t is { fecha_pago: string | null; concepto: string; valor: number } => !!t)
              .map((t) => ({ concepto: t.concepto, valor: t.valor }))
          : [],
    })) as ActividadBoleta[],
  };
}

async function marcarBoletaPagada(id: number, pagada: boolean) {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("actividad_boletas")
    .update({
      pagada,
      fecha_pago: pagada ? new Date().toISOString().slice(0, 10) : null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

async function marcarBoletaGanadora(id: number, premio: "mayor" | "segundo" | null) {
  requireSupabaseEnv();
  const { error } = await supabase
    .from("actividad_boletas")
    .update({
      es_ganadora: premio !== null,
      premio_tipo: premio,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

/**
 * Paga el premio de una boleta ganadora (natillera_pagar_premio). El ganador
 * decide: lo que abona (ahorro, capital, intereses) y el resto se le entrega;
 * con extracto_id lo entregado queda unido a esa salida del banco.
 */
async function pagarPremio(p: PagoPremio) {
  requireSupabaseEnv();
  await q(
    supabase.rpc("natillera_pagar_premio", {
      p_boleta_id: p.boleta_id,
      p_valor: p.valor,
      p_fecha: p.fecha,
      p_extracto_id: p.extracto_id,
      p_aplicar: p.aplicar,
      p_periodo_id: p.periodo_id,
    }),
  );
  return { ok: true as const };
}

/** Anula un premio pagado en efectivo; si salió del banco se deshace desde Banco. */
async function anularPremio(boletaId: number) {
  requireSupabaseEnv();
  await q(supabase.rpc("natillera_anular_premio", { p_boleta_id: boletaId }));
  return { ok: true as const };
}

async function actualizarActividad(id: number, patch: ActividadPatch) {
  requireSupabaseEnv();
  // Solo mandar los campos que vienen definidos para no sobrescribir con null por accidente.
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) payload[k] = v;
  }
  if (Object.keys(payload).length === 0) return { ok: true as const };
  const { error } = await supabase.from("actividades").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true as const };
}

// -------------------- exports --------------------

export const apiSupabase = {
  resumen,
  panel,
  prestamosReferidos,
  referidos,
  crearReferido,
  tasasPrestamo,
  guardarTasa,
  crearPrestamo,
  egresosPendientes,
  sugerenciasConciliacion,
  desgloseExtracto,
  deshacerDesglose,
  detalladoPrestamos,
  extractosRango,
  aceptarSugerencias,
  sugerirDesgloseIA,
  categorizarExtractos,
  aplicarReglas,
  reglasBanco,
  guardarRegla,
  cambiarRegla,
  totalesGenerales,
  socios,
  socioById,
  matrizAhorro,
  matrizActividades,
  matrizConcepto,
  pagosDeCelda,
  repartirPago,
  eliminarPagoPrestamo,
  matrizInteresesPendientes,
  interesesPendientesDeCelda,
  interesesPendientesPorSocio,
  cuadreCaja,
  rubrosLiquidacion,
  ajustarUtilidad,
  sociosListos,
  liquidaDesde,
  marcarListo,
  liquidacionesAceptadas,
  marcarLiquidacionAceptada,
  liquidacionesPagadas,
  marcarLiquidacionPagada,
  cajaContada,
  guardarCaja,
  crearInteresPendiente,
  marcarInteresPendiente,
  borrarInteresPendiente,
  matrizDeudaActividades,
  cargosActividadDeCelda,
  crearCargoActividad,
  marcarCargoActividad,
  borrarCargoActividad,
  prestamosActivos,
  ocultarPrestamosSocio,
  corregirMontoPrestamo,
  movimientosParaDuplicados,
  borrarDuplicadosBanco,
  ahorrosBloqueados,
  bloquearAhorro,
  validacionMensual,
  marcasValidacion,
  historialRegistrado,
  eliminarSocio,
  ahorroDeSocio,
  retirarSocio,
  cambiarEstadoSocio,
  marcarValidacion,
  matrizPrestamos,
  moraIntereses,
  moraAhorros,
  liquidacion,
  bancos,
  ahorrosPorPeriodo,
  deudores,
  morosos,
  health,
  periodos,
  extractos,
  vincularExtracto,
  marcarOrigenExtracto,
  asignarSocioExtracto,
  sugerenciasDependencia,
  crearTransaccion,
  crearDesglose,
  crearMovimientoBanco,
  importarExtracto,
  contarExtractosRango,
  borrarExtractosRango,
  simularLiquidacion,
  eliminarTransaccion,
  buscarTransacciones,
  listarActividades,
  actividadDetalle,
  marcarBoletaPagada,
  marcarBoletaGanadora,
  actualizarActividad,
  pagarPremio,
  anularPremio,
  vincularAporteActividad,
  pagosSinBanco,
};
