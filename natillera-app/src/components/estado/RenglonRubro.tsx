import { useState } from "react";
import { Check, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatCOP, parseCOP } from "@/lib/natillera/format";

const btn = "rounded p-0.5 disabled:opacity-40";

/**
 * Renglón de una utilidad en la liquidación. Se le puede quitar al socio
 * cuando no tiene derecho (sale tachado y queda para el contador) o ajustar
 * a mano con el lápiz (la diferencia con lo calculado va al contador).
 */
export function RenglonRubro({
  etiqueta,
  valor,
  quitado,
  onCambiar,
  ocupado,
  ajuste,
  calculado,
  onAjustar,
}: {
  etiqueta: string;
  valor: number;
  quitado: boolean;
  /** Si viene, aparece el botón para quitar o volver a poner el rubro. */
  onCambiar?: () => void;
  ocupado?: boolean;
  /** Ajuste guardado (valor y motivo), si lo tiene. */
  ajuste?: { valor: number; motivo?: string } | null;
  /** Lo calculado, para mostrarlo cuando está ajustado. */
  calculado?: number;
  /** Si viene, aparece el lápiz para ajustar (null = volver a lo calculado). */
  onAjustar?: (valor: number | null, motivo?: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");

  function abrir() {
    setTexto(formatCOP(valor));
    setMotivo(ajuste?.motivo ?? "");
    setEditando(true);
  }
  function guardar() {
    if (!texto.trim() || !onAjustar) return;
    onAjustar(parseCOP(texto), motivo);
    setEditando(false);
  }

  if (editando) {
    return (
      <div className="space-y-1 rounded-md bg-[var(--color-background)] p-2" data-print="hide">
        <p className="text-xs font-medium">{etiqueta}</p>
        <div className="flex items-center gap-1">
          <Input
            autoFocus
            inputMode="numeric"
            aria-label={`Nuevo valor de ${etiqueta}`}
            className="h-8 tabular-nums"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && guardar()}
          />
          <button type="button" onClick={guardar} disabled={ocupado} aria-label="Guardar ajuste" className={`${btn} text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10`}>
            <Check className="size-4" />
          </button>
          <button type="button" onClick={() => setEditando(false)} aria-label="Cancelar" className={`${btn} text-[var(--color-muted)] hover:bg-[var(--color-muted)]/10`}>
            <X className="size-4" />
          </button>
        </div>
        <Input
          aria-label="Motivo del ajuste"
          className="h-7 text-xs"
          placeholder="Motivo (opcional)"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && guardar()}
        />
        {calculado != null && <p className="text-[11px] text-[var(--color-muted)]">Calculado: {formatCOP(calculado)}</p>}
      </div>
    );
  }

  return (
    <div className="group py-1">
      <div className="flex items-center justify-between gap-2">
        <span className={quitado ? "text-[var(--color-muted)]" : ""}>
          <span className="mr-1 text-[var(--color-muted)]">{quitado ? " " : "+"}</span>
          <span className={quitado ? "line-through" : ""}>{etiqueta}</span>
          {quitado && <span className="ml-1 text-[11px]">· queda para el contador</span>}
        </span>
        <span className="flex items-center gap-1">
          <span className={`tabular-nums ${quitado ? "text-[var(--color-muted)] line-through" : ""}`}>{formatCOP(valor)}</span>
          {onAjustar && !quitado && (
            <button
              type="button"
              data-print="hide"
              disabled={ocupado}
              onClick={abrir}
              title={`Ajustar ${etiqueta.toLowerCase()}`}
              aria-label={`Ajustar ${etiqueta}`}
              className={`${btn} text-[var(--color-muted)] hover:bg-[var(--color-primary)]/10 hover:text-[var(--color-primary)]`}
            >
              <Pencil className="size-3.5" />
            </button>
          )}
          {onCambiar && (
            <button
              type="button"
              data-print="hide"
              disabled={ocupado}
              onClick={onCambiar}
              title={quitado ? `Volver a sumar ${etiqueta.toLowerCase()}` : `Quitar ${etiqueta.toLowerCase()}: no tiene derecho`}
              aria-label={quitado ? `Volver a poner ${etiqueta}` : `Quitar ${etiqueta}`}
              className={`${btn} ${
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
      {ajuste && !quitado && (
        <div className="flex items-center justify-end gap-1 text-[11px] text-[var(--color-muted)]">
          <span>
            Ajustado{calculado != null ? ` (calculado ${formatCOP(calculado)})` : ""}
            {ajuste.motivo ? ` · ${ajuste.motivo}` : ""}
          </span>
          {onAjustar && (
            <button
              type="button"
              data-print="hide"
              disabled={ocupado}
              onClick={() => onAjustar(null)}
              title="Volver a lo calculado"
              aria-label={`Quitar ajuste de ${etiqueta}`}
              className={`${btn} hover:bg-[var(--color-primary)]/10 hover:text-[var(--color-primary)]`}
            >
              <RotateCcw className="size-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
