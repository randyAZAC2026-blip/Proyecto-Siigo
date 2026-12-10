import type { Liquidacion } from "@/lib/dashboard/api";

/** Resultado por socio de la simulación "si los que deben pagan". */
export interface SimulacionSocio {
  /** Lo que recibiría en la simulación (los que deben quedan en cero). */
  neto: number;
  /** Lo que paga en efectivo: el saldo negativo de su neto (solo los que quedan debiendo). */
  paga: number;
}

export interface SimulacionPagos {
  porSocio: Map<number, SimulacionSocio>;
  /** Lo que entra si todos los que quedan debiendo pagan su saldo. */
  entra: number;
}

/**
 * Simula que los que quedan debiendo en la liquidación (neto negativo) pagan
 * ese saldo y quedan en cero. A los demás no les cambia nada.
 * Los intereses, actividades y multas pendientes que se cubren con ese pago
 * por ahora no se reparten (quedan como fantasma: no afectan a nadie).
 */
export function simularPagoDeudas(filas: Liquidacion[]): SimulacionPagos {
  const porSocio = new Map<number, SimulacionSocio>();
  let entra = 0;
  for (const f of filas) {
    const paga = f.neto_a_recibir < 0 ? -f.neto_a_recibir : 0;
    entra += paga;
    porSocio.set(f.id, { neto: f.neto_a_recibir + paga, paga });
  }
  return { porSocio, entra };
}
