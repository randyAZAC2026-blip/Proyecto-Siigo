import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCOP } from "@/lib/natillera/format";

export interface SocioOculto {
  socio_id: number;
  socio: string;
  prestamos: number;
  saldo: number;
}

/**
 * Aviso de los socios con préstamos escondidos mientras se actualizan: no se
 * ven ni se cuentan en Préstamos, Control de pagos, Estado de cuenta ni
 * Liquidación. Desde aquí se pueden ver y volver a mostrar.
 */
export function PrestamosOcultosAviso({
  socios,
  ver,
  onVer,
  onMostrar,
  ocupado,
}: {
  socios: SocioOculto[];
  ver: boolean;
  onVer: (v: boolean) => void;
  onMostrar: (socioId: number) => void;
  ocupado?: boolean;
}) {
  if (socios.length === 0) return null;
  return (
    <div className="space-y-2 rounded-md border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/5 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <EyeOff className="size-4 shrink-0 text-[var(--color-warning)]" />
          Préstamos escondidos de <strong>{socios.map((s) => s.socio).join(", ")}</strong>: no se cuentan en ninguna parte.
        </span>
        <Button variant="outline" size="sm" onClick={() => onVer(!ver)}>
          {ver ? "Ya no ver" : "Ver escondidos"}
        </Button>
      </div>
      {ver && (
        <ul className="space-y-1">
          {socios.map((s) => (
            <li key={s.socio_id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1">
              <span>
                {s.socio} · {s.prestamos} {s.prestamos === 1 ? "préstamo" : "préstamos"} · debe{" "}
                <span className="tabular-nums">{formatCOP(s.saldo)}</span>
              </span>
              <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => onMostrar(s.socio_id)}>
                <Eye className="size-4" /> Mostrar préstamos
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
