import { Fragment } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";

/** Una fila de la matriz combinada: ahorro y rifa chance del socio en cada mes. */
export interface FilaAhorroRifa {
  socio_id: number;
  nombre: string;
  ahorro: Record<string, number>;
  rifa: Record<string, number>;
  totalAhorro: number;
  totalRifa: number;
}

const cortaMes = (n: string) => n.charAt(0) + n.slice(1, 3).toLowerCase();
const miles = (v: number) => (v > 0 ? formatCOP(v).replace("$", "").trim() : "");

/**
 * Socio por mes con dos valores en cada mes: Ahorro y Rifa chance. Las
 * celdas sin pago quedan en blanco; al final, los totales de cada uno.
 */
export function MatrizAhorroRifa({ meses, filas }: { meses: { nombre: string }[]; filas: FilaAhorroRifa[] }) {
  const totalMes = (m: string, campo: "ahorro" | "rifa") => filas.reduce((t, f) => t + (f[campo][m] || 0), 0);
  const totalAhorro = filas.reduce((t, f) => t + f.totalAhorro, 0);
  const totalRifa = filas.reduce((t, f) => t + f.totalRifa, 0);
  const celda = (v: number, primera: boolean, tono: string) => (
    <TableCell
      className={`px-1 text-right text-[11px] tabular-nums ${primera ? "border-l border-[var(--color-border)]" : ""} ${v > 0 ? tono : ""}`}
    >
      <div className="min-w-[3.75rem]">{miles(v)}</div>
    </TableCell>
  );

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader>
        <CardTitle className="text-base">Ahorro y rifa chance</CardTitle>
        <CardDescription>Cada mes muestra el ahorro (A) y la rifa chance (R) del socio. En blanco: sin pago ese mes.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2} className="sticky left-0 bg-[var(--color-surface)] align-bottom">
                Socio
              </TableHead>
              {meses.map((m) => (
                <TableHead key={m.nombre} colSpan={2} className="border-l border-[var(--color-border)] px-1 text-center text-xs">
                  {cortaMes(m.nombre)}
                </TableHead>
              ))}
              <TableHead colSpan={2} className="border-l border-[var(--color-border)] text-center">
                Total
              </TableHead>
            </TableRow>
            <TableRow>
              {[...meses, { nombre: "total" }].map((m) => (
                <Fragment key={m.nombre}>
                  <TableHead className="h-6 border-l border-[var(--color-border)] px-1 text-right text-[10px] text-[var(--color-muted)]">
                    A
                  </TableHead>
                  <TableHead className="h-6 px-1 text-right text-[10px] text-[var(--color-muted)]">R</TableHead>
                </Fragment>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((f) => (
              <TableRow key={f.socio_id}>
                <TableCell
                  className="sticky left-0 max-w-[11rem] truncate bg-[var(--color-surface)] text-xs font-medium"
                  title={f.nombre}
                >
                  {f.nombre}
                </TableCell>
                {meses.map((m) => (
                  <Fragment key={m.nombre}>
                    {celda(f.ahorro[m.nombre] || 0, true, "bg-[var(--color-success)]/15 text-[#2e6b4c]")}
                    {celda(f.rifa[m.nombre] || 0, false, "bg-[var(--color-warning)]/15 text-[#7a5418]")}
                  </Fragment>
                ))}
                <TableCell className="border-l border-[var(--color-border)] px-1 text-right text-xs font-semibold tabular-nums">
                  {miles(f.totalAhorro)}
                </TableCell>
                <TableCell className="px-1 text-right text-xs font-semibold tabular-nums">{miles(f.totalRifa)}</TableCell>
              </TableRow>
            ))}
            {filas.length > 0 && (
              <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
                <TableCell className="sticky left-0 bg-[var(--color-background)]">Total del mes</TableCell>
                {meses.map((m) => (
                  <Fragment key={m.nombre}>
                    {celda(totalMes(m.nombre, "ahorro"), true, "")}
                    {celda(totalMes(m.nombre, "rifa"), false, "")}
                  </Fragment>
                ))}
                <TableCell className="border-l border-[var(--color-border)] px-1 text-right text-xs tabular-nums">
                  {formatCOP(totalAhorro)}
                </TableCell>
                <TableCell className="px-1 text-right text-xs tabular-nums">{formatCOP(totalRifa)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
