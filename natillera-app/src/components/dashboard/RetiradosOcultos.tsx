import { UserMinus } from "lucide-react";
import { formatCOP } from "@/lib/natillera/format";

/** Botón pequeño al lado del nombre para quitar (borrar o retirar) a un socio. */
export function BotonQuitarSocio({ nombre, onClick }: { nombre: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-print="hide"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`Quitar a ${nombre}`}
      aria-label={`Quitar a ${nombre}`}
      className="shrink-0 rounded p-0.5 text-[var(--color-muted)]/60 hover:bg-[var(--color-destructive)]/10 hover:text-[var(--color-destructive)]"
    >
      <UserMinus className="size-3" />
    </button>
  );
}

/**
 * Casilla "Ver retirados (N)" y, si están ocultos, cuánta plata hay en ellos
 * para que no se pierda de vista (lo que deben y lo que se les devuelve).
 */
export function RetiradosOcultos({
  n,
  ver,
  onCambio,
  porCobrar = 0,
  porDevolver = 0,
}: {
  n: number;
  ver: boolean;
  onCambio: (ver: boolean) => void;
  /** Lo que los retirados ocultos aún deben (préstamos). */
  porCobrar?: number;
  /** Lo que se les debe devolver a los retirados ocultos. */
  porDevolver?: number;
}) {
  if (n === 0) return null;
  const plata = [
    porCobrar > 0 && `deben ${formatCOP(porCobrar)} en préstamos`,
    porDevolver > 0 && `se les debe devolver ${formatCOP(porDevolver)}`,
  ].filter(Boolean);
  return (
    <div
      data-print="hide"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-xs text-[var(--color-muted)]"
    >
      <label className="flex items-center gap-1.5 font-medium text-[var(--color-text)]">
        <input type="checkbox" checked={ver} onChange={(e) => onCambio(e.target.checked)} />
        Ver retirados ({n})
      </label>
      {!ver && (
        <span>
          Ocultos y fuera de los totales.
          {plata.length > 0 && (
            <span className="text-[var(--color-warning)]"> Ojo: {plata.join(" y ")}.</span>
          )}
        </span>
      )}
    </div>
  );
}
