import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActividadResumen, Socio } from "@/lib/dashboard/api";
import { ActividadDeLinea, esConceptoConActividad } from "@/components/actividades/ActividadDeLinea";

export interface LineaPago {
  id: number;
  concepto: string;
  valor: string;
  /** Socio de esta línea; vacío = el socio principal (el que paga). */
  socioId?: string;
  /** Pago ya registrado sin banco que se une a este movimiento (no se crea otro). */
  transaccionId?: number;
}

/**
 * Una línea del desglose: concepto, de quién es (si el pago incluye a otros
 * socios), valor y, para rifa polla / actividades, a cuál corresponde.
 */
export function LineaDesgloseFila({
  linea,
  conceptos,
  usadosMismoSocio,
  repetida,
  descuenta,
  esEgreso,
  variosSocios,
  socios,
  nombrePrincipal,
  quitarDeshabilitado,
  actividad,
  onCambio,
  onQuitar,
}: {
  linea: LineaPago;
  conceptos: { key: string; label: string }[];
  /** Conceptos que este mismo socio ya tiene en otra línea. */
  usadosMismoSocio: ReadonlySet<string>;
  repetida: boolean;
  /** Concepto en sentido contrario al movimiento: resta del neto. */
  descuenta: boolean;
  esEgreso: boolean;
  variosSocios: boolean;
  socios: Socio[];
  nombrePrincipal: string;
  quitarDeshabilitado: boolean;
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
            <option key={c.key} value={c.key} disabled={c.key !== linea.concepto && usadosMismoSocio.has(c.key)}>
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
      {variosSocios && (
        <div className="ml-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
          <label htmlFor={`socio-${linea.id}`}>¿De quién?</label>
          <select
            id={`socio-${linea.id}`}
            aria-label="¿De quién?"
            className="h-7 min-w-[14rem] rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs text-[var(--color-text)]"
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
