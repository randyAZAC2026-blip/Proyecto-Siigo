import { Card, CardContent } from "@/components/ui/card";
import { formatCOP } from "@/lib/natillera/format";
import type { ActividadResumen } from "@/lib/dashboard/api";

/** Totales de un rubro (rifa polla o actividades): solo suma las suyas. */
export function ResumenRubro({ actividades, nombre }: { actividades: ActividadResumen[]; nombre: string }) {
  const recaudado = actividades.reduce((t, a) => t + a.recaudado, 0);
  const premiosPagados = actividades.reduce((t, a) => t + (a.premios_pagados ?? 0), 0);
  const porPagar = actividades.reduce((t, a) => t + (a.premios_por_pagar ?? 0), 0);
  const tiles = [
    { label: nombre, valor: String(actividades.length), color: "var(--color-text)" },
    { label: "Recaudado", valor: formatCOP(recaudado), color: "var(--color-success)" },
    { label: "Premios pagados", valor: formatCOP(premiosPagados), color: "var(--color-primary)" },
    {
      label: "Premios por pagar",
      valor: String(porPagar),
      color: porPagar > 0 ? "var(--color-warning)" : "var(--color-muted)",
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map((t) => (
        <Card key={t.label} className="rounded-[var(--radius-card)] border-[var(--color-border)]">
          <CardContent className="py-3">
            <div className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">{t.label}</div>
            <div className="mt-1 text-base font-semibold tabular-nums" style={{ color: t.color }}>
              {t.valor}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
