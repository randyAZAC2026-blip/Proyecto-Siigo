import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActividadResumen, Periodo, PrestamoActivo, Socio } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { ActividadDeLinea, esConceptoConActividad } from "@/components/actividades/ActividadDeLinea";

export interface LineaPago {
  id: number;
  concepto: string;
  valor: string;
  /** Socio de esta línea; vacío = el socio principal (el que paga). */
  socioId?: string;
  /** Mes (periodo) de esta línea; vacío = el periodo general del pago. */
  periodoId?: string;
  /** Pago ya registrado sin banco que se une a este movimiento (no se crea otro). */
  transaccionId?: number;
  /** Abono o intereses: préstamo elegido; vacío = automático (el más antiguo con saldo). */
  prestamoId?: string;
}

/**
 * Una línea del desglose: concepto, valor, de qué mes es (puede pagar en
 * octubre el ahorro de agosto), de quién es (si el pago incluye a otros
 * socios) y, para rifa polla / actividades, a cuál corresponde.
 */
export function LineaDesgloseFila({
  linea,
  conceptos,
  repetida,
  descuenta,
  esEgreso,
  variosSocios,
  socios,
  nombrePrincipal,
  periodos,
  periodoGeneral,
  mesLinea,
  quitarDeshabilitado,
  prestamos,
  actividad,
  onCambio,
  onQuitar,
}: {
  linea: LineaPago;
  conceptos: { key: string; label: string }[];
  repetida: boolean;
  /** Concepto en sentido contrario al movimiento: resta del neto. */
  descuenta: boolean;
  esEgreso: boolean;
  variosSocios: boolean;
  socios: Socio[];
  nombrePrincipal: string;
  periodos: Periodo[];
  /** Nombre del periodo general del pago (el que toma la línea por defecto). */
  periodoGeneral: string | null;
  /** Id del mes en que queda la línea (el suyo, el de su actividad o el general). */
  mesLinea: string;
  quitarDeshabilitado: boolean;
  /** Préstamos activos del socio cuando tiene varios (abono o intereses). */
  prestamos?: PrestamoActivo[];
  actividad?: { opciones: ActividadResumen[]; valor: string; mes?: string; onCambio: (id: string) => void };
  onCambio: (patch: Partial<LineaPago>) => void;
  onQuitar: () => void;
}) {
  const fija = linea.transaccionId != null;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <select
          aria-label="Concepto"
          className={`min-w-0 flex-1 rounded-md border bg-[var(--color-surface)] px-2 py-1.5 text-sm ${
            !linea.concepto || repetida ? "border-[var(--color-warning)]" : "border-[var(--color-border)]"
          }`}
          value={linea.concepto}
          disabled={fija}
          onChange={(e) => onCambio({ concepto: e.target.value })}
        >
          <option value="">— Elige el concepto —</option>
          {conceptos.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
        {descuenta && (
          <span
            className="shrink-0 rounded-full bg-[var(--color-warning)]/15 px-2 py-0.5 text-[10px] font-medium text-[#8a5d00]"
            title={esEgreso ? "Se le descontó al socio: resta de lo que salió" : "Sale de la natillera: resta de lo que entró"}
          >
            − descuenta
          </span>
        )}
        <Input
          inputMode="numeric"
          aria-label="Valor"
          value={linea.valor}
          readOnly={fija}
          onChange={(e) => onCambio({ valor: e.target.value })}
          placeholder="Valor"
          className="w-32 tabular-nums"
        />
        {fija && (
          <span className="shrink-0 rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--color-primary)]">
            ya registrado
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Quitar línea"
          onClick={onQuitar}
          disabled={quitarDeshabilitado}
          className="h-8 w-8 p-0 text-[var(--color-destructive)]"
        >
          <X className="size-4" />
        </Button>
      </div>
      {(linea.concepto || variosSocios) && (
        <div className="ml-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-muted)]">
          {linea.concepto && (
            <span className="flex items-center gap-2">
              <label htmlFor={`mes-${linea.id}`}>Mes</label>
              <select
                id={`mes-${linea.id}`}
                aria-label="Mes"
                title="¿De qué mes es este valor? (puede pagar hoy lo de meses atrás)"
                className={`h-7 rounded-md border bg-[var(--color-surface)] px-2 text-xs text-[var(--color-text)] ${
                  linea.periodoId ? "border-[var(--color-primary)]/60" : "border-[var(--color-border)]"
                }`}
                value={mesLinea}
                disabled={fija}
                onChange={(e) => onCambio({ periodoId: e.target.value })}
              >
                {!mesLinea && <option value="">{periodoGeneral ?? "— Sin periodo —"}</option>}
                {periodos.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </span>
          )}
          {variosSocios && (
            <span className="flex items-center gap-2">
              <label htmlFor={`socio-${linea.id}`}>¿De quién?</label>
              <select
                id={`socio-${linea.id}`}
                aria-label="¿De quién?"
                className="h-7 min-w-[11rem] rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs text-[var(--color-text)]"
                value={linea.socioId ?? ""}
                disabled={fija}
                onChange={(e) => onCambio({ socioId: e.target.value })}
              >
                <option value="">{nombrePrincipal} (paga)</option>
                {socios.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </span>
          )}
        </div>
      )}
      {prestamos && (
        <div className="ml-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
          <label htmlFor={`prestamo-${linea.id}`}>¿A qué préstamo?</label>
          <select
            id={`prestamo-${linea.id}`}
            aria-label="¿A qué préstamo?"
            className={`h-7 min-w-[14rem] rounded-md border bg-[var(--color-surface)] px-2 text-xs text-[var(--color-text)] ${
              linea.prestamoId ? "border-[var(--color-primary)]/60" : "border-[var(--color-border)]"
            }`}
            value={linea.prestamoId ?? ""}
            onChange={(e) => onCambio({ prestamoId: e.target.value })}
          >
            <option value="">Automático (el más antiguo primero)</option>
            {prestamos.map((p) => (
              <option key={p.id} value={String(p.id)}>
                #{p.id} · {p.fecha_desembolso ? formatFechaCorta(p.fecha_desembolso) : "sin fecha"} · {formatCOP(p.monto)} · saldo{" "}
                {formatCOP(p.saldo)}
              </option>
            ))}
          </select>
        </div>
      )}
      {actividad && esConceptoConActividad(linea.concepto) && (
        <ActividadDeLinea
          idSelector={`act-${linea.id}`}
          concepto={linea.concepto}
          opciones={actividad.opciones}
          valor={actividad.valor}
          mes={actividad.mes}
          onCambio={actividad.onCambio}
        />
      )}
    </div>
  );
}
