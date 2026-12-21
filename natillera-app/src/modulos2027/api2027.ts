/**
 * Natillera 2027 — acceso a datos (esquema natillera2027, aparte de 2026).
 * Requiere haber corrido scripts/natillera-2027/0002_entorno_2027.sql y
 * agregado natillera2027 en Supabase → Data API → "Exposed schemas".
 */
import { supabase } from "@/lib/supabase/client";

export const db = () => supabase.schema("natillera2027");

export interface Reglas2027 {
  cuota_ahorro_minima: number;
  cuota_ahorro_multiplo: number;
  rifa_mensual: number;
  dia_vencimiento: number;
  multa_por_dia: number;
  cuotas_vencidas_retiro: number;
  tasa_prestamo_socios: number;
  tasa_prestamo_referidos: number;
  tope_prestamo_veces_ahorro: number;
  cuota_administracion: number;
  intereses_para: string;
  multas_para: string;
  solo_banco: boolean;
}

export interface Ciclo2027 {
  id: number;
  anio: number;
  estado: "preparacion" | "abierto" | "cerrado";
  fecha_inicio: string;
  fecha_cierre: string;
}

export interface Mes2027 {
  id: number;
  mes: string;
  nombre: string;
  vence: string;
  cerrado: boolean;
}

export interface EstadoSocio2027 {
  inscripcion_id: number;
  socio_id: number;
  nombre: string;
  cuota_fija: number;
  mes_ingreso: string;
  estado: "activa" | "retirada";
  ahorro_comprometido: number;
  ahorro_pagado: number;
  ahorro_vencido: number;
  rifa_vencida: number;
  rifa_pagada: number;
  mora_causada: number;
  cuotas_vencidas_seguidas: number;
  alerta_retiro: boolean;
}

export interface Persona {
  id: number;
  nombre: string;
  identificacion: string | null;
  estado: string;
}

export interface Pago2027 {
  id: number;
  socio_id: number;
  fecha: string;
  valor: number;
  concepto: "ahorro" | "rifa";
  notas: string | null;
}

/** Traduce los errores típicos a algo que se entienda en pantalla. */
export function explicar(
  e: { message: string; code?: string } | null,
): never | void {
  if (!e) return;
  if (
    /schema must be one of|Invalid schema|PGRST106/i.test(
      `${e.message} ${e.code ?? ""}`,
    )
  ) {
    throw new Error(
      "Falta preparar 2027: corre scripts/natillera-2027/0002_entorno_2027.sql y agrega natillera2027 en Supabase → Data API → Exposed schemas.",
    );
  }
  throw new Error(e.message);
}

/** Supabase devuelve numeric como texto: se normaliza a número. */
export const num = (v: unknown) => (v == null ? 0 : Number(v));

export async function cargarCiclo(): Promise<{
  ciclo: Ciclo2027;
  reglas: Reglas2027;
  meses: Mes2027[];
}> {
  const c = await db().from("ciclos").select("*").eq("anio", 2027).single();
  explicar(c.error);
  const ciclo = c.data as Ciclo2027;
  const [r, m] = await Promise.all([
    db().from("reglas_ciclo").select("*").eq("ciclo_id", ciclo.id).single(),
    db()
      .from("meses")
      .select("id, mes, nombre, vence, cerrado")
      .eq("ciclo_id", ciclo.id)
      .order("mes"),
  ]);
  explicar(r.error);
  explicar(m.error);
  const raw = r.data as Record<string, unknown>;
  const reglas = { ...(raw as unknown as Reglas2027) };
  for (const k of [
    "cuota_ahorro_minima",
    "cuota_ahorro_multiplo",
    "rifa_mensual",
    "multa_por_dia",
    "tasa_prestamo_socios",
    "tasa_prestamo_referidos",
    "tope_prestamo_veces_ahorro",
    "cuota_administracion",
  ] as const) {
    reglas[k] = num(raw[k]);
  }
  return { ciclo, reglas, meses: (m.data ?? []) as Mes2027[] };
}

export async function estadoSocios(): Promise<EstadoSocio2027[]> {
  const { data, error } = await db()
    .from("vw_estado_socio")
    .select("*")
    .order("nombre");
  explicar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    ...(f as unknown as EstadoSocio2027),
    cuota_fija: num(f.cuota_fija),
    ahorro_comprometido: num(f.ahorro_comprometido),
    ahorro_pagado: num(f.ahorro_pagado),
    ahorro_vencido: num(f.ahorro_vencido),
    rifa_vencida: num(f.rifa_vencida),
    rifa_pagada: num(f.rifa_pagada),
    mora_causada: num(f.mora_causada),
    cuotas_vencidas_seguidas: num(f.cuotas_vencidas_seguidas),
  }));
}

/** Personas de la natillera (las de 2026 y las nuevas) que se pueden inscribir. */
export async function personas(): Promise<Persona[]> {
  const { data, error } = await supabase
    .from("socios")
    .select("id, nombre, identificacion, estado")
    .eq("tipo", "persona")
    .order("nombre");
  explicar(error);
  return (data ?? []) as Persona[];
}

/** Persona nueva (entra en 2027): queda en socios y luego se inscribe. */
export async function crearPersona(
  nombre: string,
  identificacion: string,
  telefono: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("socios")
    .insert({
      nombre: nombre.trim(),
      identificacion: identificacion.trim() || null,
      telefono: telefono.trim() || null,
      tipo: "persona",
    })
    .select("id")
    .single();
  explicar(error);
  return (data as { id: number }).id;
}

export async function inscribir(
  socioId: number,
  cuotaFija: number,
  mesIngreso: string,
): Promise<void> {
  const { error } = await db().rpc("inscribir", {
    p_socio_id: socioId,
    p_cuota_fija: cuotaFija,
    p_mes_ingreso: mesIngreso,
  });
  explicar(error);
}

export async function registrarPago(p: {
  socioId: number;
  fecha: string;
  valor: number;
  concepto: "ahorro" | "rifa";
  notas: string;
  /** Movimiento del banco del que sale este pago (Banco 2027). */
  movimientoId?: number;
}): Promise<void> {
  const { error } = await db().rpc("registrar_pago", {
    p_socio_id: p.socioId,
    p_fecha: p.fecha,
    p_valor: p.valor,
    p_concepto: p.concepto,
    p_notas: p.notas.trim() || null,
    p_movimiento_banco_id: p.movimientoId ?? null,
  });
  explicar(error);
}

export async function pagosRecientes(): Promise<Pago2027[]> {
  const { data, error } = await db()
    .from("pagos")
    .select("id, socio_id, fecha, valor, concepto, notas")
    .eq("anulado", false)
    .order("fecha", { ascending: false })
    .order("id", { ascending: false })
    .limit(30);
  explicar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    ...(f as unknown as Pago2027),
    valor: num(f.valor),
  }));
}
