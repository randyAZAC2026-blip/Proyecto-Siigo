import type { LucideIcon } from "lucide-react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Encabezado de la ventana de un rubro: título, descripción, Actualizar y Volver. */
export function EncabezadoRubro({
  onVolver,
  titulo,
  subtitulo,
  Icon,
  onRecargar,
  cargando,
}: {
  onVolver: () => void;
  titulo: string;
  subtitulo?: string;
  Icon: LucideIcon;
  onRecargar?: () => void;
  cargando?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-[var(--color-text)]">
          <Icon className="size-6 text-[var(--color-primary)]" />
          {titulo}
        </h1>
        {subtitulo && (
          <p className="text-sm text-[var(--color-muted)] mt-1">{subtitulo}</p>
        )}
      </div>
      <div className="flex gap-2">
        {onRecargar && (
          <Button variant="outline" size="sm" onClick={onRecargar} disabled={cargando}>
            <RefreshCw className={`size-4 ${cargando ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onVolver}>
          ← Volver
        </Button>
      </div>
    </div>
  );
}
