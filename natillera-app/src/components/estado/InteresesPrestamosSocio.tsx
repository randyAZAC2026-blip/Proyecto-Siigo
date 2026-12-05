import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Landmark, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PrestamoDetallado } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { calcularIntereses, type CalculoIntereses } from "@/lib/natillera/interesesPrestamo";
import { EliminarPagoPrestamoModal, type PagoPrestamoAEliminar } from "@/components/estado/EliminarPagoPrestamoModal";

type Ajuste = { tasa?: string; hasta?: string };

const input =
  "h-8 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-xs tabular-nums text-[var(--color-text)]";

/** Diferencia en texto: lo que debe (rojo) o lo que pagó de más (verde). */
function Diferencia({ valor }: { valor: number }) {
  if (valor === 0) return <span className="text-[var(--color-success)]">Al día</span>;
  return valor > 0 ? (
    <span className="font-semibold text-[var(--color-destructive)]">Debe {formatCOP(valor)}</span>
  ) : (
    <span className="text-[var(--color-success)]">A favor {formatCOP(-valor)}</span>
  );
}

/** Detalle de un préstamo: cortes de interés y abonos. */
function DetallePrestamo({
  p,
  calc,
  onEliminar,
}: {
  p: PrestamoDetallado;
  calc: CalculoIntereses;
  /** Si se pasa, cada pago tiene un botón para eliminarlo (abonos falsos). */
  onEliminar?: (pago: PagoPrestamoAEliminar) => void;
}) {
  const abonos = [...p.abonos].sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  return (
    <div className="grid gap-4 bg-[var(--color-background)] p-3 md:grid-cols-2">
      <div>
        <div className="mb-1 text-xs font-semibold">Cortes de interés ({formatCOP(calc.debioPagar)} causados)</div>
        <table className="w-full text-xs tabular-nums">
          <thead className="text-[var(--color-muted)]">
            <tr>
              <th className="py-1 text-left font-normal">Corte</th>
              <th className="py-1 text-right font-normal">Saldo capital</th>
              <th className="py-1 text-right font-normal">Interés</th>
            </tr>
          </thead>
          <tbody>
            {calc.cortes.map((c) => (
              <tr key={c.n} className="border-t border-[var(--color-border)]">
                <td className="py-1">
                  {formatFechaCorta(c.fecha)}
                  {c.n === 0 && <span className="ml-1 text-[var(--color-muted)]">(descontado al prestar)</span>}
                </td>
                <td className="py-1 text-right">{formatCOP(c.saldo)}</td>
                <td className="py-1 text-right">{formatCOP(c.interes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {calc.proximoCorte && (
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            Próximo corte {formatFechaCorta(calc.proximoCorte)}: {formatCOP(calc.interesMensual)} (sobre el saldo de hoy).
          </p>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold">Pagos del préstamo</div>
        {abonos.length === 0 ? (
          <p className="text-xs text-[var(--color-muted)]">Sin pagos registrados.</p>
        ) : (
          <table className="w-full text-xs tabular-nums">
            <thead className="text-[var(--color-muted)]">
              <tr>
                <th className="py-1 text-left font-normal">Fecha</th>
                <th className="py-1 text-right font-normal">Abono capital</th>
                <th className="py-1 text-right font-normal">Intereses</th>
                {onEliminar && <th className="w-7" />}
              </tr>
            </thead>
            <tbody>
              {abonos.map((a, i) => (
                <tr key={i} className="border-t border-[var(--color-border)]">
                  <td className="py-1">
                    {a.fecha ? formatFechaCorta(a.fecha) : "sin fecha"}
                    {a.con_banco && (
                      <Landmark aria-label="Unido al banco" className="ml-1 inline size-3 text-[var(--color-muted)]" />
                    )}
                  </td>
                  <td className="py-1 text-right">{a.capital > 0 ? formatCOP(a.capital) : "—"}</td>
                  <td className="py-1 text-right">{a.intereses > 0 ? formatCOP(a.intereses) : "—"}</td>
                  {onEliminar && (
                    <td className="py-0.5 text-right">
                      {a.transaccion_id != null && (
                        <button
                          type="button"
                          title="Eliminar este pago (falso o mal registrado)"
                          aria-label={`Eliminar pago del ${a.fecha ?? "sin fecha"}`}
                          onClick={() =>
                            onEliminar({
                              transaccion_id: a.transaccion_id!,
                              prestamo_id: p.prestamo_id,
                              fecha: a.fecha,
                              valor: a.capital + a.intereses,
                              tipo: a.capital > 0 ? "abono" : "intereses",
                              con_banco: !!a.con_banco,
                              socio: p.socio,
                            })
                          }
                          className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-destructive)]/10 hover:text-[var(--color-destructive)]"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/**
 * Préstamos del socio: abonos, saldo e intereses. Corte cada mes el día del
 * desembolso; el primer mes se descuenta al prestar y desde el segundo se cobra
 * la tasa sobre el saldo de capital. Clic en un préstamo para ver sus cortes y
 * pagos. La tasa y la fecha "hasta" se pueden cambiar para recalcular; no se guarda.
 */
export function InteresesPrestamosSocio({
  prestamos,
  tasaPorDefecto,
  onCambio,
}: {
  prestamos: PrestamoDetallado[];
  tasaPorDefecto: number | null;
  /** Si se pasa, se pueden eliminar pagos del préstamo; se llama al terminar para recargar. */
  onCambio?: () => void;
}) {
  const [ajustes, setAjustes] = useState<Record<number, Ajuste>>({});
  const [abierto, setAbierto] = useState<number | null>(null);
  const [aEliminar, setAEliminar] = useState<PagoPrestamoAEliminar | null>(null);
  const lista = prestamos.filter((p) => p.monto_prestado > 0);
  if (lista.length === 0) return null;

  const filas = lista.map((p) => {
    const a = ajustes[p.prestamo_id] ?? {};
    const tasaPct = a.tasa != null && a.tasa.trim() !== "" ? Number(a.tasa.replace(",", ".")) : null;
    const calc = calcularIntereses(p, {
      tasa: tasaPct != null && Number.isFinite(tasaPct) ? tasaPct / 100 : null,
      hasta: a.hasta || null,
      tasaPorDefecto,
    });
    return { p, a, calc };
  });
  const suma = (f: (x: (typeof filas)[number]) => number) => filas.reduce((t, x) => t + f(x), 0);
  const totalMonto = suma((x) => x.p.monto_prestado);
  const totalAbonos = suma((x) => x.calc.capitalAbonado);
  const totalPagado = suma((x) => x.calc.pagado);
  const totalSaldo = suma((x) => x.calc.saldoCapital);
  const totalDiferencia = suma((x) => x.calc.diferencia);
  const interesesPendientes = suma((x) => Math.max(0, x.calc.diferencia));
  const ajustar = (id: number, cambio: Ajuste) =>
    setAjustes((prev) => ({ ...prev, [id]: { ...prev[id], ...cambio } }));

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Préstamos e intereses</CardTitle>
        <CardDescription>
          Corte cada mes el día del desembolso: el interés del primer mes se descuenta al prestar y desde el segundo se
          cobra la tasa sobre el saldo de capital (los abonos lo bajan). Clic en un préstamo para ver sus cortes y pagos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Préstamo</TableHead>
              <TableHead className="text-right">Monto</TableHead>
              <TableHead className="text-right">Tasa %</TableHead>
              <TableHead>Hasta</TableHead>
              <TableHead className="text-right">Abonos</TableHead>
              <TableHead className="text-right">Saldo capital</TableHead>
              <TableHead className="text-right">Interés mes</TableHead>
              <TableHead className="text-right">Intereses pagados</TableHead>
              <TableHead className="text-right">Diferencia</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map(({ p, a, calc }) => {
              const esAbierto = abierto === p.prestamo_id;
              return (
                <Fragment key={p.prestamo_id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setAbierto(esAbierto ? null : p.prestamo_id)}
                    aria-expanded={esAbierto}
                  >
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-1 font-medium">
                        {esAbierto ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}#
                        {p.prestamo_id}
                        {calc.saldoCapital === 0 && (
                          <span className="ml-1 rounded-full bg-[var(--color-success)]/15 px-1.5 text-[10px] text-[var(--color-success)]">
                            pagado
                          </span>
                        )}
                      </div>
                      <div className="pl-4 text-[var(--color-muted)]">
                        {p.fecha_desembolso ? formatFechaCorta(p.fecha_desembolso) : "sin fecha"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatCOP(p.monto_prestado)}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <input
                        aria-label={`Tasa del préstamo #${p.prestamo_id}`}
                        inputMode="decimal"
                        className={`${input} w-14 text-right`}
                        value={a.tasa ?? String(+(calc.tasa * 100).toFixed(2))}
                        onChange={(e) => ajustar(p.prestamo_id, { tasa: e.target.value })}
                      />
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <input
                        type="date"
                        aria-label={`Calcular hasta, préstamo #${p.prestamo_id}`}
                        className={`${input} w-[8.5rem]`}
                        value={a.hasta ?? calc.hasta}
                        onChange={(e) => ajustar(p.prestamo_id, { hasta: e.target.value })}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatCOP(calc.capitalAbonado)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatCOP(calc.saldoCapital)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCOP(calc.interesMensual)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCOP(calc.pagado)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      <Diferencia valor={calc.diferencia} />
                    </TableCell>
                  </TableRow>
                  {esAbierto && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={9} className="p-0">
                        <DetallePrestamo p={p} calc={calc} onEliminar={onCambio ? setAEliminar : undefined} />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
              <TableCell>Total</TableCell>
              <TableCell className="text-right tabular-nums">{formatCOP(totalMonto)}</TableCell>
              <TableCell colSpan={2} />
              <TableCell className="text-right tabular-nums">{formatCOP(totalAbonos)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCOP(totalSaldo)}</TableCell>
              <TableCell />
              <TableCell className="text-right tabular-nums">{formatCOP(totalPagado)}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">
                <Diferencia valor={totalDiferencia} />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm">
          <span>
            Capital pendiente {formatCOP(totalSaldo)} + intereses pendientes {formatCOP(interesesPendientes)}
          </span>
          <span className="font-semibold tabular-nums">Total que debe: {formatCOP(totalSaldo + interesesPendientes)}</span>
        </div>
        {onCambio && (
          <EliminarPagoPrestamoModal pago={aEliminar} onClose={() => setAEliminar(null)} onHecho={onCambio} />
        )}
      </CardContent>
    </Card>
  );
}
