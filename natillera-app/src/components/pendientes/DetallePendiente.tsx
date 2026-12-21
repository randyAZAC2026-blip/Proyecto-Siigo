import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { mensajeCobro } from "@/lib/informes/mensajeCobro";
import type { PendienteSocio } from "@/lib/dashboard/api";

const celda = "px-2 py-1 text-xs";
const monto = `${celda} text-right tabular-nums`;

/** Detalle desplegado de un socio: cada cuota, interés y boleta atrasada. */
export function DetallePendiente({ p, fechaCorte }: { p: PendienteSocio; fechaCorte: string }) {
  const filas = [
    ...p.detalle.ahorros.map((a) => ({
      clave: `a-${a.periodo}`,
      tipo: "Ahorro",
      concepto: a.periodo,
      fecha: a.fecha_corte,
      dias: a.dias_atraso,
      valor: a.valor,
      mora: a.mora,
    })),
    ...p.detalle.intereses.map((i) => ({
      clave: `i-${i.prestamo_id}-${i.vencimiento}`,
      tipo: "Intereses",
      concepto: `Préstamo #${i.prestamo_id}`,
      fecha: i.vencimiento,
      dias: i.dias_atraso,
      valor: i.valor,
      mora: i.mora,
    })),
    ...p.detalle.rifas.map((r) => ({
      clave: `r-${r.boleta_id}`,
      tipo: "Rifa",
      concepto: `${r.actividad} · boleta ${r.numero}`,
      fecha: r.fecha_evento,
      dias: r.dias_atraso,
      valor: r.valor,
      mora: 0,
    })),
  ];
  return (
    <div className="space-y-2 bg-[var(--color-background)] p-3">
      <table className="w-full">
        <thead>
          <tr className="text-[11px] text-[var(--color-muted)]">
            <th className={`${celda} text-left font-medium`}>Tipo</th>
            <th className={`${celda} text-left font-medium`}>Concepto</th>
            <th className={`${celda} text-left font-medium`}>Vencía</th>
            <th className={`${celda} text-right font-medium`}>Días</th>
            <th className={`${celda} text-right font-medium`}>Valor</th>
            <th className={`${celda} text-right font-medium`}>Mora</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="border-t border-[var(--color-border)]">
              <td className={celda}>{f.tipo}</td>
              <td className={celda}>{f.concepto}</td>
              <td className={celda}>{formatFechaCorta(f.fecha)}</td>
              <td className={monto}>{f.dias}</td>
              <td className={monto}>{formatCOP(f.valor)}</td>
              <td className={monto}>{f.mora > 0 ? formatCOP(f.mora) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div data-print="hide">
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(mensajeCobro(p, fechaCorte))}`, "_blank")}
        >
          <MessageCircle className="size-4" aria-hidden /> Enviar cobro por WhatsApp
        </Button>
      </div>
    </div>
  );
}
