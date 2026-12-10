import { Plus, X } from "lucide-react";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Renglón de un aporte en la liquidación que se le puede quitar al socio
 * cuando no tiene derecho a él. Quitado, sale tachado y queda para el contador.
 */
export function RenglonRubro({
  etiqueta,
  valor,
  quitado,
  onCambiar,
  ocupado,
}: {
  etiqueta: string;
  valor: number;
  quitado: boolean;
  /** Si viene, aparece el botón para quitar o volver a poner el rubro. */
  onCambiar?: () => void;
  ocupado?: boolean;
}) {
  return (
    <div className="group flex items-center justify-between gap-2 py-1">
      <span className={quitado ? "text-[var(--color-muted)]" : ""}>
        <span className="mr-1 text-[var(--color-muted)]">{quitado ? " " : "+"}</span>
        <span className={quitado ? "line-through" : ""}>{etiqueta}</span>
        {quitado && <span className="ml-1 text-[11px]">· queda para el contador</span>}
      </span>
      <span className="flex items-center gap-1">
        <span className={`tabular-nums ${quitado ? "text-[var(--color-muted)] line-through" : ""}`}>{formatCOP(valor)}</span>
        {onCambiar && (
          <button
            type="button"
            data-print="hide"
            disabled={ocupado}
            onClick={onCambiar}
            title={quitado ? `Volver a sumar ${etiqueta.toLowerCase()}` : `Quitar ${etiqueta.toLowerCase()}: no tiene derecho`}
            aria-label={quitado ? `Volver a poner ${etiqueta}` : `Quitar ${etiqueta}`}
            className={`rounded p-0.5 disabled:opacity-40 ${
              quitado
                ? "text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10"
                : "text-[var(--color-muted)] hover:bg-[var(--color-destructive)]/10 hover:text-[var(--color-destructive)]"
            }`}
          >
            {quitado ? <Plus className="size-3.5" /> : <X className="size-3.5" />}
          </button>
        )}
      </span>
    </div>
  );
}
