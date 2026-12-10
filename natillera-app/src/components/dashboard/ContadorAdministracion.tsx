import { Calculator } from "lucide-react";
import { formatCOP } from "@/lib/natillera/format";

/**
 * La administración que se descuenta a cada socio en la liquidación es para
 * el contador: aquí se muestra cuánto recibe y cuánto hay que pagar en total
 * (socios con saldo a favor + contador).
 */
export function ContadorAdministracion({
  administracion,
  socios,
  cuota,
  aSocios,
}: {
  /** Total de administración descontada. */
  administracion: number;
  /** Socios a los que se les descuenta. */
  socios: number;
  /** Cuota por socio (si es la misma para todos). */
  cuota: number | null;
  /** Lo que se les paga a los socios con saldo a favor. */
  aSocios: number;
}) {
  if (administracion <= 0) return null;
  return (
    <div
      data-contador
      className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#e3f1e7] text-[var(--color-primary)]">
          <Calculator className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-sm font-semibold">Contador · recibe la administración</p>
            <p className="text-xs text-[var(--color-muted)]">
              La administración que se descuenta a cada socio en su liquidación es para el contador
              {cuota ? ` (${socios} socios × ${formatCOP(cuota)})` : ` (${socios} socios)`}.
            </p>
          </div>
          <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
            <div className="flex justify-between gap-4">
              <span className="text-[var(--color-muted)]">A los socios con saldo a favor</span>
              <span>{formatCOP(aSocios)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[var(--color-muted)]">+ Contador (administración)</span>
              <span>{formatCOP(administracion)}</span>
            </div>
            <div className="flex justify-between gap-4 border-t border-[var(--color-border)] pt-1 font-semibold">
              <span>Total a pagar</span>
              <span>{formatCOP(aSocios + administracion)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
