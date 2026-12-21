import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ModoMora, ModoPrestamos, ModoRifas, SimuladorParams } from "@/lib/dashboard/api";
import { RadioGroup } from "@/components/simulador/RadioGroup";
import { UtilidadCtrl } from "@/components/simulador/UtilidadCtrl";
import { ProyeccionCtrl } from "@/components/simulador/ProyeccionCtrl";
import { RepartoCtrl } from "@/components/simulador/RepartoCtrl";

/** Panel con todos los parámetros del escenario a simular. */
export function ControlesSimulador({
  params,
  hoy,
  onChange,
}: {
  params: SimuladorParams;
  hoy: string;
  onChange: (p: SimuladorParams) => void;
}) {
  const upd = (patch: Partial<SimuladorParams>) => onChange({ ...params, ...patch });
  const moraModo = params.mora_ahorros?.modo === "condonar" ? "condonar" : "cobrar";

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]" data-print="hide">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Escenario</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-5 lg:grid-cols-2">
          <ProyeccionCtrl params={params} hoy={hoy} onChange={upd} />
          <RepartoCtrl
            value={params.reparto ?? { modo: "proporcional_ahorro" }}
            onChange={(reparto) => upd({ reparto })}
          />
          <RadioGroup<ModoMora>
            label="Mora ($1.000/día)"
            value={moraModo}
            onChange={(modo) => upd({ mora_ahorros: { modo }, mora_intereses: { modo } })}
            options={[
              { key: "cobrar", label: "Cobrar" },
              { key: "condonar", label: "Condonar" },
            ]}
          />
          <RadioGroup<ModoRifas>
            label="Boletas de rifa sin pagar"
            value={params.rifas?.modo ?? "descontar"}
            onChange={(modo) => upd({ rifas: { modo } })}
            options={[
              { key: "descontar", label: "Descontar" },
              { key: "no_descontar", label: "No descontar" },
            ]}
          />
          <RadioGroup<ModoPrestamos>
            label="Préstamos vigentes"
            value={params.prestamos?.modo}
            onChange={(modo) => upd({ prestamos: { modo } })}
            options={[
              { key: "total", label: "Descontar saldo total" },
              { key: "no_descontar", label: "No descontar" },
            ]}
          />
          <UtilidadCtrl value={params.utilidad ?? { modo: "toda" }} onChange={(utilidad) => upd({ utilidad })} />
        </div>
      </CardContent>
    </Card>
  );
}
