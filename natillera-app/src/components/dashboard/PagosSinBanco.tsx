import { AlertTriangle, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, type PagoSinBanco } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatFechaCorta, nombreConcepto } from "@/lib/natillera/format";

/**
 * Aviso al desglosar una entrada del banco: pagos del socio, cerca de esa
 * fecha, que ya están registrados pero sin movimiento del banco (p. ej. los
 * del Excel). Si el movimiento es uno de ellos, se une en vez de crear otro.
 */
export function PagosSinBanco({
  socioId,
  fecha,
  usados,
  onUsar,
}: {
  socioId: number;
  fecha: string;
  /** Pagos que ya se agregaron al desglose. */
  usados: ReadonlySet<number>;
  onUsar: (p: PagoSinBanco) => void;
}) {
  const q = useApi(() => (fecha ? api.pagosSinBanco(socioId, fecha) : Promise.resolve([])), [socioId, fecha]);
  const pagos = (q.data ?? []).filter((p) => !usados.has(p.id));
  if (pagos.length === 0) return null;

  return (
    <div className="space-y-2 rounded-md border border-[var(--color-warning)]/50 bg-[var(--color-warning)]/5 p-3">
      <p className="flex items-start gap-2 text-xs text-[var(--color-text)]">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--color-warning)]" aria-hidden />
        <span>
          <span className="font-medium">Pagos de este socio ya registrados sin banco.</span> Si este movimiento es uno
          de ellos, úsalo en vez de registrarlo otra vez: así no queda duplicado.
        </span>
      </p>
      <ul className="space-y-1">
        {pagos.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="tabular-nums">
              {nombreConcepto(p.concepto)} · {formatCOP(p.valor)} · {formatFechaCorta(p.fecha_pago)}
            </span>
            <Button type="button" variant="outline" size="xs" onClick={() => onUsar(p)}>
              <Link2 />
              Usar este pago
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
