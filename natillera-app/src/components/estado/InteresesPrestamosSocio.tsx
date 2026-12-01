import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PrestamoDetallado } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import { calcularIntereses } from "@/lib/natillera/interesesPrestamo";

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

/**
 * Préstamos del socio y cuánto debió pagar de intereses: tasa mensual × monto
 * prestado (fijo) por cada mes desde el desembolso hasta la fecha de corte (el
 * pago que saldó el capital o hoy). La tasa y la fecha de corte se pueden
 * cambiar para recalcular; no se guarda nada.
 */
export function InteresesPrestamosSocio({
  prestamos,
  tasaPorDefecto,
}: {
  prestamos: PrestamoDetallado[];
  tasaPorDefecto: number | null;
}) {
  const [ajustes, setAjustes] = useState<Record<number, Ajuste>>({});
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
  const totalDebio = suma((x) => x.calc.debioPagar);
  const totalPagado = suma((x) => x.calc.pagado);
  const totalSaldo = suma((x) => x.calc.saldoCapital);
  const interesesPendientes = suma((x) => Math.max(0, x.calc.diferencia));
  const ajustar = (id: number, cambio: Ajuste) =>
    setAjustes((prev) => ({ ...prev, [id]: { ...prev[id], ...cambio } }));

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Préstamos e intereses</CardTitle>
        <CardDescription>
          Interés = tasa mensual × monto prestado, por cada mes desde el desembolso hasta la fecha de corte (el pago
          que saldó el capital, o hoy). Cambia la tasa o la fecha para recalcular; no se guarda.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Préstamo</TableHead>
              <TableHead className="text-right">Monto</TableHead>
              <TableHead className="text-right">Tasa %</TableHead>
              <TableHead>Corte</TableHead>
              <TableHead className="text-right">Meses</TableHead>
              <TableHead className="text-right">Interés mes</TableHead>
              <TableHead className="text-right">Debió pagar</TableHead>
              <TableHead className="text-right">Pagó</TableHead>
              <TableHead className="text-right">Diferencia</TableHead>
              <TableHead className="text-right">Saldo capital</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map(({ p, a, calc }) => (
              <TableRow key={p.prestamo_id}>
                <TableCell className="text-xs">
                  <div className="font-medium">#{p.prestamo_id}</div>
                  <div className="text-[var(--color-muted)]">
                    {p.fecha_desembolso ? formatFechaCorta(p.fecha_desembolso) : "sin fecha"}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCOP(p.monto_prestado)}</TableCell>
                <TableCell className="text-right">
                  <input
                    aria-label={`Tasa del préstamo #${p.prestamo_id}`}
                    inputMode="decimal"
                    className={`${input} w-16 text-right`}
                    value={a.tasa ?? String(+(calc.tasa * 100).toFixed(2))}
                    onChange={(e) => ajustar(p.prestamo_id, { tasa: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <input
                    type="date"
                    aria-label={`Fecha de corte del préstamo #${p.prestamo_id}`}
                    className={`${input} w-[8.5rem]`}
                    value={a.hasta ?? calc.hasta}
                    onChange={(e) => ajustar(p.prestamo_id, { hasta: e.target.value })}
                  />
                </TableCell>
                <TableCell className="text-right tabular-nums">{calc.meses}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCOP(calc.interesMensual)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCOP(calc.debioPagar)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatCOP(calc.pagado)}</TableCell>
                <TableCell className="text-right text-xs tabular-nums">
                  <Diferencia valor={calc.diferencia} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCOP(calc.saldoCapital)}</TableCell>
              </TableRow>
            ))}
            <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
              <TableCell>Total</TableCell>
              <TableCell className="text-right tabular-nums">{formatCOP(totalMonto)}</TableCell>
              <TableCell colSpan={4} />
              <TableCell className="text-right tabular-nums">{formatCOP(totalDebio)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCOP(totalPagado)}</TableCell>
              <TableCell className="text-right text-xs tabular-nums">
                <Diferencia valor={totalDebio - totalPagado} />
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatCOP(totalSaldo)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm">
          <span>
            Capital pendiente {formatCOP(totalSaldo)} + intereses pendientes {formatCOP(interesesPendientes)}
          </span>
          <span className="font-semibold tabular-nums">Total que debe: {formatCOP(totalSaldo + interesesPendientes)}</span>
        </div>
      </CardContent>
    </Card>
  );
}
