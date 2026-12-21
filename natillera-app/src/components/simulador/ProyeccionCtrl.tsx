import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SimuladorParams } from "@/lib/dashboard/api";
import { RadioGroup } from "@/components/simulador/RadioGroup";

export const CIERRE_CICLO = "2027-11-30";

/**
 * Corte a una fecha o proyección al cierre del ciclo. En la proyección se
 * suman las cuotas que faltan (el mes M vence el día 5 del mes M+1), los
 * intereses que van a vencer y el % de lo atrasado que se espera recuperar.
 */
export function ProyeccionCtrl({
  params,
  hoy,
  onChange,
}: {
  params: SimuladorParams;
  hoy: string;
  onChange: (patch: Partial<SimuladorParams>) => void;
}) {
  const proy = params.proyeccion;
  const pct = Math.round((proy?.recuperacion ?? 1) * 100);
  return (
    <div className="space-y-2">
      <RadioGroup
        label="Fecha de corte"
        value={proy ? "proyeccion" : "fecha"}
        onChange={(v) =>
          onChange(
            v === "proyeccion"
              ? { proyeccion: { hasta: CIERRE_CICLO, recuperacion: proy?.recuperacion ?? 1 } }
              : { proyeccion: undefined, fecha_corte: params.fecha_corte ?? hoy },
          )
        }
        options={[
          { key: "fecha", label: "A una fecha" },
          { key: "proyeccion", label: "Proyección al cierre" },
        ]}
      />
      {proy ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-[var(--color-muted)]">Cierre</Label>
            <Input
              type="date"
              value={proy.hasta}
              onChange={(e) => e.target.value && onChange({ proyeccion: { ...proy, hasta: e.target.value } })}
              className="h-8 w-40"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-[var(--color-muted)]">Se recupera de lo atrasado</Label>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                min={0}
                max={100}
                step={5}
                value={pct}
                onChange={(e) =>
                  onChange({
                    proyeccion: { ...proy, recuperacion: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 },
                  })
                }
                className="h-8 w-20"
              />
              <span className="text-xs text-[var(--color-muted)]">%</span>
            </div>
          </div>
        </div>
      ) : (
        <Input
          type="date"
          value={params.fecha_corte ?? hoy}
          onChange={(e) => onChange({ fecha_corte: e.target.value })}
          className="h-8 w-40"
        />
      )}
    </div>
  );
}
