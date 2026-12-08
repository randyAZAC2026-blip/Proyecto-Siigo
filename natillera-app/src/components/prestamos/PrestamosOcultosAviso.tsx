import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SocioOculto {
  socio_id: number;
  socio: string;
  prestamos: number;
  saldo: number;
}

/**
 * Enlace discreto a los préstamos escondidos: cerrado no dice de quién son ni
 * cuánto deben. Abierto deja verlos en la tabla o volver a mostrarlos.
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
  const [abierto, setAbierto] = useState(false);
  if (socios.length === 0) return null;
  return (
    <div className="text-xs text-[var(--color-muted)]" data-print="hide">
      <button
        type="button"
        onClick={() => {
          if (abierto) onVer(false);
          setAbierto(!abierto);
        }}
        className="inline-flex items-center gap-1 hover:text-[var(--color-text)] hover:underline"
      >
        <EyeOff className="size-3.5" /> Préstamos escondidos
      </button>
      {abierto && (
        <div className="mt-2 space-y-1 rounded-md border border-[var(--color-border)] p-2">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={ver} onChange={(e) => onVer(e.target.checked)} />
            Verlos en la tabla (no suman en los totales)
          </label>
          <ul className="space-y-1">
            {socios.map((s) => (
              <li key={s.socio_id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--color-text)]">{s.socio}</span>
                <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={ocupado} onClick={() => onMostrar(s.socio_id)}>
                  <Eye className="size-3.5" /> Mostrar préstamos
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
