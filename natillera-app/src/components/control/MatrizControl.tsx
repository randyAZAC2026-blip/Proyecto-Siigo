import { Fragment } from "react";
import { CheckCircle2, Lock, UserMinus } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
import {
  totalConcepto,
  totalFila,
  totalMes,
  valorDe,
  type ColumnaControl,
  type FilaControl,
} from "@/lib/natillera/controlPagos";

const cortaMes = (n: string) => n.charAt(0) + n.slice(1, 3).toLowerCase();
const miles = (v: number) =>
  v > 0 ? formatCOP(v).replace("$", "").trim() : "";
const borde = "border-l border-[var(--color-border)]";
const PENDIENTE = "bg-[#f6d3a8]";
/** Socio ya revisado: fila verde (el nombre, opaco porque queda fijo al desplazar). */
const LISTO_FILA = "bg-[#e3f1e7] hover:bg-[#d6ebdc]";
const LISTO_NOMBRE = "bg-[#cfe7d6] text-[#2e5c44]";

/**
 * Socio × mes con una o dos columnas por mes (p. ej. Ahorro y Rifa chance).
 * Al final de cada fila, el total de cada concepto (y el total combinado si se
 * pide); abajo, el total de cada mes. Las celdas clicables abren el registro
 * de pago con ese socio, concepto y mes.
 */
export function MatrizControl({
  titulo,
  descripcion,
  meses,
  columnas,
  filas,
  totalCombinado = false,
  bloqueadoDe,
  onCelda,
  onSocio,
  listos,
  onListo,
}: {
  titulo: string;
  descripcion: string;
  meses: { nombre: string }[];
  columnas: ColumnaControl[];
  filas: FilaControl[];
  totalCombinado?: boolean;
  /** Ahorro bloqueado del socio en ese concepto y mes: se muestra pero no suma. */
  bloqueadoDe?: (socioId: number, concepto: string, mes: string) => number;
  /** `valor` incluye lo bloqueado: con algo (> 0) se abren sus pagos. */
  onCelda: (
    socioId: number,
    mes: string,
    concepto: string,
    valor: number,
  ) => void;
  /** Botón al lado del nombre para quitar al socio. */
  onSocio?: (socioId: number) => void;
  /** Socios ya revisados: su fila sale en verde. */
  listos?: Set<number> | null;
  /** Botón ✓ al lado del nombre para marcar o desmarcar al socio como listo. */
  onListo?: (socioId: number, listo: boolean) => void;
}) {
  const varias = columnas.length > 1;
  const combinado = (f: FilaControl) =>
    columnas.reduce((t, c) => t + totalFila(f, c.concepto), 0);
  const totalGeneral = filas.reduce((t, f) => t + combinado(f), 0);

  const celda = (f: FilaControl, mes: string, c: ColumnaControl, i: number) => {
    const v = valorDe(f, c.concepto, mes);
    const b = bloqueadoDe?.(f.socio_id, c.concepto, mes) ?? 0;
    // A un socio ya listo no se le marcan en naranja las celdas vacías.
    const pendiente =
      v === 0 && b === 0 && !!c.pendienteSiVacia && !listos?.has(f.socio_id);
    const clases = `${i === 0 ? borde : ""} px-0.5 text-right text-[10.5px] tabular-nums ${v > 0 ? c.tono : pendiente ? PENDIENTE : ""}`;
    // Con valor: ver/corregir sus pagos. Vacía: registrar, si el concepto lo permite.
    if (v === 0 && b === 0 && !c.registrable) {
      return (
        <TableCell key={c.concepto} className={clases}>
          <div className="min-w-[2.5rem]">{miles(v)}</div>
        </TableCell>
      );
    }
    return (
      <TableCell key={c.concepto} className={`${clases} p-0.5`}>
        <button
          type="button"
          onClick={() => onCelda(f.socio_id, mes, c.concepto, v + b)}
          title={`${pendiente ? "Pendiente · " : ""}${c.nombre} · ${f.nombre} · ${mes}${v > 0 ? ` · ${formatCOP(v)}` : ""}${b > 0 ? ` · ${formatCOP(b)} bloqueado (no suma)` : ""}${v + b > 0 ? " · clic para ver o corregir" : " · sin pago: clic para registrar"}`}
          className="h-7 w-full min-w-[2.5rem] rounded px-0.5 text-right hover:ring-1 hover:ring-[var(--color-primary)]/50"
        >
          {v > 0 ? (
            <span className="inline-flex items-center justify-end gap-0.5">
              {b > 0 && (
                <Lock
                  aria-label="Tiene ahorro bloqueado"
                  className="size-2.5 text-[var(--color-muted)]"
                />
              )}
              {miles(v)}
            </span>
          ) : b > 0 ? (
            <span className="inline-flex items-center justify-end gap-0.5 text-[var(--color-muted)]">
              <Lock aria-label="Bloqueado" className="size-2.5" />
              <span className="line-through">{miles(b)}</span>
            </span>
          ) : null}
        </button>
      </TableCell>
    );
  };

  return (
    <Card className="rounded-[var(--radius-card)] border-[var(--color-border)] shadow-[var(--shadow-card)]">
      <CardHeader>
        <CardTitle className="text-base">
          {titulo} · {filas.length} {filas.length === 1 ? "socio" : "socios"}
        </CardTitle>
        <CardDescription>{descripcion}</CardDescription>
      </CardHeader>
      <CardContent className="px-3 sm:px-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead
                rowSpan={varias ? 2 : 1}
                className="sticky left-0 z-10 bg-[var(--color-surface)] align-bottom"
              >
                Socio
              </TableHead>
              {meses.map((m) => (
                <TableHead
                  key={m.nombre}
                  colSpan={columnas.length}
                  className={`${borde} px-1 text-center text-xs`}
                >
                  {cortaMes(m.nombre)}
                </TableHead>
              ))}
              <TableHead
                colSpan={columnas.length}
                className={`${borde} text-center`}
              >
                Total
              </TableHead>
              {totalCombinado && (
                <TableHead
                  rowSpan={varias ? 2 : 1}
                  className={`${borde} text-right align-bottom`}
                >
                  Total fila
                </TableHead>
              )}
            </TableRow>
            {varias && (
              <TableRow>
                {[...meses, { nombre: "total" }].map((m) => (
                  <Fragment key={m.nombre}>
                    {columnas.map((c, i) => (
                      <TableHead
                        key={c.concepto}
                        title={c.nombre}
                        className={`h-6 ${i === 0 ? borde : ""} px-1 text-right text-[10px] text-[var(--color-muted)]`}
                      >
                        {c.letra}
                      </TableHead>
                    ))}
                  </Fragment>
                ))}
              </TableRow>
            )}
          </TableHeader>
          <TableBody>
            {filas.map((f) => {
              const listo = listos?.has(f.socio_id) ?? false;
              return (
                <TableRow
                  key={f.socio_id}
                  data-listo={listo || undefined}
                  className={listo ? LISTO_FILA : undefined}
                >
                  <TableCell
                    className={`sticky left-0 z-10 max-w-[9rem] whitespace-normal min-[2200px]:max-w-[14rem] text-xs font-medium ${
                      listo ? LISTO_NOMBRE : "bg-[var(--color-surface)]"
                    }`}
                    title={listo ? `${f.nombre} · listo` : f.nombre}
                  >
                    <div className="flex items-center gap-1">
                      {onListo && (
                        <button
                          type="button"
                          data-print="hide"
                          onClick={() => onListo(f.socio_id, !listo)}
                          title={
                            listo
                              ? `Quitar la marca de listo a ${f.nombre}`
                              : `Marcar a ${f.nombre} como listo`
                          }
                          aria-label={
                            listo
                              ? `Quitar listo a ${f.nombre}`
                              : `Marcar listo a ${f.nombre}`
                          }
                          aria-pressed={listo}
                          className={`shrink-0 rounded p-0.5 pointer-coarse:grid pointer-coarse:size-10 pointer-coarse:place-items-center ${
                            listo
                              ? "text-[var(--color-success)] hover:bg-white/50"
                              : "text-[var(--color-muted)]/50 hover:bg-[var(--color-success)]/15 hover:text-[var(--color-success)]"
                          }`}
                        >
                          <CheckCircle2 className="size-3.5" />
                        </button>
                      )}
                      <span className="min-w-0 line-clamp-2 leading-tight">
                        {f.nombre}
                      </span>
                      {onSocio && (
                        <button
                          type="button"
                          data-print="hide"
                          onClick={() => onSocio(f.socio_id)}
                          title={`Quitar a ${f.nombre}`}
                          aria-label={`Quitar a ${f.nombre}`}
                          className="shrink-0 rounded p-0.5 pointer-coarse:grid pointer-coarse:size-10 pointer-coarse:place-items-center text-[var(--color-muted)]/60 hover:bg-[var(--color-destructive)]/10 hover:text-[var(--color-destructive)]"
                        >
                          <UserMinus className="size-3" />
                        </button>
                      )}
                    </div>
                  </TableCell>
                  {meses.map((m) => (
                    <Fragment key={m.nombre}>
                      {columnas.map((c, i) => celda(f, m.nombre, c, i))}
                    </Fragment>
                  ))}
                  {columnas.map((c, i) => (
                    <TableCell
                      key={c.concepto}
                      className={`${i === 0 ? borde : ""} px-1 text-right text-xs font-semibold tabular-nums`}
                    >
                      {miles(totalFila(f, c.concepto))}
                    </TableCell>
                  ))}
                  {totalCombinado && (
                    <TableCell
                      className={`${borde} px-1 text-right text-xs font-semibold tabular-nums`}
                    >
                      {miles(combinado(f))}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
            {filas.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={
                    1 +
                    (meses.length + 1) * columnas.length +
                    (totalCombinado ? 1 : 0)
                  }
                  className="py-6 text-center text-sm text-[var(--color-muted)]"
                >
                  Sin socios con este filtro
                </TableCell>
              </TableRow>
            )}
            {filas.length > 0 && (
              <TableRow
                data-total
                className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]"
              >
                <TableCell className="sticky left-0 z-10 bg-[var(--color-background)] text-xs">
                  Total del mes
                </TableCell>
                {meses.map((m) => (
                  <Fragment key={m.nombre}>
                    {columnas.map((c, i) => (
                      <TableCell
                        key={c.concepto}
                        className={`${i === 0 ? borde : ""} px-0.5 text-right text-[10px] tabular-nums`}
                      >
                        <div className="min-w-[2.5rem]">
                          {miles(totalMes(filas, c.concepto, m.nombre))}
                        </div>
                      </TableCell>
                    ))}
                  </Fragment>
                ))}
                {columnas.map((c, i) => (
                  <TableCell
                    key={c.concepto}
                    className={`${i === 0 ? borde : ""} px-1 text-right text-xs tabular-nums`}
                  >
                    {miles(totalConcepto(filas, c.concepto))}
                  </TableCell>
                ))}
                {totalCombinado && (
                  <TableCell
                    className={`${borde} px-1 text-right text-xs tabular-nums`}
                  >
                    {miles(totalGeneral)}
                  </TableCell>
                )}
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
