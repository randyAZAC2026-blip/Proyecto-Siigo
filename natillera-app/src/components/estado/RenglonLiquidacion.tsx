import { formatCOP } from "@/lib/natillera/format";

/** Renglón del resumen de liquidación del recibo (aportes, deducciones, totales). */
export function Renglon({ etiqueta, valor, signo, fuerte }: { etiqueta: string; valor: number; signo?: "+" | "−"; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1 ${fuerte ? "border-t border-[var(--color-text)] pt-2 font-bold" : ""}`}>
      <span>
        {signo && <span className="mr-1 text-[var(--color-muted)]">{signo}</span>}
        {etiqueta}
      </span>
      <span className="tabular-nums">{formatCOP(valor)}</span>
    </div>
  );
}
