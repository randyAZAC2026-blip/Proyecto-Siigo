import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type { Liquidacion, RubroLiquidacion } from "@/lib/dashboard/api";
import type { SimulacionSocio } from "@/lib/natillera/simulacionPagoDeudas";

const NOMBRE_RUBRO: Record<RubroLiquidacion, string> = {
  rifa: "utilidad rifa",
  multas: "utilidad multas",
  actividades: "actividades",
  intereses: "intereses pagados",
};
import { CheckCircle2, ReceiptText } from "lucide-react";

/** Socio que ya aceptó su liquidación: fila verde. */
const ACEPTADA_FILA = "bg-[#e3f1e7] hover:bg-[#d6ebdc]";
import { BotonQuitarSocio } from "@/components/dashboard/RetiradosOcultos";
import { actividadesEnLiquidacion, interesesEnLiquidacion, multasEnLiquidacion, rifaEnLiquidacion, resumenUtilidad } from "@/lib/natillera/rifaPolla";
import { deduccionesExtra, resumenGastos } from "@/lib/natillera/deduccionesLiquidacion";

export function LiquidacionCard({
  filas,
  onQuitar,
  onRecibo,
  aceptadas,
  onAceptada,
  simulacion,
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
      neto: acc.neto + f.neto_a_recibir,
    }),
    { ahorro: 0, actividades: 0, rifa: 0, utilMultas: 0, intereses: 0, aportes: 0, prestamos: 0, multas: 0, neto: 0 },
  );
  // Utilidad de multas pagadas: columna propia cuando ya existe en la base.
  const conMultas = filas.some((f) => f.utilidad_multas != null);
  // Intereses que debe, administración y gastos bancarios: columnas cuando ya existen en la base.
  const extras = deduccionesExtra(filas);
  const totalExtra = (i: number) => filas.reduce((t, f) => t + extras[i].valor(f), 0);

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader>
        <CardTitle className="text-base">Detalle por socio</CardTitle>
        <CardDescription>
          Aportes (+) menos deducciones (−). Neto en rojo: el socio queda debiendo a la natillera.{onAceptada && " Con el ✓ al lado del nombre marcas al socio que ya aceptó su liquidación para pago (fila en verde)."} * El préstamo incluye lo que deben los referidos que el socio recomendó.
          {resumenUtilidad(filas) && <span className="mt-1 block">{resumenUtilidad(filas)}</span>}
          {resumenGastos(filas) && <span className="mt-1 block">{resumenGastos(filas)}</span>}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2}>Socio</TableHead>
              <TableHead className="text-center border-l" colSpan={conMultas ? 5 : 4}>
                Aportes (+)
              </TableHead>
              <TableHead className="text-center border-l" colSpan={2 + extras.length}>
                Deducciones (−)
              </TableHead>
              <TableHead rowSpan={2} className="text-right border-l">
                Neto a recibir
              </TableHead>
              {simulacion && (
                <TableHead
                  rowSpan={2}
                  className="text-right border-l bg-[#f3f8f4]"
                  title="Si todos los que deben pagan: al que queda debiendo le queda su ahorro + utilidades − administración − gastos; los intereses y actividades pendientes que se cobran se reparten entre todos."
                >
                  Si los que deben pagan
                </TableHead>
              )}
            </TableRow>
            <TableRow>
              <TableHead className="text-right text-[10px] border-l">Ahorro</TableHead>
              <TableHead className="text-right text-[10px]">{filas[0] ? actividadesEnLiquidacion(filas[0]).corto : "Activid."}</TableHead>
              <TableHead className="text-right text-[10px]">
                {filas.some((f) => f.utilidad_rifa_polla != null) ? "Util. rifa" : "Rifa"}
              </TableHead>
              {conMultas && <TableHead className="text-right text-[10px]">Util. multas</TableHead>}
              <TableHead className="text-right text-[10px]">{filas[0] ? interesesEnLiquidacion(filas[0]).corto : "Int. pag."}</TableHead>
              <TableHead className="text-right text-[10px] border-l">Préstamo</TableHead>
              <TableHead className="text-right text-[10px]">Multas</TableHead>
              {extras.map((d) => (
                <TableHead key={d.clave} className="text-right text-[10px]" title={d.largo}>
                  {d.corto}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas
              .filter(
                (f) =>
                  f.total_aportes > 0 || f.deducc_prestamo > 0 || f.deducc_multas > 0 || extras.some((d) => d.valor(f) > 0),
              )
              .map((f) => {
                const aceptada = aceptadas?.get(f.id);
                return (
                <TableRow key={f.id} data-aceptada={aceptada ? true : undefined} className={aceptada ? ACEPTADA_FILA : undefined}>
                  <TableCell className={`font-medium text-xs ${aceptada ? "text-[#2e5c44]" : ""}`}>
                    <span className="flex items-center gap-1">
                      {onAceptada && (
                        <button
                          type="button"
                          data-print="hide"
                          onClick={() => onAceptada(f.id, !aceptada)}
                          title={aceptada ? `Quitar la marca: ${f.nombre} no ha aceptado` : `Marcar que ${f.nombre} aceptó su liquidación`}
                          aria-label={aceptada ? `Quitar aceptada a ${f.nombre}` : `Marcar aceptada a ${f.nombre}`}
                          aria-pressed={!!aceptada}
                          className={`shrink-0 rounded p-0.5 ${
                            aceptada
                              ? "text-[var(--color-success)] hover:bg-white/50"
                              : "text-[var(--color-muted)]/50 hover:bg-[var(--color-success)]/15 hover:text-[var(--color-success)]"
                          }`}
                        >
                          <CheckCircle2 className="size-3.5" />
                        </button>
                      )}
                      {onRecibo ? (
                        <button
                          type="button"
                          onClick={() => onRecibo(f.id)}
                          title={`Recibo de liquidación de ${f.nombre}`}
                          className="inline-flex items-center gap-1 text-left hover:text-[var(--color-primary)] hover:underline"
                        >
                          <ReceiptText className="size-3 shrink-0 text-[var(--color-muted)]" />
                          {f.nombre}
                        </button>
                      ) : (
                        f.nombre
                      )}
                      {onQuitar && <BotonQuitarSocio nombre={f.nombre} onClick={() => onQuitar(f.id)} />}
                    </span>
                    {aceptada && (
                      <span className="block text-[10px] font-normal text-[#2e5c44]">
                        Aceptó su liquidación · {formatFechaCorta(aceptada)}
                      </span>
                    )}
                    {(f.para_la_casa ?? 0) > 0 && (
                      <span className="block text-[10px] text-[var(--color-muted)]" title={`No le cuentan: ${(f.liquida_sin ?? []).map((r) => NOMBRE_RUBRO[r]).join(", ")}`}>
                        Deja {formatCOP(f.para_la_casa ?? 0)} para el contador
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs border-l">
                    {formatCOP(f.ahorro)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(f.actividades)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs" title={rifaEnLiquidacion(f).detalle}>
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
                    {f.deducc_prestamo > 0 ? "-" + formatCOP(f.deducc_prestamo) : "—"}
                    {(f.deducc_prestamo_referidos ?? 0) > 0 && <sup className="ml-0.5">*</sup>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                    {f.deducc_multas > 0 ? "-" + formatCOP(f.deducc_multas) : "—"}
                  </TableCell>
                  {extras.map((d) => (
                    <TableCell key={d.clave} className="text-right tabular-nums text-xs text-[var(--color-warning)]">
                      {d.valor(f) > 0 ? "-" + formatCOP(d.valor(f)) : "—"}
                    </TableCell>
                  ))}
                  <TableCell
                    className={`text-right tabular-nums font-semibold border-l ${
                      f.neto_a_recibir < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"
                    }`}
                  >
                    {formatCOP(f.neto_a_recibir)}
                  </TableCell>
                  {simulacion && (() => {
                    const sim = simulacion.get(f.id);
                    if (!sim) return <TableCell className="border-l bg-[#f3f8f4]" />;
                    return (
                      <TableCell
                        className="text-right tabular-nums border-l bg-[#f3f8f4]"
                        title={
                          (sim.paga > 0 ? `Paga ${formatCOP(sim.paga)} de lo que debe. ` : "") +
                          (sim.reparto > 0 ? `Le suben ${formatCOP(sim.reparto)} por lo que pagan los demás.` : "")
                        }
                      >
                        <span className={`font-semibold ${sim.neto < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"}`}>
                          {formatCOP(sim.neto)}
                        </span>
                        {sim.paga > 0 && (
                          <span className="block text-[10px] text-[var(--color-muted)]">paga {formatCOP(sim.paga)}</span>
                        )}
                      </TableCell>
                    );
                  })()}
                </TableRow>
                );
              })}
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
                <TableCell key={d.clave} className="text-right tabular-nums font-semibold text-xs text-[var(--color-warning)]">
                  -{formatCOP(totalExtra(i))}
                </TableCell>
              ))}
              <TableCell
                className={`text-right tabular-nums font-semibold border-l ${
                  totales.neto < 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-success)]"
                }`}
              >
                {formatCOP(totales.neto)}
              </TableCell>
              {simulacion && (
                <TableCell className="text-right tabular-nums font-semibold border-l bg-[#e9f2eb] text-[var(--color-success)]">
                  {formatCOP(filas.reduce((t, f) => t + (simulacion.get(f.id)?.neto ?? 0), 0))}
                </TableCell>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
