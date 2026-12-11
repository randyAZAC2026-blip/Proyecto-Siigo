import type { Liquidacion } from "@/lib/dashboard/api";
import type { TarjetaUtilidad } from "@/components/dashboard/TarjetasUtilidad";
import { formatCOP } from "@/lib/natillera/format";
import { rifaEnLiquidacion } from "@/lib/natillera/rifaPolla";

const n = (v: unknown) => Number(v ?? 0);
const porMillon = (total: number, ahorro: number) => (ahorro > 0 ? Math.round((total / ahorro) * 1_000_000) : 0);
const pct = (total: number, ahorro: number) =>
  ahorro > 0 ? ((total / ahorro) * 100).toLocaleString("es-CO", { maximumFractionDigits: 1 }) : "0";

/**
 * Totales del año de cada utilidad, para la cabecera de Liquidación.
 * `todos` = todas las filas de la vista (para los pozos del año); `filas` =
 * las que se muestran (lo que les toca a esos socios).
 */
export function tarjetasUtilidadAnio(todos: Liquidacion[], filas: Liquidacion[]): TarjetaUtilidad[] {
  const f0 = todos[0];
  if (!f0) return [];
  const ahorroTodos = todos.reduce((t, f) => t + Math.max(0, n(f.ahorro)), 0);
  const intereses = n(f0.intereses_total);
  const actRec = n(f0.actividades_recaudado_total);
  const actPre = n(f0.actividades_premios_total);
  const rifa = Math.max(0, n(f0.rifa_polla_recaudado) - n(f0.rifa_polla_premios));
  const sum = (fn: (f: Liquidacion) => number) => filas.reduce((t, f) => t + fn(f), 0);
  const aSocios = sum((f) => n(f.intereses_pagados)) + sum((f) => n(f.actividades)) + sum((f) => rifaEnLiquidacion(f).valor);
  return [
    {
      titulo: "Utilidad de intereses",
      valor: intereses,
      detalle: `Préstamos pagados por todos · se reparte según el ahorro: ${pct(intereses, ahorroTodos)} % (${formatCOP(porMillon(intereses, ahorroTodos))} por cada $ 1.000.000 ahorrado)`,
    },
    {
      titulo: "Utilidad de actividades",
      valor: actRec - actPre,
      detalle: `Vendido ${formatCOP(actRec)} − premios ${formatCOP(actPre)} · se reparte por cada boleta que vendió el socio`,
    },
    {
      titulo: "Utilidad de rifa polla",
      valor: rifa,
      detalle: `Recaudado − premios · se reparte según el ahorro: ${formatCOP(porMillon(rifa, ahorroTodos))} por cada $ 1.000.000 ahorrado`,
    },
    {
      titulo: "Utilidades a los socios",
      valor: aSocios,
      detalle: "Lo que les toca en esta liquidación (intereses + actividades + rifa polla)",
      fuerte: true,
    },
  ];
}
