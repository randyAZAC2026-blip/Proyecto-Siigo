import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type { EstadoSocio2027 } from "@/modulos2027/api2027";

/** Cómo va cada socio inscrito: compromiso, pagado, vencido, mora y alerta de retiro. */
export function EstadoSocios2027({ filas }: { filas: EstadoSocio2027[] }) {
  const t = (k: keyof EstadoSocio2027) =>
    filas.reduce((s, f) => s + Number(f[k]), 0);
  if (filas.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        Todavía no hay socios inscritos en 2027.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="sticky left-0 z-10 bg-[var(--color-surface)]">
              Socio
            </TableHead>
            <TableHead>Alerta</TableHead>
            <TableHead className="text-right">Cuota</TableHead>
            <TableHead>Desde</TableHead>
            <TableHead className="text-right">Compromiso del año</TableHead>
            <TableHead className="text-right">Ahorro pagado</TableHead>
            <TableHead className="text-right">Ahorro vencido</TableHead>
            <TableHead className="text-right">Rifa vencida</TableHead>
            <TableHead className="text-right">Mora</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.map((f) => (
            <TableRow
              key={f.inscripcion_id}
              className={
                f.alerta_retiro ? "bg-[var(--color-destructive)]/10" : undefined
              }
            >
              <TableCell
                className={`sticky left-0 z-10 max-w-[150px] whitespace-normal font-medium sm:max-w-none ${f.alerta_retiro ? "bg-[color-mix(in_srgb,var(--color-destructive)_10%,var(--color-surface))]" : "bg-[var(--color-surface)]"}`}
              >
                {f.nombre}
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs">
                {f.estado === "retirada"
                  ? "Retirado"
                  : f.alerta_retiro
                    ? `Riesgo de retiro: ${f.cuotas_vencidas_seguidas} vencidas seguidas`
                    : f.cuotas_vencidas_seguidas > 0
                      ? `${f.cuotas_vencidas_seguidas} vencida(s)`
                      : "Al día"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatCOP(f.cuota_fija)}
              </TableCell>
              <TableCell>{formatFechaCorta(f.mes_ingreso)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatCOP(f.ahorro_comprometido)}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {formatCOP(f.ahorro_pagado)}
              </TableCell>
              <TableCell
                className={`text-right tabular-nums ${f.ahorro_vencido > 0 ? "text-[var(--color-destructive)]" : ""}`}
              >
                {formatCOP(f.ahorro_vencido)}
              </TableCell>
              <TableCell
                className={`text-right tabular-nums ${f.rifa_vencida > 0 ? "text-[var(--color-destructive)]" : ""}`}
              >
                {formatCOP(f.rifa_vencida)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatCOP(f.mora_causada)}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
            <TableCell className="sticky left-0 z-10 bg-[var(--color-background)]">
              {filas.length} socios
            </TableCell>
            <TableCell />
            <TableCell />
            <TableCell />
            <TableCell className="text-right tabular-nums">
              {formatCOP(t("ahorro_comprometido"))}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCOP(t("ahorro_pagado"))}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCOP(t("ahorro_vencido"))}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCOP(t("rifa_vencida"))}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCOP(t("mora_causada"))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
