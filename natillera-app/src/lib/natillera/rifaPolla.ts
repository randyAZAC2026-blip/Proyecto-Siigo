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

/**
 * Actividades en la liquidación: con la regla de utilidad (supabase-utilidad-
 * actividades.sql) lo vendido menos premios, por boleta vendida; antes, lo que
 * el socio pagó de actividades.
 */
export function actividadesEnLiquidacion(f: Liquidacion): { valor: number; bruto: number; etiqueta: string; corto: string } {
  const v = Number(f.actividades);
  if (f.utilidad_actividades != null) {
    return { valor: v, bruto: Number(f.utilidad_actividades_bruta ?? v), etiqueta: "Utilidad actividades", corto: "Util. act." };
  }
  return { valor: v, bruto: Number(f.actividades_pagadas ?? v), etiqueta: "Actividades", corto: "Activid." };
}

/**
 * Intereses en la liquidación: con la regla de utilidad (supabase-rubros-
 * liquidacion.sql) su parte de los intereses que pagaron todos, según su
 * ahorro; antes, los intereses que él pagó.
 */
export function interesesEnLiquidacion(f: Liquidacion): { valor: number; bruto: number; etiqueta: string; corto: string } {
  if (f.utilidad_intereses != null) {
    const pct = ((f.participacion_ahorro ?? 0) * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 });
    return {
      valor: Number(f.intereses_pagados),
      bruto: Number(f.utilidad_intereses_bruta ?? f.intereses_pagados),
      etiqueta: `Utilidad intereses (${pct}% del ahorro)`,
      corto: "Util. int.",
    };
  }
  const v = Number(f.intereses_pagados);
  return { valor: v, bruto: Number(f.intereses_pagados_total ?? v), etiqueta: "Intereses pagados", corto: "Int. pag." };
}

/** Texto de cómo se calcularon las utilidades (o null si aún no aplican). */
export function resumenUtilidad(filas: Liquidacion[]): string | null {
  const f = filas.find((x) => x.rifa_polla_recaudado != null);
  if (!f) return null;
  const rec = Number(f.rifa_polla_recaudado);
  const pre = Number(f.rifa_polla_premios ?? 0);
  // Si ningún socio trae utilidad de multas, las multas son para el contador.
  const repartenMultas = filas.some((x) => x.utilidad_multas != null);
  const multas =
    f.multas_pagadas_total == null
      ? ""
      : repartenMultas
        ? ` Multas pagadas: ${formatCOP(Number(f.multas_pagadas_total))}, también según el ahorro.`
        : ` Multas pagadas: ${formatCOP(Number(f.multas_pagadas_total))}, son para el contador (no se reparten).`;
  const intereses =
    f.intereses_total != null ? ` Intereses de préstamos pagados por todos: ${formatCOP(Number(f.intereses_total))}, también según el ahorro.` : "";
  const act =
    f.actividades_recaudado_total != null
      ? ` Actividades: vendido ${formatCOP(Number(f.actividades_recaudado_total))} − premios ${formatCOP(Number(f.actividades_premios_total ?? 0))} = ${formatCOP(Number(f.actividades_recaudado_total) - Number(f.actividades_premios_total ?? 0))}, repartida por cada boleta que vendió el socio.`
      : "";
  return `Utilidad rifa polla: recaudado ${formatCOP(rec)} − premios ${formatCOP(pre)} = ${formatCOP(Math.max(0, rec - pre))}, repartida según el ahorro de cada socio.${multas}${intereses}${act}`;
}
