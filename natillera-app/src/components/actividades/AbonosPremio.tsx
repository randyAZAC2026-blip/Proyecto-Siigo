import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ConceptoAbonoPremio, Periodo } from "@/lib/dashboard/api";
import { formatCOP, parseCOP } from "@/lib/natillera/format";

export const DESTINOS: { concepto: ConceptoAbonoPremio; texto: string }[] = [
  { concepto: "AHORRO", texto: "A su ahorro" },
  { concepto: "ABONO_PRESTAMO", texto: "A capital del préstamo" },
  { concepto: "INTERESES_PRESTAMO", texto: "A intereses del préstamo" },
];

/**
 * Lo que el ganador decide abonar con su premio. Cada valor queda como un
 * pago suyo en ese concepto; lo que no se abone se le entrega.
 */
export function AbonosPremio({
  valores,
  onCambio,
  saldoPrestamos,
  periodos,
  periodoId,
  onPeriodo,
}: {
  valores: Record<ConceptoAbonoPremio, number>;
  onCambio: (concepto: ConceptoAbonoPremio, valor: number) => void;
  /** Saldo de sus préstamos activos; null si aún no se sabe. */
  saldoPrestamos: number | null;
  periodos: Periodo[];
  periodoId: string;
  onPeriodo: (id: string) => void;
}) {
  const sinPrestamo = saldoPrestamos !== null && saldoPrestamos <= 0;
  const hayAbonos = Object.values(valores).some((v) => v > 0);

  return (
    <div className="space-y-2 rounded-md border border-[var(--color-border)] p-3">
      <div>
        <Label>¿Abona parte del premio?</Label>
        <p className="text-xs text-[var(--color-muted)]">
          Es decisión del ganador. Lo que se abone no sale de la natillera; el resto se le entrega.
          {saldoPrestamos !== null &&
            (sinPrestamo ? " No tiene préstamos activos." : ` Debe ${formatCOP(saldoPrestamos)} en préstamos.`)}
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {DESTINOS.map(({ concepto, texto }) => {
          const deshabilitado = concepto !== "AHORRO" && sinPrestamo;
          return (
            <div key={concepto} className="space-y-1">
              <Label htmlFor={`abono-${concepto}`} className="text-xs font-normal text-[var(--color-muted)]">
                {texto}
              </Label>
              <Input
                id={`abono-${concepto}`}
                inputMode="numeric"
                placeholder="$0"
                disabled={deshabilitado}
                value={valores[concepto] > 0 ? formatCOP(valores[concepto]) : ""}
                onChange={(e) => onCambio(concepto, parseCOP(e.target.value))}
              />
            </div>
          );
        })}
      </div>
      {hayAbonos && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Label htmlFor="abono-periodo" className="text-xs font-normal text-[var(--color-muted)]">
            Periodo de los abonos
          </Label>
          <select
            id="abono-periodo"
            value={periodoId}
            onChange={(e) => onPeriodo(e.target.value)}
            className="h-8 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs"
          >
            <option value="">Sin periodo</option>
            {periodos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
