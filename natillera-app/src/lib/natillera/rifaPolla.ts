import type { Liquidacion } from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Lo de la rifa que cuenta en la liquidación del socio. Con la regla de la
 * utilidad (supabase-utilidades.sql): su parte de (recaudado − premios)
 * según su ahorro. Antes de correr ese SQL: la rifa que él pagó.
 */
export function rifaEnLiquidacion(f: Liquidacion): { valor: number; esUtilidad: boolean; etiqueta: string; detalle: string } {
  if (f.utilidad_rifa_polla != null) {
    const pct = ((f.participacion_ahorro ?? 0) * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 });
    return {
      valor: Number(f.utilidad_rifa_polla),
      esUtilidad: true,
      etiqueta: `Utilidad rifa polla (${pct}% del ahorro)`,
      detalle: `Pagó ${formatCOP(Number(f.rifa_chance))} en rifa; le toca el ${pct}% de la utilidad`,
    };
  }
  return { valor: Number(f.rifa_chance), esUtilidad: false, etiqueta: "Rifa / chance", detalle: "Rifa que pagó" };
}

/** Utilidad de las multas pagadas que le toca al socio, o null si aún no aplica (falta el SQL). */
export function multasEnLiquidacion(f: Liquidacion): { valor: number; etiqueta: string } | null {
  if (f.utilidad_multas == null) return null;
  const pct = ((f.participacion_ahorro ?? 0) * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 });
  return { valor: Number(f.utilidad_multas), etiqueta: `Utilidad multas (${pct}% del ahorro)` };
}

/** Texto de cómo se calcularon las utilidades (o null si aún no aplican). */
export function resumenUtilidad(filas: Liquidacion[]): string | null {
  const f = filas.find((x) => x.rifa_polla_recaudado != null);
  if (!f) return null;
  const rec = Number(f.rifa_polla_recaudado);
  const pre = Number(f.rifa_polla_premios ?? 0);
  const multas =
    f.multas_pagadas_total != null ? ` Multas pagadas: ${formatCOP(Number(f.multas_pagadas_total))}, también según el ahorro.` : "";
  return `Utilidad rifa polla: recaudado ${formatCOP(rec)} − premios ${formatCOP(pre)} = ${formatCOP(Math.max(0, rec - pre))}, repartida según el ahorro de cada socio.${multas}`;
}
