import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type { PendienteSocio } from "@/lib/dashboard/api";

/** Texto de cobro para WhatsApp con el detalle de lo que el socio debe. */
export function mensajeCobro(p: PendienteSocio, fechaCorte: string): string {
  const l: string[] = [`Hola ${p.socio}, este es tu estado de pendientes en la natillera al ${formatFechaCorta(fechaCorte)}:`, ""];
  if (p.ahorros_atrasados > 0) {
    l.push(`• Ahorro: ${p.ahorros_atrasados} cuota(s) por ${formatCOP(p.valor_ahorros)}`);
    for (const a of p.detalle.ahorros) l.push(`   - ${a.periodo} (vencía ${formatFechaCorta(a.fecha_corte)}, ${a.dias_atraso} días)`);
    if (p.mora_ahorros > 0) l.push(`   Mora: ${formatCOP(p.mora_ahorros)}`);
  }
  if (p.intereses_atrasados > 0) {
    l.push(`• Intereses de préstamo: ${p.intereses_atrasados} cuota(s) por ${formatCOP(p.valor_intereses)}`);
    if (p.mora_intereses > 0) l.push(`   Mora: ${formatCOP(p.mora_intereses)}`);
  }
  if (p.boletas_atrasadas > 0) {
    l.push(`• Rifas/actividades: ${p.boletas_atrasadas} boleta(s) por ${formatCOP(p.valor_rifas)}`);
    for (const r of p.detalle.rifas) l.push(`   - ${r.actividad} #${r.numero}`);
  }
  l.push("", `Total pendiente: ${formatCOP(p.total)}`, "La mora es de $1.000 por día de atraso. ¡Gracias!");
  return l.join("\n");
}
