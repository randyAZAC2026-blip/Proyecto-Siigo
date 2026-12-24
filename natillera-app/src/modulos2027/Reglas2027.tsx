import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type { Ciclo2027, Mes2027, Reglas2027 } from "@/modulos2027/api2027";

const pct = (v: number) =>
  `${(v * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })}%`;

/** Reglas del ciclo 2027 tal como quedaron en la base (solo lectura). */
export function Reglas2027({
  ciclo,
  reglas,
  meses,
}: {
  ciclo: Ciclo2027;
  reglas: Reglas2027;
  meses: Mes2027[];
}) {
  const filas: [string, string][] = [
    [
      "Ciclo",
      `${formatFechaCorta(ciclo.fecha_inicio)} a ${formatFechaCorta(ciclo.fecha_cierre)} · ${ciclo.estado}`,
    ],
    [
      "Ahorro fijo",
      `Mínimo ${formatCOP(reglas.cuota_ahorro_minima)}, en múltiplos de ${formatCOP(reglas.cuota_ahorro_multiplo)}`,
    ],
    ["Rifa polla", `${formatCOP(reglas.rifa_mensual)} al mes`],
    ["Vencimiento", `Día ${reglas.dia_vencimiento} de cada mes`],
    [
      "Multa por atraso",
      `${formatCOP(reglas.multa_por_dia)} por día, sobre ahorro e intereses (la rifa no)`,
    ],
    [
      "Retiro",
      `${reglas.cuotas_vencidas_retiro} cuotas de ahorro vencidas seguidas`,
    ],
    [
      "Préstamos",
      `${pct(reglas.tasa_prestamo_socios)} socios · ${pct(reglas.tasa_prestamo_referidos)} referidos · tope ${reglas.tope_prestamo_veces_ahorro}× el ahorro`,
    ],
    [
      "Intereses",
      "Para el socio (o socios) que prestan, según lo que puso cada uno",
    ],
    ["Multas", "Utilidad de los socios, según su ahorro"],
    ["Administración", formatCOP(reglas.cuota_administracion)],
    [
      "Dinero",
      reglas.solo_banco
        ? "Todo por la cuenta bancaria, nada en efectivo"
        : "Banco y efectivo",
    ],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
        <h2 className="mb-3 text-sm font-semibold">Reglas del ciclo</h2>
        <dl className="divide-y divide-[var(--color-border)]">
          {filas.map(([k, v]) => (
            <div
              key={k}
              className="grid gap-1 py-2 text-sm sm:grid-cols-[160px_1fr]"
            >
              <dt className="text-[var(--color-muted)]">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-[var(--color-muted)]">
          Las reglas se cambian por SQL en natillera2027.reglas_ciclo, así
          quedan iguales para todos.
        </p>
      </section>
      <section className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]">
        <h2 className="mb-3 text-sm font-semibold">Meses del ciclo</h2>
        <ul className="space-y-1 text-sm">
          {meses.map((m) => (
            <li key={m.id} className="flex justify-between">
              <span>{m.nombre}</span>
              <span className="tabular-nums text-[var(--color-muted)]">
                vence {formatFechaCorta(m.vence)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
