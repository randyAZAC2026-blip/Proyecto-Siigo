import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import type { Liquidacion } from "@/lib/dashboard/api";
import { BotonQuitarSocio } from "@/components/dashboard/RetiradosOcultos";

const moraDe = (f: Liquidacion) => (f.deducc_mora_ahorro ?? 0) + (f.deducc_mora_intereses ?? 0);
const debe = (f: Liquidacion) => f.deducc_prestamo > 0 || f.deducc_multas > 0 || moraDe(f) > 0 || (f.deducc_rifas ?? 0) > 0;

export function LiquidacionCard({ filas, onQuitar }: { filas: Liquidacion[]; onQuitar?: (socioId: number) => void }) {
  const totales = filas.reduce(
    (acc, f) => ({
      ahorro: acc.ahorro + f.ahorro,
      actividades: acc.actividades + f.actividades,
      rifa: acc.rifa + f.rifa_chance,
      intereses: acc.intereses + f.intereses_pagados,
      aportes: acc.aportes + f.total_aportes,
      prestamos: acc.prestamos + f.deducc_prestamo,
      multas: acc.multas + f.deducc_multas,
      mora: acc.mora + moraDe(f),
      rifas: acc.rifas + (f.deducc_rifas ?? 0),
      neto: acc.neto + f.neto_a_recibir,
    }),
    { ahorro: 0, actividades: 0, rifa: 0, intereses: 0, aportes: 0, prestamos: 0, multas: 0, mora: 0, rifas: 0, neto: 0 },
  );

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader>
        <CardTitle className="text-base">Detalle por socio</CardTitle>
        <CardDescription>
          Aportes (+) menos deducciones (−). Neto en rojo: el socio queda debiendo a la natillera. Mora: $1.000 por día de atraso en ahorro o intereses. Rifas: boletas sin pagar. * El préstamo incluye lo que deben los referidos que el socio recomendó.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2}>Socio</TableHead>
              <TableHead className="text-center border-l" colSpan={4}>
                Aportes (+)
              </TableHead>
              <TableHead className="text-center border-l" colSpan={4}>
                Deducciones (−)
              </TableHead>
              <TableHead rowSpan={2} className="text-right border-l">
                Neto a recibir
              </TableHead>
            </TableRow>
            <TableRow>
              <TableHead className="text-right text-[10px] border-l">Ahorro</TableHead>
              <TableHead className="text-right text-[10px]">Activid.</TableHead>
              <TableHead className="text-right text-[10px]">Rifa</TableHead>
              <TableHead className="text-right text-[10px]">Int. pag.</TableHead>
              <TableHead className="text-right text-[10px] border-l">Préstamo</TableHead>
              <TableHead className="text-right text-[10px]">Multas</TableHead>
              <TableHead className="text-right text-[10px]">Mora</TableHead>
              <TableHead className="text-right text-[10px]">Rifas</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas
              .filter((f) => f.total_aportes > 0 || debe(f))
              .map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="font-medium text-xs">
                    <span className="flex items-center gap-1">
                      {f.nombre}
                      {onQuitar && <BotonQuitarSocio nombre={f.nombre} onClick={() => onQuitar(f.id)} />}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs border-l">
                    {formatCOP(f.ahorro)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(f.actividades)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(f.rifa_chance)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(f.intereses_pagados)}
                  </TableCell>
                  <TableCell
                    className="text-right tabular-nums text-xs border-l text-[var(--color-warning)]"
                    title={
                      (f.deducc_prestamo_referidos ?? 0) > 0
                        ? `Incluye ${formatCOP(f.deducc_prestamo_referidos ?? 0)} de préstamos de sus referidos`
                        : undefined
                    }
                  >
                    {f.deducc_prestamo > 0 ? "-" + formatCOP(f.deducc_prestamo) : "—"}
                    {(f.deducc_prestamo_referidos ?? 0) > 0 && <sup className="ml-0.5">*</sup>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                    {f.deducc_multas > 0 ? "-" + formatCOP(f.deducc_multas) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                    {moraDe(f) > 0 ? "-" + formatCOP(moraDe(f)) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                    {(f.deducc_rifas ?? 0) > 0 ? "-" + formatCOP(f.deducc_rifas ?? 0) : "—"}
                  </TableCell>
                  <TableCell
                    className={`text-right tabular-nums font-semibold border-l ${
                      f.neto_a_recibir < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"
                    }`}
                  >
                    {formatCOP(f.neto_a_recibir)}
                  </TableCell>
                </TableRow>
              ))}
            <TableRow data-total className="bg-[var(--color-background)] hover:bg-[var(--color-background)]">
              <TableCell className="font-semibold">Total</TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs border-l">
                {formatCOP(totales.ahorro)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs">
                {formatCOP(totales.actividades)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs">
                {formatCOP(totales.rifa)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs">
                {formatCOP(totales.intereses)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs border-l text-[var(--color-warning)]">
                -{formatCOP(totales.prestamos)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]">
                -{formatCOP(totales.multas)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]">
                -{formatCOP(totales.mora)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]">
                -{formatCOP(totales.rifas)}
              </TableCell>
              <TableCell
                className={`text-right tabular-nums font-semibold border-l ${
                  totales.neto < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"
                }`}
              >
                {formatCOP(totales.neto)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
