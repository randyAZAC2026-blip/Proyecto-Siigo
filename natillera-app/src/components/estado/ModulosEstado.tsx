export type ModuloEstado = "movimientos" | "prestamos" | "validacion";

export interface OpcionModulo {
  id: ModuloEstado;
  titulo: string;
  /** Texto corto al lado del título (p. ej. "2 activos"). */
  detalle?: string;
}

/** Barra de módulos del estado de cuenta: un botón por sección, uno activo a la vez. */
export function ModulosEstado({
  opciones,
  actual,
  onChange,
}: {
  opciones: OpcionModulo[];
  actual: ModuloEstado;
  onChange: (m: ModuloEstado) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Módulos del estado de cuenta"
      className="flex flex-wrap gap-1 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1"
      data-print="hide"
    >
      {opciones.map((o) => {
        const activo = o.id === actual;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={activo}
            onClick={() => onChange(o.id)}
            className={`flex-1 rounded-[var(--radius)] px-3 py-2 text-sm font-medium transition-colors sm:flex-none ${
              activo
                ? "bg-[var(--color-primary)] text-white"
                : "text-[var(--color-muted)] hover:bg-[var(--color-background)] hover:text-[var(--color-text)]"
            }`}
          >
            {o.titulo}
            {o.detalle && (
              <span className={`ml-1.5 text-xs font-normal ${activo ? "text-white/80" : ""}`}>{o.detalle}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
