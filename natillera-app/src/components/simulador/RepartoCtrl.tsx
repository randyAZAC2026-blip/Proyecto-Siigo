import { Input } from "@/components/ui/input";
import type { ModoReparto, SimuladorParams } from "@/lib/dashboard/api";
import { RadioGroup } from "@/components/simulador/RadioGroup";

type Reparto = NonNullable<SimuladorParams["reparto"]>;

/** Base para repartir la utilidad, incluida la de lo que cada socio usa en préstamos. */
export function RepartoCtrl({ value, onChange }: { value: Reparto; onChange: (v: Reparto) => void }) {
  const peso = Math.round((value.peso_prestamo ?? 0.5) * 100);
  return (
    <div className="space-y-1.5">
      <RadioGroup<ModoReparto>
        label="Reparto de utilidad"
        value={value.modo}
        onChange={(modo) => onChange({ ...value, modo })}
        options={[
          { key: "proporcional_ahorro", label: "Por ahorro" },
          { key: "proporcional_intereses", label: "Por intereses pagados (préstamos)" },
          { key: "mixto", label: "Mixto ahorro + préstamos" },
          { key: "proporcional_aportes", label: "Por aportes totales" },
          { key: "igual", label: "Igual para todos" },
        ]}
      />
      {value.modo === "mixto" && (
        <div className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
          <Input
            type="number"
            min={0}
            max={100}
            step={5}
            value={peso}
            onChange={(e) =>
              onChange({ ...value, peso_prestamo: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 })
            }
            className="h-7 w-20"
          />
          <span>% por préstamos · {100 - peso}% por ahorro</span>
        </div>
      )}
    </div>
  );
}
