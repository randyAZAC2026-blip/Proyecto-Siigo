import { Eye, EyeOff, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import { USA_SUPABASE, type MatrizPrestamos } from "@/lib/dashboard/api";
import { DetalladoPrestamosButton } from "@/components/dashboard/DetalladoPrestamosButton";

export interface PrestamoDetalle {
  prestamo_id: number;
  monto_prestado: number;
  saldo: number;
  intereses_pagados: number;
  fecha_desembolso: string | null;
  oculto?: boolean;
}

export interface FilaSocio {
  socio_id: number;
  socio: string;
  prestamos: PrestamoDetalle[];
  monto_prestado: number;
  saldo: number;
  intereses_pagados: number;
  estado: "activo" | "cancelado";
  /** Tiene préstamos escondidos mientras se actualizan. */
  oculto: boolean;
}

// En celular los encabezados del detalle pueden partirse en dos líneas y las celdas van más juntas.
const TABLA_COMPACTA =
  "[&_th]:h-auto [&_th]:py-1.5 [&_th]:text-xs [&_th]:whitespace-normal max-sm:[&_th]:px-1 max-sm:[&_td]:px-1";

export function DetallePrestamosSocio({
  fila,
  matriz,
  onCorregir,
  onOcultar,
}: {
  fila: FilaSocio;
  matriz: MatrizPrestamos | null;
  /** Corregir el valor de un préstamo mal digitado. */
  onCorregir?: (p: PrestamoDetalle) => void;
  /** Esconder (o volver a mostrar) los préstamos del socio. */
  onOcultar?: (fila: FilaSocio) => void;
}) {
  const socioMatriz = matriz?.socios.find((s) => s.socio_id === fila.socio_id);

  return (
    <div className="space-y-4">
      {/* Herramientas de tesorería: el socio no las ve (en su vista no llega onOcultar). */}
      {USA_SUPABASE && onOcultar && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => onOcultar(fila)}>
            {fila.oculto ? (
              <Eye className="size-4" />
            ) : (
              <EyeOff className="size-4" />
            )}
            {fila.oculto ? "Mostrar sus préstamos" : "Esconder sus préstamos"}
          </Button>
          <DetalladoPrestamosButton
            socio={{ id: fila.socio_id, nombre: fila.socio }}
            etiqueta="Detallado en Excel"
          />
        </div>
      )}
      {(fila.prestamos.length > 1 || onCorregir) && (
        <div>
          <div className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide mb-2">
            Préstamos individuales ({fila.prestamos.length})
          </div>
          <Table className={TABLA_COMPACTA}>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <span className="max-sm:hidden">Préstamo </span>#
                </TableHead>
                <TableHead className="hidden sm:table-cell">
                  Desembolso
                </TableHead>
                <TableHead className="text-right">Prestado</TableHead>
                <TableHead className="text-right">Abonado</TableHead>
                <TableHead className="text-right">Debe hoy</TableHead>
                <TableHead className="hidden sm:table-cell text-right">
                  Intereses pagados
                </TableHead>
                {onCorregir && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {fila.prestamos.map((p) => (
                <TableRow key={p.prestamo_id}>
                  <TableCell className="text-xs">#{p.prestamo_id}</TableCell>
                  <TableCell className="hidden sm:table-cell text-xs">
                    {p.fecha_desembolso ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(p.monto_prestado)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {formatCOP(p.monto_prestado - p.saldo)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs font-semibold">
                    {formatCOP(p.saldo)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-right tabular-nums text-xs">
                    {formatCOP(p.intereses_pagados)}
                  </TableCell>
                  {onCorregir && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        title="Corregir el valor de este préstamo"
                        onClick={() => onCorregir(p)}
                      >
                        <PencilLine className="size-3.5" />
                        <span className="max-sm:hidden">Corregir</span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div>
        <div className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide mb-2">
          Matriz mensual — {fila.socio}
        </div>
        {socioMatriz ? (
          <Table className={TABLA_COMPACTA}>
            <TableHeader>
              <TableRow>
                <TableHead>Mes</TableHead>
                <TableHead className="text-right">Abono capital</TableHead>
                <TableHead className="text-right">Intereses pagados</TableHead>
                <TableHead className="hidden sm:table-cell text-right">
                  Total
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {matriz!.meses.map((m) => {
                const c = socioMatriz.celdas[m.nombre] ?? {
                  abono: 0,
                  intereses: 0,
                  total: 0,
                };
                if (c.abono === 0 && c.intereses === 0) return null;
                return (
                  <TableRow key={m.nombre}>
                    <TableCell className="text-xs">{m.nombre}</TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {c.abono > 0 ? formatCOP(c.abono) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {c.intereses > 0 ? formatCOP(c.intereses) : "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-right tabular-nums text-xs font-semibold">
                      {formatCOP(c.total)}
                    </TableCell>
                  </TableRow>
                );
              })}
              <TableRow className="bg-[var(--color-primary)]/5">
                <TableCell className="text-xs font-semibold">TOTAL</TableCell>
                <TableCell className="text-right tabular-nums text-xs font-semibold">
                  {formatCOP(socioMatriz.totalAbono)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-xs font-semibold">
                  {formatCOP(socioMatriz.totalIntereses)}
                </TableCell>
                <TableCell className="hidden sm:table-cell text-right tabular-nums text-xs font-semibold">
                  {formatCOP(socioMatriz.total)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        ) : (
          <div className="text-xs text-[var(--color-muted)]">
            Sin movimientos mensuales registrados.
          </div>
        )}
      </div>
    </div>
  );
}
