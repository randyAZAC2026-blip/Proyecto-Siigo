import type { Periodo } from "@/lib/dashboard/api";

const mesBonito = (m: string) => m.charAt(0) + m.slice(1).toLowerCase();

/**
 * Mes desde el que le tocan utilidades al socio (rifa polla, multas e
 * intereses): lo generado antes se reparte entre los demás.
 */
export function UtilidadesDesde({
  valor,
  periodos,
  ocupado,
  onCambiar,
}: {
  valor: number | null;
  periodos: Periodo[];
  ocupado?: boolean;
  onCambiar: (periodoId: number | null) => void;
}) {
  return (
    <label
      className="mb-1 flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]"
      title="Solo le toca su parte de la rifa polla, multas e intereses generados desde ese mes."
    >
      <span>Utilidades desde</span>
      <select
        aria-label="Utilidades desde"
        disabled={ocupado}
        value={valor ?? ""}
        onChange={(e) => onCambiar(e.target.value ? Number(e.target.value) : null)}
        className="h-7 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-1 text-xs text-[var(--color-text)]"
      >
        <option value="">El inicio</option>
        {periodos.map((p) => (
          <option key={p.id} value={p.id}>
            {mesBonito(p.nombre)}
          </option>
        ))}
      </select>
    </label>
  );
}
