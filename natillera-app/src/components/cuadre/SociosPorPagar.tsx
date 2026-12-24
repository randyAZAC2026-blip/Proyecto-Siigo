import { useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCOP } from "@/lib/natillera/format";
import type { CuadreLiquidacion } from "@/lib/natillera/cuadreLiquidacion";

/** Socios con saldo a favor en la liquidación; la casilla marca a quién ya se le pagó. */
export function SociosPorPagar({
  filas,
  puedeMarcar,
  onMarcar,
}: {
  filas: CuadreLiquidacion["aPagar"];
  puedeMarcar: boolean;
  onMarcar: (socioId: number, pagada: boolean) => void;
}) {
  const [ocultarPagados, setOcultarPagados] = useState(false);
  const pagados = filas.filter((f) => f.pagada);
  const faltan = filas.filter((f) => !f.pagada);
  const visibles = ocultarPagados ? faltan : filas;
  const suma = (xs: typeof filas) => xs.reduce((t, f) => t + f.valor, 0);

  return (
    <section
      data-por-pagar
      className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">
            Socios que faltan por pagar ({faltan.length} de {filas.length})
          </h2>
          <p className="text-xs text-[var(--color-muted)]">
            Neto a recibir de la liquidación: se actualiza solo cuando registras
            pagos en Control de pagos o en Banco. Marca a quien ya se le pagó.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
          <input
            type="checkbox"
            checked={ocultarPagados}
            onChange={(e) => setOcultarPagados(e.target.checked)}
          />
          Ocultar los ya pagados ({pagados.length})
        </label>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-24">Ya pagado</TableHead>
            <TableHead>Socio</TableHead>
            <TableHead className="text-right">Neto a recibir</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibles.map((f) => (
            <TableRow
              key={f.id}
              data-pagada={f.pagada || undefined}
              className={
                f.pagada ? "bg-[#dde9f6] hover:bg-[#d0e1f2]" : undefined
              }
            >
              <TableCell>
                <input
                  type="checkbox"
                  className="size-4 pointer-coarse:size-6"
                  checked={f.pagada}
                  disabled={!puedeMarcar}
                  onChange={(e) => onMarcar(f.id, e.target.checked)}
                  aria-label={`Ya se le pagó a ${f.nombre}`}
                />
              </TableCell>
              <TableCell
                className={
                  f.pagada
                    ? "text-[var(--color-muted)] line-through"
                    : "font-medium"
                }
              >
                {f.nombre}
              </TableCell>
              <TableCell
                className={`text-right tabular-nums ${f.pagada ? "text-[var(--color-muted)] line-through" : "font-semibold"}`}
              >
                {formatCOP(f.valor)}
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-[var(--color-background)] hover:bg-[var(--color-background)]">
            <TableCell />
            <TableCell className="font-semibold">Falta por pagar</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {formatCOP(suma(faltan))}
            </TableCell>
          </TableRow>
          {pagados.length > 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell />
              <TableCell className="text-[var(--color-muted)]">
                Ya pagado
              </TableCell>
              <TableCell className="text-right tabular-nums text-[var(--color-muted)]">
                {formatCOP(suma(pagados))}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {!puedeMarcar && (
        <p className="mt-2 text-[11px] text-[var(--color-muted)]">
          Para marcar pagados, corre supabase-cuadre-liquidacion.sql.
        </p>
      )}
    </section>
  );
}
