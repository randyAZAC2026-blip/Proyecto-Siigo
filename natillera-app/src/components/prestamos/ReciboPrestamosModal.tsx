import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type { LiquidacionPrestamosSocio } from "@/lib/natillera/liquidacionPrestamos";

const th = "px-2 py-1.5 text-right text-[11px] font-medium text-[var(--color-muted)]";
const thIzq = "px-2 py-1.5 text-left text-[11px] font-medium text-[var(--color-muted)]";
const td = "px-2 py-1 text-right tabular-nums";
const pct = (t: number) => `${(t * 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })}%`;

function Renglon({ etiqueta, valor, signo, fuerte }: { etiqueta: string; valor: number; signo?: "+" | "−"; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1 ${fuerte ? "border-t border-[var(--color-text)] pt-2 font-bold" : ""}`}>
      <span>
        {signo && <span className="mr-1 text-[var(--color-muted)]">{signo}</span>}
        {etiqueta}
      </span>
      <span className="tabular-nums">{formatCOP(valor)}</span>
    </div>
  );
}

/**
 * Recibo de liquidación de préstamos de un socio: cada préstamo con lo
 * prestado, abonado, lo que debe de capital, los intereses causados, pagados y
 * adeudados; al final cuánto debe en total. Se puede imprimir o guardar en PDF.
 */
export function ReciboPrestamosModal({ fila, onClose }: { fila: LiquidacionPrestamosSocio | null; onClose: () => void }) {
  // Al imprimir solo sale el recibo (no la página de atrás).
  useEffect(() => {
    const quitar = () => document.documentElement.classList.remove("imprimir-recibo");
    window.addEventListener("afterprint", quitar);
    return () => {
      window.removeEventListener("afterprint", quitar);
      quitar();
    };
  }, []);
  if (!fila) return null;
  const imprimir = () => {
    document.documentElement.classList.add("imprimir-recibo");
    window.print();
  };
  const hoy = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-recibo className="max-h-[94svh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <p className="text-[10px] uppercase tracking-widest text-[var(--color-primary)]">Natillera · Liquidación de préstamos</p>
          <DialogTitle className="text-xl">{fila.socio}</DialogTitle>
          <DialogDescription>
            Socio #{fila.socio_id}
            {fila.responsable ? ` · referido de ${fila.responsable}` : ""} · Corte al {formatFechaCorta(hoy)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-sm">
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Préstamos</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-border)]">
                    <th className={thIzq}>Préstamo</th>
                    <th className={th}>Tasa</th>
                    <th className={th}>Prestado</th>
                    <th className={th}>Abonado</th>
                    <th className={th}>Debe capital</th>
                    <th className={th}>Int. causados</th>
                    <th className={th}>Int. pagados</th>
                    <th className={th}>Int. adeudados</th>
                  </tr>
                </thead>
                <tbody>
                  {fila.prestamos.map((p) => (
                    <tr key={p.prestamo_id} className="border-t border-[var(--color-border)]">
                      <td className="px-2 py-1">
                        #{p.prestamo_id} · {p.fecha ? formatFechaCorta(p.fecha) : "sin fecha"}
                      </td>
                      <td className={td}>{pct(p.tasa)}</td>
                      <td className={td}>{formatCOP(p.prestado)}</td>
                      <td className={td}>{formatCOP(p.abonado)}</td>
                      <td className={`${td} font-semibold`}>{p.saldo ? formatCOP(p.saldo) : "Pagado"}</td>
                      <td className={td}>{formatCOP(p.causados)}</td>
                      <td className={td}>{formatCOP(p.pagados)}</td>
                      <td className={`${td} ${p.diferencia > 0 ? "font-semibold text-[var(--color-destructive)]" : "text-[var(--color-success)]"}`}>
                        {p.diferencia > 0 ? formatCOP(p.diferencia) : p.diferencia < 0 ? `A favor ${formatCOP(-p.diferencia)}` : "Al día"}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--color-background)] font-semibold" data-total>
                    <td className="px-2 py-1">Total</td>
                    <td />
                    <td className={td}>{formatCOP(fila.prestado)}</td>
                    <td className={td}>{formatCOP(fila.abonado)}</td>
                    <td className={td}>{formatCOP(fila.saldo)}</td>
                    <td className={td}>{formatCOP(fila.causados)}</td>
                    <td className={td}>{formatCOP(fila.pagados)}</td>
                    <td className={td}>{formatCOP(fila.interesesDebe)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="ml-auto max-w-sm rounded-[var(--radius-card)] border border-[var(--color-border)] p-3">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Liquidación</h3>
            <Renglon etiqueta="Prestado" valor={fila.prestado} />
            <Renglon etiqueta="Abonado a capital" valor={fila.abonado} signo="−" />
            <Renglon etiqueta="Debe de capital" valor={fila.saldo} fuerte />
            <Renglon etiqueta="Intereses causados" valor={fila.causados} />
            <Renglon etiqueta="Intereses pagados" valor={fila.pagados} signo="−" />
            {fila.interesesAFavor > 0 ? (
              <Renglon etiqueta="Intereses pagados de más (a favor)" valor={fila.interesesAFavor} fuerte />
            ) : (
              <Renglon etiqueta="Debe de intereses" valor={fila.interesesDebe} fuerte />
            )}
            <div
              className={`mt-2 flex justify-between gap-4 rounded-md px-2 py-2 text-base font-bold ${
                fila.totalDebe > 0
                  ? "bg-[var(--color-destructive)]/10 text-[var(--color-destructive)]"
                  : "bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
              }`}
            >
              <span>{fila.totalDebe > 0 ? "Total que debe" : "Está a paz y salvo"}</span>
              <span className="tabular-nums">{formatCOP(fila.totalDebe)}</span>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-[var(--color-muted)]">
            <div className="border-t border-[var(--color-text)] pt-1">Tesorería</div>
            <div className="border-t border-[var(--color-text)] pt-1">Recibí conforme · {fila.socio}</div>
          </div>
          <p className="text-[10px] text-[var(--color-muted)]">
            Intereses: corte cada mes el día del desembolso; el del primer mes se descuenta al prestar y desde el segundo se cobra
            sobre el saldo de capital de ese corte.
            {fila.registrados > 0 &&
              ` En Control de pagos hay ${formatCOP(fila.registrados)} de intereses pendientes registrados (son los que se descuentan en la liquidación general).`}
          </p>

          <div className="flex justify-end gap-2" data-print="hide">
            <Button variant="outline" onClick={onClose}>
              Cerrar
            </Button>
            <Button onClick={imprimir}>
              <Printer className="size-4" /> Imprimir / PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
