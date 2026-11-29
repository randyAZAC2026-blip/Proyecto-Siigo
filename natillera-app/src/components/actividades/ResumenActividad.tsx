import { Card, CardContent } from "@/components/ui/card";
import { formatCOP } from "@/lib/natillera/format";
import type { ActividadResumen } from "@/lib/dashboard/api";

/** Totales de una actividad: recaudo, boletas, premios y lo pagado en premios. */
export function ResumenActividad({ actividad }: { actividad: ActividadResumen }) {
  const premios = actividad.premios as Record<string, number | string>;
  return (
    <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
      <MiniTile label="Recaudado" valor={formatCOP(actividad.recaudado)} color="var(--color-success)" />
      <MiniTile label="Por cobrar" valor={formatCOP(actividad.por_cobrar)} color="var(--color-warning)" />
      <MiniTile
        label="Boletas"
        valor={`${actividad.boletas_pagadas} / ${actividad.boletas_asignadas}`}
        color="var(--color-primary)"
      />
      <MiniTile label="Boleta" valor={formatCOP(actividad.valor_boleta)} color="var(--color-muted)" />
      {typeof premios.mayor === "number" && (
        <MiniTile label="Premio mayor" valor={formatCOP(Number(premios.mayor))} color="var(--color-primary)" />
      )}
      {typeof premios.segundo === "number" && (
        <MiniTile label="Segundo premio" valor={formatCOP(Number(premios.segundo))} color="var(--color-primary)" />
      )}
      {(actividad.ganadoras ?? 0) > 0 && (
        <MiniTile
          label="Premios pagados"
          valor={`${formatCOP(actividad.premios_pagados ?? 0)}${(actividad.premios_por_pagar ?? 0) > 0 ? ` · ${actividad.premios_por_pagar} por pagar` : ""}`}
          color={(actividad.premios_por_pagar ?? 0) > 0 ? "var(--color-warning)" : "var(--color-success)"}
        />
      )}
    </div>
  );
}

function MiniTile({ label, valor, color }: { label: string; valor: string; color: string }) {
  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
      <CardContent className="py-3">
        <div className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">{label}</div>
        <div className="text-base font-semibold tabular-nums mt-1" style={{ color }}>
          {valor}
        </div>
      </CardContent>
    </Card>
  );
}
