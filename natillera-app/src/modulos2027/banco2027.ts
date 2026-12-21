/**
 * Natillera 2027 — Banco: movimientos del extracto (natillera2027.movimientos_banco)
 * y cuentas de origen aprendidas (natillera2027.cuentas_origen).
 * Nunca concilia solo: la administración elige el socio y confirma.
 */
import { supabase } from "@/lib/supabase/client";
import type { FilaExtracto } from "@/lib/natillera/leerExtracto";
import { db, explicar, num, registrarPago } from "@/modulos2027/api2027";
import { huellas, type CuentaOrigen } from "@/modulos2027/sugerencias2027";

export interface PagoDeMovimiento {
  id: number;
  socio_id: number;
  valor: number;
  concepto: "ahorro" | "rifa";
}

export interface Movimiento2027 {
  id: number;
  fecha: string;
  monto: number;
  descripcion: string | null;
  dependencia: string | null;
  saldo: number | null;
  socio_id: number | null;
  pagos: PagoDeMovimiento[];
  /** Lo que ya se aplicó a socios (suma de sus pagos no anulados). */
  aplicado: number;
}

export async function movimientos(): Promise<Movimiento2027[]> {
  const { data, error } = await db()
    .from("movimientos_banco")
    .select(
      "id, fecha, monto, descripcion, dependencia, saldo, socio_id, pagos(id, socio_id, valor, concepto, anulado)",
    )
    .order("fecha", { ascending: false })
    .order("id", { ascending: false });
  explicar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((f) => {
    const pagos = ((f.pagos ?? []) as Record<string, unknown>[])
      .filter((p) => p.anulado !== true)
      .map((p) => ({
        ...(p as unknown as PagoDeMovimiento),
        valor: num(p.valor),
      }));
    return {
      ...(f as unknown as Movimiento2027),
      monto: num(f.monto),
      saldo: f.saldo == null ? null : num(f.saldo),
      pagos,
      aplicado: pagos.reduce((s, p) => s + p.valor, 0),
    };
  });
}

export async function cuentasOrigen(): Promise<CuentaOrigen[]> {
  const { data, error } = await db()
    .from("cuentas_origen")
    .select(
      "dependencia, socio_id, veces, principal, monto_tipico, conceptos, desde_2026",
    );
  explicar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((c) => ({
    ...(c as unknown as CuentaOrigen),
    veces: num(c.veces),
    monto_tipico: c.monto_tipico == null ? null : num(c.monto_tipico),
  }));
}

/** Nombres de todos los socios (para sugerencias de quien aún no se inscribe). */
export async function nombresSocios(): Promise<Map<number, string>> {
  const { data, error } = await supabase.from("socios").select("id, nombre");
  explicar(error);
  return new Map(
    ((data ?? []) as { id: number; nombre: string }[]).map((s) => [
      s.id,
      s.nombre,
    ]),
  );
}

/**
 * Guarda el extracto. Los movimientos que ya estaban (misma huella) no se
 * repiten. Devuelve cuántos entraron nuevos.
 */
export async function guardarExtracto(
  cicloId: number,
  filas: FilaExtracto[],
): Promise<{ nuevos: number; repetidos: number }> {
  const h = huellas(filas);
  const registros = filas.map((f, i) => ({
    ciclo_id: cicloId,
    fecha: f.fecha,
    monto: f.monto,
    descripcion: f.descripcion,
    dependencia: f.dependencia,
    saldo: f.saldo,
    huella: h[i],
  }));
  let nuevos = 0;
  for (let i = 0; i < registros.length; i += 200) {
    const { data, error } = await db()
      .from("movimientos_banco")
      .upsert(registros.slice(i, i + 200), {
        onConflict: "huella",
        ignoreDuplicates: true,
      })
      .select("id");
    explicar(error);
    nuevos += (data ?? []).length;
  }
  return { nuevos, repetidos: registros.length - nuevos };
}

/** Aprende que esa cuenta es del socio (o refuerza lo que ya sabía). */
async function aprenderCuenta(
  dependencia: string,
  socioId: number,
  monto: number,
  conceptos: string[],
) {
  const { data, error } = await db()
    .from("cuentas_origen")
    .select("veces, principal, monto_tipico, conceptos")
    .eq("dependencia", dependencia)
    .eq("socio_id", socioId)
    .maybeSingle();
  explicar(error);
  const previo = data as {
    veces: number;
    principal: boolean;
    monto_tipico: number | null;
    conceptos: Record<string, number>;
  } | null;
  const cuenta = { ...(previo?.conceptos ?? {}) };
  for (const c of conceptos) cuenta[c] = (cuenta[c] ?? 0) + 1;
  let principal = previo?.principal ?? false;
  if (!previo) {
    const otros = await db()
      .from("cuentas_origen")
      .select("socio_id")
      .eq("dependencia", dependencia)
      .limit(1);
    explicar(otros.error);
    principal = (otros.data ?? []).length === 0;
  }
  const r = await db()
    .from("cuentas_origen")
    .upsert(
      {
        dependencia,
        socio_id: socioId,
        veces: num(previo?.veces) + 1,
        principal,
        monto_tipico: previo?.monto_tipico ?? monto,
        conceptos: cuenta,
        actualizado_en: new Date().toISOString(),
      },
      { onConflict: "dependencia,socio_id" },
    );
  explicar(r.error);
}

/**
 * Aplica (parte de) un movimiento a un socio: un pago de ahorro y/o uno de
 * rifa, ambos unidos al movimiento. Luego marca el movimiento con el socio y
 * aprende la cuenta de origen.
 */
export async function aplicarMovimiento(p: {
  movimiento: Movimiento2027;
  socioId: number;
  ahorro: number;
  rifa: number;
  notas: string;
}): Promise<void> {
  const { movimiento: m } = p;
  const restante = m.monto - m.aplicado;
  if (p.ahorro < 0 || p.rifa < 0 || p.ahorro + p.rifa <= 0)
    throw new Error("Indica cuánto es ahorro y cuánto rifa.");
  if (p.ahorro + p.rifa > restante)
    throw new Error("Lo aplicado supera lo que queda del movimiento.");
  const base = {
    socioId: p.socioId,
    fecha: m.fecha,
    notas: p.notas,
    movimientoId: m.id,
  };
  if (p.ahorro > 0)
    await registrarPago({ ...base, valor: p.ahorro, concepto: "ahorro" });
  if (p.rifa > 0)
    await registrarPago({ ...base, valor: p.rifa, concepto: "rifa" });
  const u = await db()
    .from("movimientos_banco")
    .update({ socio_id: p.socioId })
    .eq("id", m.id);
  explicar(u.error);
  if (m.dependencia) {
    const conceptos = [
      ...(p.ahorro > 0 ? ["AHORRO"] : []),
      ...(p.rifa > 0 ? ["RIFA_CHANCE"] : []),
    ];
    await aprenderCuenta(m.dependencia.trim(), p.socioId, m.monto, conceptos);
  }
}
