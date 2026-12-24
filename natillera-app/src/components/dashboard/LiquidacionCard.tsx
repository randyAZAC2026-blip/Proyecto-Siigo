import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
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
import type { SimulacionSocio } from "@/lib/natillera/simulacionPagoDeudas";
import { CeldaSocioLiquidacion } from "@/components/dashboard/CeldaSocioLiquidacion";
import {
  actividadesEnLiquidacion,
  interesesEnLiquidacion,
  multasEnLiquidacion,
  rifaEnLiquidacion,
  resumenUtilidad,
} from "@/lib/natillera/rifaPolla";
import { CELDA_FIJA } from "@/components/ui/celdaFija";
import {
  deduccionesExtra,
  resumenGastos,
} from "@/lib/natillera/deduccionesLiquidacion";

/** Socio que ya aceptó su liquidación: fila verde. */
const ACEPTADA_FILA = "bg-[#e3f1e7] hover:bg-[#d6ebdc]";
/** Liquidación ya pagada: fila azul (distinta de "aceptó") y neto en cero. */
const PAGADA_FILA = "bg-[#dde9f6] hover:bg-[#d0e1f2]";

export function LiquidacionCard({
  filas,
  onQuitar,
  onRecibo,
  aceptadas,
  onAceptada,
  simulacion,
  pagadas,
  onPagada,
}: {
  filas: Liquidacion[];
  onQuitar?: (socioId: number) => void;
  /** Abre el recibo personal de liquidación del socio. */
  onRecibo?: (socioId: number) => void;
  /** Socios que ya aceptaron su liquidación para pago (id → fecha). */
  aceptadas?: Map<number, string> | null;
  /** Botón ✓ al lado del nombre para marcar o desmarcar la aceptación. */
  onAceptada?: (socioId: number, aceptada: boolean) => void;
  /** Columna "Si los que deben pagan" (ver simularPagoDeudas). */
  simulacion?: Map<number, SimulacionSocio> | null;
  /** Socios a los que ya se les pagó la liquidación: su neto queda en cero. */
  pagadas?: Set<number> | null;
  /** Botón 💵 al lado del nombre para marcar o desmarcar el pago. */
  onPagada?: (socioId: number, pagada: boolean) => void;
}) {
  const totales = filas.reduce(
    (acc, f) => ({
      ahorro: acc.ahorro + f.ahorro,
      actividades: acc.actividades + f.actividades,
      rifa: acc.rifa + rifaEnLiquidacion(f).valor,
      utilMultas: acc.utilMultas + (multasEnLiquidacion(f)?.valor ?? 0),
      intereses: acc.intereses + f.intereses_pagados,
      aportes: acc.aportes + f.total_aportes,
      prestamos: acc.prestamos + f.deducc_prestamo,
      multas: acc.multas + f.deducc_multas,
      neto: acc.neto + (pagadas?.has(f.id) ? 0 : f.neto_a_recibir),
    }),
    {
      ahorro: 0,
      actividades: 0,
      rifa: 0,
      utilMultas: 0,
      intereses: 0,
      aportes: 0,
      prestamos: 0,
      multas: 0,
      neto: 0,
    },
  );
  // Utilidad de multas pagadas: columna propia cuando ya existe en la base.
  const conMultas = filas.some((f) => f.utilidad_multas != null);
  // Intereses que debe, administración y gastos bancarios: columnas cuando ya existen en la base.
  const extras = deduccionesExtra(filas);
  const totalExtra = (i: number) =>
    filas.reduce((t, f) => t + extras[i].valor(f), 0);

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader>
        <CardTitle className="text-base">Detalle por socio</CardTitle>
        <CardDescription>
          Aportes (+) menos deducciones (−). Neto en rojo: el socio queda
          debiendo a la natillera.
          {onAceptada &&
            " Con el ✓ al lado del nombre marcas al socio que ya aceptó su liquidación (fila en verde)."}
          {onPagada &&
            " Con el 💵 marcas a quien ya se le pagó: su neto queda en cero y sale de los totales pendientes."}{" "}
          * El préstamo incluye lo que deben los referidos que el socio
          recomendó.
          {resumenUtilidad(filas) && (
            <span className="mt-1 block">{resumenUtilidad(filas)}</span>
          )}
          {resumenGastos(filas) && (
            <span className="mt-1 block">{resumenGastos(filas)}</span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2} className={CELDA_FIJA}>
                Socio
              </TableHead>
              <TableHead
                className="text-center border-l"
                colSpan={conMultas ? 5 : 4}
              >
                Aportes (+)
              </TableHead>
              <TableHead
                className="text-center border-l"
                colSpan={2 + extras.length}
              >
                Deducciones (−)
              </TableHead>
              <TableHead rowSpan={2} className="text-right border-l">
                Neto a recibir
              </TableHead>
              {simulacion && (
                <TableHead
                  rowSpan={2}
                  className="text-right border-l bg-[#f3f8f4]"
                  title="Si los que quedan debiendo pagan el saldo de su neto a recibir: quedan en cero. A los demás no les cambia nada (los pendientes no se reparten por ahora)."
                >
                  Si los que deben pagan
                </TableHead>
              )}
            </TableRow>
            <TableRow>
              <TableHead className="text-right text-[10px] border-l">
                Ahorro
              </TableHead>
              <TableHead className="text-right text-[10px]">
                {filas[0]
                  ? actividadesEnLiquidacion(filas[0]).corto
                  : "Activid."}
              </TableHead>
              <TableHead className="text-right text-[10px]">
                {filas.some((f) => f.utilidad_rifa_polla != null)
                  ? "Util. rifa"
                  : "Rifa"}
              </TableHead>
              {conMultas && (
                <TableHead className="text-right text-[10px]">
                  Util. multas
                </TableHead>
              )}
              <TableHead className="text-right text-[10px]">
                {filas[0]
                  ? interesesEnLiquidacion(filas[0]).corto
                  : "Int. pag."}
              </TableHead>
              <TableHead className="text-right text-[10px] border-l">
                Préstamo
              </TableHead>
              <TableHead className="text-right text-[10px]">Multas</TableHead>
              {extras.map((d) => (
                <TableHead
                  key={d.clave}
                  className="text-right text-[10px]"
                  title={d.largo}
                >
                  {d.corto}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas
              .filter(
                (f) =>
                  f.total_aportes > 0 ||
                  f.deducc_prestamo > 0 ||
                  f.deducc_multas > 0 ||
                  extras.some((d) => d.valor(f) > 0),
              )
              .map((f) => {
                const aceptada = aceptadas?.get(f.id);
                const pagada = pagadas?.has(f.id) ?? false;
                const neto = pagada ? 0 : f.neto_a_recibir;
                return (
                  <TableRow
                    key={f.id}
                    data-aceptada={aceptada ? true : undefined}
                    data-pagada={pagada || undefined}
                    className={
                      pagada
                        ? PAGADA_FILA
                        : aceptada
                          ? ACEPTADA_FILA
                          : undefined
                    }
                  >
                    <CeldaSocioLiquidacion
                      f={f}
                      aceptada={aceptada}
                      pagada={pagada}
                      onAceptada={onAceptada}
                      onPagada={onPagada}
                      onRecibo={onRecibo}
                      onQuitar={onQuitar}
                    />
                    <TableCell className="text-right tabular-nums text-xs border-l">
                      {formatCOP(f.ahorro)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {formatCOP(f.actividades)}
                    </TableCell>
                    <TableCell
                      className="text-right tabular-nums text-xs"
                      title={rifaEnLiquidacion(f).detalle}
                    >
                      {formatCOP(rifaEnLiquidacion(f).valor)}
                    </TableCell>
                    {conMultas && (
                      <TableCell className="text-right tabular-nums text-xs">
                        {formatCOP(multasEnLiquidacion(f)?.valor ?? 0)}
                      </TableCell>
                    )}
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
                      {f.deducc_prestamo > 0
                        ? "-" + formatCOP(f.deducc_prestamo)
                        : "—"}
                      {(f.deducc_prestamo_referidos ?? 0) > 0 && (
                        <sup className="ml-0.5">*</sup>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                      {f.deducc_multas > 0
                        ? "-" + formatCOP(f.deducc_multas)
                        : "—"}
                    </TableCell>
                    {extras.map((d) => (
                      <TableCell
                        key={d.clave}
                        className="text-right tabular-nums text-xs text-[var(--color-warning)]"
                      >
                        {d.valor(f) > 0 ? "-" + formatCOP(d.valor(f)) : "—"}
                      </TableCell>
                    ))}
                    <TableCell
                      className={`text-right tabular-nums font-semibold border-l ${
                        neto < 0
                          ? "text-[var(--color-destructive)]"
                          : "text-[var(--color-success)]"
                      }`}
                      title={
                        pagada
                          ? `Ya se le pagó ${formatCOP(f.neto_a_recibir)}`
                          : undefined
                      }
                    >
                      {formatCOP(neto)}
                      {pagada && (
                        <span className="block text-[10px] font-normal text-[var(--color-muted)]">
                          pagado
                        </span>
                      )}
                    </TableCell>
                    {simulacion &&
                      (() => {
                        const sim = pagada
                          ? { neto: 0, paga: 0 }
                          : simulacion.get(f.id);
                        if (!sim)
                          return (
                            <TableCell className="border-l bg-[#f3f8f4]" />
                          );
                        return (
                          <TableCell
                            className="text-right tabular-nums border-l bg-[#f3f8f4]"
                            title={
                              sim.paga > 0
                                ? `Paga ${formatCOP(sim.paga)} y queda en cero.`
                                : undefined
                            }
                          >
                            <span
                              className={`font-semibold ${sim.neto < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"}`}
                            >
                              {formatCOP(sim.neto)}
                            </span>
                            {sim.paga > 0 && (
                              <span className="block text-[10px] text-[var(--color-muted)]">
                                paga {formatCOP(sim.paga)}
                              </span>
                            )}
                          </TableCell>
                        );
                      })()}
                  </TableRow>
                );
              })}
            <TableRow
              data-total
              className="bg-[var(--color-background)] hover:bg-[var(--color-background)]"
            >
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
              {conMultas && (
                <TableCell className="text-right tabular-nums font-semibold text-xs">
                  {formatCOP(totales.utilMultas)}
                </TableCell>
              )}
              <TableCell className="text-right tabular-nums font-semibold text-xs">
                {formatCOP(totales.intereses)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs border-l text-[var(--color-warning)]">
                -{formatCOP(totales.prestamos)}
              </TableCell>
              <TableCell className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]">
                -{formatCOP(totales.multas)}
              </TableCell>
              {extras.map((d, i) => (
                <TableCell
                  key={d.clave}
                  className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]"
                >
                  -{formatCOP(totalExtra(i))}
                </TableCell>
              ))}
              <TableCell
                className={`text-right tabular-nums font-semibold border-l ${
                  totales.neto < 0
                    ? "text-[var(--color-destructive)]"
                    : "text-[var(--color-success)]"
                }`}
              >
                {formatCOP(totales.neto)}
              </TableCell>
              {simulacion && (
                <TableCell className="text-right tabular-nums font-semibold border-l bg-[#e9f2eb] text-[var(--color-success)]">
                  {formatCOP(
                    filas.reduce(
                      (t, f) =>
                        t +
                        (pagadas?.has(f.id)
                          ? 0
                          : (simulacion.get(f.id)?.neto ?? 0)),
                      0,
                    ),
                  )}
                </TableCell>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
