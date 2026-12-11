import { formatCOP } from "@/lib/natillera/format";

export interface TarjetaUtilidad {
  titulo: string;
  valor: number;
  detalle?: string;
  /** Resaltada (p. ej. el total). */
  fuerte?: boolean;
}

/** Fila de tarjetas con las utilidades (intereses, actividades, rifa polla). */
export function TarjetasUtilidad({ items, titulo }: { items: TarjetaUtilidad[]; titulo?: string }) {
  return (
    <section data-utilidades>
      {titulo && <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">{titulo}</h3>}
      <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${items.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {items.map((it) => (
          <div
            key={it.titulo}
            className={`rounded-[10px] border px-3 py-2 ${
              it.fuerte ? "border-[var(--color-primary)]/30 bg-[#e3f1e7]" : "border-[var(--color-border)] bg-[var(--color-surface)]"
            }`}
          >
            <p className="text-[11px] text-[var(--color-muted)]">{it.titulo}</p>
            <p className={`text-lg font-semibold tabular-nums ${it.fuerte ? "text-[#2e5c44]" : ""}`}>{formatCOP(it.valor)}</p>
            {it.detalle && <p className="text-[10.5px] leading-snug text-[var(--color-muted)]">{it.detalle}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
