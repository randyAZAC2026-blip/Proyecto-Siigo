import { Calculator } from "lucide-react";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Lo que recibe el contador en la liquidación: la administración que se
 * descuenta a cada socio, las multas pagadas (no se reparten) y las utilidades
 * que no les tocan a algunos socios. Abajo, el total a pagar (socios con saldo
 * a favor + contador).
 */
export function ContadorAdministracion({
  administracion,
  socios,
  cuota,
  multas,
  sinDerecho,
  aSocios,
}: {
  /** Total de administración descontada. */
  administracion: number;
  /** Socios a los que se les descuenta. */
  socios: number;
  /** Cuota por socio (si es la misma para todos). */
  cuota: number | null;
  /** Multas pagadas en el año. */
  multas: number;
  /** Utilidades que no les cuentan a algunos socios (rubros quitados). */
  sinDerecho: number;
  /** Lo que se les paga a los socios con saldo a favor. */
  aSocios: number;
}) {
  const contador = administracion + multas + sinDerecho;
  if (contador <= 0) return null;
  const fila = (label: string, valor: number, clase = "") => (
    <div className={`flex justify-between gap-4 ${clase}`}>
      <span className={clase ? "" : "text-[var(--color-muted)]"}>{label}</span>
      <span>{formatCOP(valor)}</span>
    </div>
  );
  return (
    <div
      data-contador
      className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#e3f1e7] text-[var(--color-primary)]">
          <Calculator className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-sm font-semibold">Contador</p>
            <p className="text-xs text-[var(--color-muted)]">
              Recibe la administración que se descuenta a cada socio, las multas pagadas (no se reparten) y las
              utilidades que no les tocan a algunos socios.
            </p>
          </div>
          <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
            {administracion > 0 &&
              fila(
                cuota ? `Administración (${socios} × ${formatCOP(cuota)})` : `Administración (${socios} socios)`,
                administracion,
              )}
            {multas > 0 && fila("Multas pagadas", multas)}
            {sinDerecho > 0 && fila("Utilidades que no les tocan a algunos socios", sinDerecho)}
            {fila("Recibe el contador", contador, "border-t border-[var(--color-border)] pt-1 font-semibold")}
          </div>
          <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
            {fila("A los socios con saldo a favor", aSocios)}
            {fila("+ Contador", contador)}
            {fila("Total a pagar", aSocios + contador, "border-t border-[var(--color-border)] pt-1 font-semibold")}
          </div>
        </div>
      </div>
    </div>
  );
}
