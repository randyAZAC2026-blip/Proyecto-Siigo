import { Input } from "@/components/ui/input";
import { parseCOP } from "@/lib/natillera/format";
import type { ModoUtilidad } from "@/lib/dashboard/api";
import { RadioGroup } from "@/components/simulador/RadioGroup";

type ValorUtilidad = { modo: ModoUtilidad; reserva?: number; porcentaje?: number };

/** Cuánto de la utilidad se reparte: toda, con reserva, un % o nada. */
export function UtilidadCtrl({ value, onChange }: { value: ValorUtilidad; onChange: (v: ValorUtilidad) => void }) {
  return (
    <div className="space-y-1.5">
      <RadioGroup
        label="Utilidad"
        value={value.modo}
        onChange={(modo) => onChange({ ...value, modo })}
        options={[
          { key: "toda", label: "Repartir toda" },
          { key: "reserva", label: "Con reserva" },
          { key: "porcentaje", label: "Repartir %" },
          { key: "no_repartir", label: "No repartir" },
        ]}
      />
      {value.modo === "reserva" && (
        <Input
          inputMode="numeric"
          value={value.reserva ? String(value.reserva) : ""}
          onChange={(e) => onChange({ modo: "reserva", reserva: parseCOP(e.target.value) })}
          placeholder="Reserva $"
          className="h-7 w-32"
        />
      )}
      {value.modo === "porcentaje" && (
        <Input
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={value.porcentaje ?? 0.5}
          onChange={(e) => onChange({ modo: "porcentaje", porcentaje: Number(e.target.value) })}
          className="h-7 w-20"
        />
      )}
    </div>
  );
}
