import { useMemo, useState } from "react";
import { ReceiptText, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { ReciboPrestamosModal } from "@/components/prestamos/ReciboPrestamosModal";
import { api } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOP, formatCOPCompacto } from "@/lib/natillera/format";
import {
  liquidarPrestamos,
  totalesLiquidacionPrestamos,
  type LiquidacionPrestamosSocio,
} from "@/lib/natillera/liquidacionPrestamos";

const num = "text-right tabular-nums text-xs";

/**
 * Liquidación de préstamos: por socio, lo prestado, abonado, lo que debe de
 * capital, los intereses pagados y los que debe, y el total que debe. Clic en
 * un socio abre su recibo para imprimir.
 */
export function LiquidacionPrestamosPage() {
  const datos = useApi(
    () => Promise.all([api.detalladoPrestamos(), api.tasasPrestamo(), api.interesesPendientesPorSocio()]),
    [],
  );
  const [busqueda, setBusqueda] = useState("");
  const [verPagados, setVerPagados] = useState(false);
  const [recibo, setRecibo] = useState<LiquidacionPrestamosSocio | null>(null);

  const todas = useMemo(() => {
    if (!datos.data) return [];
    const [prestamos, tasas, registrados] = datos.data;
    return liquidarPrestamos(prestamos, tasas, registrados);
  }, [datos.data]);
  const conDeuda = todas.filter((f) => f.totalDebe > 0);
  const base = verPagados ? todas : conDeuda;
  const q = busqueda.trim().toLowerCase();
  const filas = q ? base.filter((f) => f.socio.toLowerCase().includes(q)) : base;
  const t = totalesLiquidacionPrestamos(filas);

  return (
    <InformeLayout
      titulo="Liquidación de préstamos"
      descripcion="Cuánto debe cada socio de sus préstamos: lo prestado menos lo abonado a capital, más los intereses que se causaron y no ha pagado. Clic en un socio para ver e imprimir su recibo."
      Icon={ReceiptText}
      horizontal
      cargando={datos.loading}
      error={datos.error}
      listo={!!datos.data}
      onActualizar={datos.reload}
      resumen={[
        { label: "Socios que deben", valor: String(conDeuda.length) },
        { label: "Capital por cobrar", valor: formatCOPCompacto(t.saldo) },
        { label: "Intereses por cobrar", valor: formatCOPCompacto(t.interesesDebe), tono: t.interesesDebe > 0 ? "alerta" : "bueno" },
        { label: "Total que deben", valor: formatCOPCompacto(t.totalDebe) },
      ]}
      acciones={
        <div className="flex flex-wrap items-center gap-2" data-print="hide">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-[var(--color-muted)]" />
            <Input placeholder="Buscar socio…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="h-9 w-48 pl-8" />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
            <input type="checkbox" checked={verPagados} onChange={(e) => setVerPagados(e.target.checked)} />
            Ver también los que ya pagaron ({todas.length - conDeuda.length})
          </label>
        </div>
      }
      excel={() => [
        {
          nombre: "Por socio",
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            { titulo: "Préstamos", tipo: "numero" },
            { titulo: "Prestado", tipo: "moneda" },
            { titulo: "Abonado a capital", tipo: "moneda" },
            { titulo: "Debe capital", tipo: "moneda" },
            { titulo: "Intereses causados", tipo: "moneda" },
            { titulo: "Intereses pagados", tipo: "moneda" },
            { titulo: "Intereses adeudados", tipo: "moneda" },
            { titulo: "Total que debe", tipo: "moneda" },
          ],
          filas: filas.map((f) => [f.socio, f.prestamos.length, f.prestado, f.abonado, f.saldo, f.causados, f.pagados, f.interesesDebe, f.totalDebe]),
          totales: ["Total", t.prestamos, t.prestado, t.abonado, t.saldo, t.causados, t.pagados, t.interesesDebe, t.totalDebe],
        },
        {
          nombre: "Por préstamo",
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            { titulo: "Préstamo", tipo: "numero" },
            { titulo: "Desembolso", tipo: "fecha" },
            { titulo: "Tasa", tipo: "numero" },
            { titulo: "Prestado", tipo: "moneda" },
            { titulo: "Abonado a capital", tipo: "moneda" },
            { titulo: "Debe capital", tipo: "moneda" },
            { titulo: "Intereses causados", tipo: "moneda" },
            { titulo: "Intereses pagados", tipo: "moneda" },
            { titulo: "Intereses adeudados (− a favor)", tipo: "moneda" },
          ],
          filas: filas.flatMap((f) =>
            f.prestamos.map((p) => [f.socio, p.prestamo_id, p.fecha, p.tasa, p.prestado, p.abonado, p.saldo, p.causados, p.pagados, p.diferencia]),
          ),
        },
      ]}
    >
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Socio</TableHead>
              <TableHead className="text-center">Préstamos</TableHead>
              <TableHead className="text-right">Prestado</TableHead>
              <TableHead className="text-right">Abonado</TableHead>
              <TableHead className="text-right">Debe capital</TableHead>
              <TableHead className="text-right">Int. pagados</TableHead>
              <TableHead className="text-right">Int. adeudados</TableHead>
              <TableHead className="text-right">Total que debe</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((f) => (
              <TableRow key={f.socio_id}>
                <TableCell className="text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setRecibo(f)}
                    title={`Recibo de préstamos de ${f.socio}`}
                    className="inline-flex items-center gap-1 text-left hover:text-[var(--color-primary)] hover:underline"
                  >
                    <ReceiptText className="size-3 shrink-0 text-[var(--color-muted)]" data-print="hide" />
                    {f.socio}
                  </button>
                  {f.responsable && <div className="text-[10px] text-[var(--color-muted)]">Referido de {f.responsable}</div>}
                </TableCell>
                <TableCell className="text-center text-xs">{f.prestamos.length}</TableCell>
                <TableCell className={num}>{formatCOP(f.prestado)}</TableCell>
                <TableCell className={`${num} text-[var(--color-primary)]`}>{formatCOP(f.abonado)}</TableCell>
                <TableCell className={num}>{formatCOP(f.saldo)}</TableCell>
                <TableCell className={`${num} text-[var(--color-success)]`}>{formatCOP(f.pagados)}</TableCell>
                <TableCell
                  className={`${num} ${f.interesesDebe > 0 ? "text-[var(--color-destructive)]" : "text-[var(--color-muted)]"}`}
                  title={`Causados ${formatCOP(f.causados)} − pagados ${formatCOP(f.pagados)}`}
                >
                  {f.interesesDebe > 0 ? formatCOP(f.interesesDebe) : f.interesesAFavor > 0 ? `A favor ${formatCOP(f.interesesAFavor)}` : "Al día"}
                </TableCell>
                <TableCell className={`${num} text-sm font-semibold ${f.totalDebe > 0 ? "text-[var(--color-warning)]" : "text-[var(--color-success)]"}`}>
                  {f.totalDebe > 0 ? formatCOP(f.totalDebe) : "Paz y salvo"}
                </TableCell>
              </TableRow>
            ))}
            {filas.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-6 text-center text-sm text-[var(--color-muted)]">
                  {q ? "Ningún socio coincide con la búsqueda." : "Nadie debe préstamos."}
                </TableCell>
              </TableRow>
            )}
            <TableRow data-total className="bg-[var(--color-background)] font-semibold hover:bg-[var(--color-background)]">
              <TableCell>Total</TableCell>
              <TableCell className="text-center text-xs">{t.prestamos}</TableCell>
              <TableCell className={num}>{formatCOP(t.prestado)}</TableCell>
              <TableCell className={num}>{formatCOP(t.abonado)}</TableCell>
              <TableCell className={num}>{formatCOP(t.saldo)}</TableCell>
              <TableCell className={num}>{formatCOP(t.pagados)}</TableCell>
              <TableCell className={num}>{formatCOP(t.interesesDebe)}</TableCell>
              <TableCell className={`${num} text-sm`}>{formatCOP(t.totalDebe)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <p className="text-[11px] text-[var(--color-muted)]">
        Intereses adeudados = intereses causados (corte cada mes el día del desembolso, sobre el saldo de capital) menos los pagados. Los
        préstamos escondidos no salen aquí.
      </p>
      <ReciboPrestamosModal fila={recibo} onClose={() => setRecibo(null)} />
    </InformeLayout>
  );
}
