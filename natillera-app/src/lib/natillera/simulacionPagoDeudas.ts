import type { Liquidacion } from "@/lib/dashboard/api";

/** Resultado por socio de la simulación "si los que deben pagan". */
export interface SimulacionSocio {
  /** Lo que recibiría (o seguiría debiendo) en la simulación. */
  neto: number;
  /** Lo que paga en efectivo (solo los que quedan debiendo). */
  paga: number;
  /** Lo que le sube por el reparto de lo que pagan los demás. */
  reparto: number;
}

export interface SimulacionPagos {
  porSocio: Map<number, SimulacionSocio>;
  /** Intereses pendientes que se cobran y se reparten. */
  intereses: number;
  /** Actividades pendientes que se cobran y se reparten. */
  actividades: number;
  /** Lo que se le suma al contador: multas pendientes + partes de quien no tiene derecho. */
  contador: number;
}

const n = (v: unknown) => Number(v ?? 0);

/**
 * Simula que todos los que deben pagan lo que deben: préstamos, multas,
 * intereses y actividades pendientes.
 *  · Al que queda debiendo (neto negativo) le queda su ahorro + utilidades
 *    − administración − gastos: la columna muestra eso y cuánto paga.
 *  · Los intereses pendientes cobrados se reparten entre todos según el
 *    ahorro; las actividades pendientes, según la utilidad de actividades de
 *    cada uno (lo que vendió; es aproximado).
 *  · Las multas pendientes, y la parte de quien no tiene derecho a ese rubro,
 *    van al contador.
 * `filas` debe traer todos los socios de la liquidación (también retirados)
 * para que el reparto sea completo.
 */
export function simularPagoDeudas(filas: Liquidacion[]): SimulacionPagos {
  const intereses = filas.reduce((t, f) => t + n(f.deducc_intereses_pendientes), 0);
  const actividades = filas.reduce((t, f) => t + n(f.deducc_actividades_pendientes), 0);
  const multas = filas.reduce((t, f) => t + n(f.deducc_multas), 0);
  const ahorroTotal = filas.reduce((t, f) => t + Math.max(0, n(f.ahorro)), 0);
  const actBase = (f: Liquidacion) => Math.max(0, n(f.utilidad_actividades_bruta ?? f.actividades));
  const actTotal = filas.reduce((t, f) => t + actBase(f), 0);

  const porSocio = new Map<number, SimulacionSocio>();
  let contador = multas;
  for (const f of filas) {
    const sin = f.liquida_sin ?? [];
    const parteInt = ahorroTotal > 0 ? (intereses * Math.max(0, n(f.ahorro))) / ahorroTotal : 0;
    const parteAct = actTotal > 0 ? (actividades * actBase(f)) / actTotal : 0;
    const extraInt = sin.includes("intereses") ? 0 : Math.round(parteInt);
    const extraAct = sin.includes("actividades") ? 0 : Math.round(parteAct);
    if (sin.includes("intereses")) contador += parteInt;
    if (sin.includes("actividades")) contador += parteAct;
    const deudas =
      n(f.deducc_prestamo) + n(f.deducc_multas) + n(f.deducc_intereses_pendientes) + n(f.deducc_actividades_pendientes);
    const paga = f.neto_a_recibir < 0 ? deudas : 0;
    porSocio.set(f.id, { neto: f.neto_a_recibir + paga + extraInt + extraAct, paga, reparto: extraInt + extraAct });
  }
  return { porSocio, intereses, actividades, contador: Math.round(contador) };
}
