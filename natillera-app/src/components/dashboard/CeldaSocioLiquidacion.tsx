import { Banknote, CheckCircle2, ReceiptText } from "lucide-react";
import { TableCell } from "@/components/ui/table";
import { BotonQuitarSocio } from "@/components/dashboard/RetiradosOcultos";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { CELDA_FIJA } from "@/components/ui/celdaFija";
import type { Liquidacion, RubroLiquidacion } from "@/lib/dashboard/api";

const NOMBRE_RUBRO: Record<RubroLiquidacion, string> = {
  rifa: "utilidad rifa",
  multas: "utilidad multas",
  actividades: "actividades",
  intereses: "intereses pagados",
};

function BotonMarca({
  activo,
  onClick,
  titulo,
  etiqueta,
  azul,
  children,
}: {
  activo: boolean;
  /** Azul para "pagada"; verde para "aceptó". */
  azul?: boolean;
  onClick: () => void;
  titulo: string;
  etiqueta: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-print="hide"
      onClick={onClick}
      title={titulo}
      aria-label={etiqueta}
      aria-pressed={activo}
      className={`shrink-0 rounded p-0.5 pointer-coarse:grid pointer-coarse:size-10 pointer-coarse:place-items-center ${
        activo
          ? `${azul ? "text-[#2a5d8f]" : "text-[var(--color-success)]"} hover:bg-white/50`
          : azul
            ? "text-[var(--color-muted)]/50 hover:bg-[#2a5d8f]/15 hover:text-[#2a5d8f]"
            : "text-[var(--color-muted)]/50 hover:bg-[var(--color-success)]/15 hover:text-[var(--color-success)]"
      }`}
    >
      {children}
    </button>
  );
}

/** Nombre del socio en la liquidación con sus marcas (aceptó, pagado), recibo y quitar. */
export function CeldaSocioLiquidacion({
  f,
  aceptada,
  pagada,
  onAceptada,
  onPagada,
  onRecibo,
  onQuitar,
}: {
  f: Liquidacion;
  aceptada?: string;
  pagada: boolean;
  onAceptada?: (socioId: number, aceptada: boolean) => void;
  onPagada?: (socioId: number, pagada: boolean) => void;
  onRecibo?: (socioId: number) => void;
  onQuitar?: (socioId: number) => void;
}) {
  return (
    <TableCell
      className={`${CELDA_FIJA} font-medium text-xs ${pagada ? "bg-[#dde9f6] text-[#2a5d8f]" : aceptada ? "bg-[#e3f1e7] text-[#2e5c44]" : ""}`}
    >
      <span className="flex flex-wrap items-center gap-1">
        {onAceptada && (
          <BotonMarca
            activo={!!aceptada}
            onClick={() => onAceptada(f.id, !aceptada)}
            titulo={
              aceptada
                ? `Quitar la marca: ${f.nombre} no ha aceptado`
                : `Marcar que ${f.nombre} aceptó su liquidación`
            }
            etiqueta={
              aceptada
                ? `Quitar aceptada a ${f.nombre}`
                : `Marcar aceptada a ${f.nombre}`
            }
          >
            <CheckCircle2 className="size-3.5" />
          </BotonMarca>
        )}
        {onPagada && f.neto_a_recibir > 0 && (
          <BotonMarca
            activo={pagada}
            azul
            onClick={() => onPagada(f.id, !pagada)}
            titulo={
              pagada
                ? `Quitar la marca: a ${f.nombre} no se le ha pagado`
                : `Marcar que a ${f.nombre} ya se le pagó la liquidación`
            }
            etiqueta={
              pagada
                ? `Quitar pagada a ${f.nombre}`
                : `Marcar pagada a ${f.nombre}`
            }
          >
            <Banknote className="size-3.5" />
          </BotonMarca>
        )}
        {onRecibo ? (
          <button
            type="button"
            onClick={() => onRecibo(f.id)}
            title={`Recibo de liquidación de ${f.nombre}`}
            className="inline-flex items-center gap-1 text-left hover:text-[var(--color-primary)] hover:underline"
          >
            <ReceiptText className="size-3 shrink-0 text-[var(--color-muted)]" />
            {f.nombre}
          </button>
        ) : (
          f.nombre
        )}
        {onQuitar && (
          <BotonQuitarSocio nombre={f.nombre} onClick={() => onQuitar(f.id)} />
        )}
      </span>
      {pagada && (
        <span className="block text-[10px] font-semibold text-[#2a5d8f]">
          Liquidación pagada · {formatCOP(f.neto_a_recibir)}
        </span>
      )}
      {aceptada && !pagada && (
        <span className="block text-[10px] font-normal text-[#2e5c44]">
          Aceptó su liquidación · {formatFechaCorta(aceptada)}
        </span>
      )}
      {(f.para_la_casa ?? 0) > 0 && (
        <span
          className="block text-[10px] text-[var(--color-muted)]"
          title={`No le cuentan: ${(f.liquida_sin ?? []).map((r) => NOMBRE_RUBRO[r]).join(", ")}`}
        >
          Deja {formatCOP(f.para_la_casa ?? 0)} para el contador
        </span>
      )}
    </TableCell>
  );
}
