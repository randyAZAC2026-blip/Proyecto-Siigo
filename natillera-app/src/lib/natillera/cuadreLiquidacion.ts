import type { Liquidacion, Socio } from "@/lib/dashboard/api";
import { CONTADOR_DONA_MULTAS_Y_SIN_DERECHO, repartirAdministracion } from "@/lib/natillera/repartoAdministracion";

export interface RenglonSocio {
  id: number;
  nombre: string;
  valor: number;
}

export interface CuadreLiquidacion {
  /** Socios activos que quedan debiendo (neto negativo): cuentas por cobrar. */
  porCobrar: RenglonSocio[];
  porCobrarTotal: number;
  /** Socios activos con saldo a favor; `pagada` = ya se les pagó. */
  aPagar: (RenglonSocio & { pagada: boolean })[];
  /** Lo que falta por pagar a socios (sin los ya pagados). */
  aPagarTotal: number;
  /** Administración total descontada (se divide entre digitador y contador). */
  administracionTotal: number;
  /**
   * Contador: 80 % de la administración (+ multas pagadas y utilidades sin
   * derecho si no las dona). `donado`: lo que dona a la natillera.
   */
  contador: { administracion: number; multas: number; sinDerecho: number; donado: number; total: number };
  /** Digitador: 20 % de la administración. */
  digitador: number;
  /** Retirados: aparte (no entran en el resultado). */
  retirados: { porPagar: number; porCobrar: number };
}

const n = (v: unknown) => Number(v ?? 0);

/**
 * Cuentas para saber si alcanza la plata para pagar la liquidación: lo que
 * deben los socios que quedan en negativo, lo que falta por pagar a los que
 * tienen saldo a favor y lo que recibe el contador (administración, multas
 * pagadas y utilidades que no les tocan a algunos socios).
 */
export function cuadreLiquidacion(liq: Liquidacion[], socios: Socio[], pagadas: Set<number> | null): CuadreLiquidacion {
  const estado = new Map(socios.map((s) => [s.id, s.estado]));
  const activos = liq.filter((f) => estado.get(f.id) === "activo");
  const retirados = liq.filter((f) => estado.get(f.id) !== "activo");
  const porNombre = (a: RenglonSocio, b: RenglonSocio) => a.nombre.localeCompare(b.nombre, "es");

  const porCobrar = activos
    .filter((f) => f.neto_a_recibir < 0)
    .map((f) => ({ id: f.id, nombre: f.nombre, valor: -f.neto_a_recibir }))
    .sort((a, b) => b.valor - a.valor);
  const aPagar = activos
    .filter((f) => f.neto_a_recibir > 0)
    .map((f) => ({ id: f.id, nombre: f.nombre, valor: f.neto_a_recibir, pagada: pagadas?.has(f.id) ?? false }))
    .sort(porNombre);

  const administracion = activos.reduce((t, f) => t + n(f.deducc_administracion), 0);
  const multas = Math.max(0, ...liq.map((f) => n(f.multas_pagadas_total)));
  const sinDerecho = liq.reduce((t, f) => t + n(f.para_la_casa), 0);
  const adm = repartirAdministracion(administracion);

  return {
    porCobrar,
    porCobrarTotal: porCobrar.reduce((t, r) => t + r.valor, 0),
    aPagar,
    aPagarTotal: aPagar.filter((r) => !r.pagada).reduce((t, r) => t + r.valor, 0),
    administracionTotal: administracion,
    contador: {
      administracion: adm.contador,
      multas,
      sinDerecho,
      donado: CONTADOR_DONA_MULTAS_Y_SIN_DERECHO ? multas + sinDerecho : 0,
      total: adm.contador + (CONTADOR_DONA_MULTAS_Y_SIN_DERECHO ? 0 : multas + sinDerecho),
    },
    digitador: adm.digitador,
    retirados: {
      porPagar: retirados.reduce((t, f) => t + Math.max(0, f.neto_a_recibir), 0),
      porCobrar: retirados.reduce((t, f) => t + Math.max(0, -f.neto_a_recibir), 0),
    },
  };
}
