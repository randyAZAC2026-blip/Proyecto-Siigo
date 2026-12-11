import { Calculator } from "lucide-react";
import { formatCOP } from "@/lib/natillera/format";
import { CONTADOR_DONA_MULTAS_Y_SIN_DERECHO as DONA, PCT_CONTADOR, PCT_DIGITADOR, repartirAdministracion } from "@/lib/natillera/repartoAdministracion";

/**
 * Lo que reciben el contador y el digitador en la liquidación. La
 * administración que se descuenta a cada socio se divide: 20 % digitador y
 * 80 % contador. El contador recibe además las multas pagadas (no se
 * reparten) y las utilidades que no les tocan a algunos socios. Abajo, el
 * total a pagar (socios con saldo a favor + contador + digitador).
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
  const adm = repartirAdministracion(administracion);
  // Si el contador las dona, las multas y las utilidades sin derecho quedan en la natillera.
  const contador = adm.contador + (DONA ? 0 : multas + sinDerecho);
  if (contador + adm.digitador <= 0) return null;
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
            <p className="text-sm font-semibold">Contador y digitador</p>
            <p className="text-xs text-[var(--color-muted)]">
              La administración que se descuenta a cada socio
              {cuota ? ` (${socios} × ${formatCOP(cuota)} = ${formatCOP(administracion)})` : ` (${formatCOP(administracion)})`} se divide:{" "}
              {PCT_DIGITADOR} para el digitador y {PCT_CONTADOR} para el contador.{" "}
              {DONA
                ? "Las multas pagadas y las utilidades que no les tocan a algunos socios el contador las dona: quedan como disponible de la natillera."
                : "El contador recibe además las multas pagadas y las utilidades que no les tocan a algunos socios."}
            </p>
          </div>
          <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
            {administracion > 0 && fila(`Administración (${PCT_CONTADOR})`, adm.contador)}
            {!DONA && multas > 0 && fila("Multas pagadas", multas)}
            {!DONA && sinDerecho > 0 && fila("Utilidades que no les tocan a algunos socios", sinDerecho)}
            {fila("Recibe el contador", contador, "border-t border-[var(--color-border)] pt-1 font-semibold")}
          </div>
          {DONA && multas + sinDerecho > 0 && (
            <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
              {fila("Donado a la natillera: multas pagadas", multas)}
              {fila("Donado a la natillera: utilidades sin derecho", sinDerecho)}
              {fila("Queda como disponible de la natillera", multas + sinDerecho, "border-t border-[var(--color-border)] pt-1 font-semibold")}
            </div>
          )}
          {adm.digitador > 0 && (
            <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
              {fila(`Recibe el digitador (${PCT_DIGITADOR} de la administración)`, adm.digitador, "font-semibold")}
            </div>
          )}
          <div className="grid gap-1 text-sm tabular-nums sm:max-w-md">
            {fila("A los socios con saldo a favor", aSocios)}
            {fila("+ Contador", contador)}
            {adm.digitador > 0 && fila("+ Digitador", adm.digitador)}
            {fila("Total a pagar", aSocios + contador + adm.digitador, "border-t border-[var(--color-border)] pt-1 font-semibold")}
          </div>
        </div>
      </div>
    </div>
  );
}
