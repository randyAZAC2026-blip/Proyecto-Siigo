import { useState } from "react";
import { AlertCircle, CircleCheck, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type ResultadoEliminarPagoPrestamo } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";

export interface PagoPrestamoAEliminar {
  transaccion_id: number;
  /** Préstamo desde el que se pidió (el pago puede haber abonado a otros). */
  prestamo_id?: number;
  fecha: string | null;
  /** Valor del pago (capital + intereses de esta fila, o el total del pago). */
  valor: number;
  tipo: "abono" | "intereses";
  con_banco: boolean;
  socio?: string;
}

/**
 * Confirma y elimina un abono o pago de intereses falso o mal registrado:
 * se borra el pago completo, se recalcula el saldo del préstamo y, si estaba
 * unido al banco, ese movimiento vuelve a quedar pendiente.
 */
export function EliminarPagoPrestamoModal({
  pago,
  onClose,
  onHecho,
}: {
  pago: PagoPrestamoAEliminar | null;
  onClose: () => void;
  onHecho: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<ResultadoEliminarPagoPrestamo | null>(null);

  if (!pago) return null;
  const que = pago.tipo === "abono" ? "abono a capital" : "pago de intereses";

  async function eliminar() {
    if (!pago) return;
    setEnviando(true);
    setError(null);
    try {
      setHecho(await api.eliminarPagoPrestamo(pago.transaccion_id, motivo));
      onHecho();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  function cerrar() {
    setMotivo("");
    setError(null);
    setHecho(null);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="size-5 text-[var(--color-destructive)]" />
            Eliminar {que}
          </DialogTitle>
          <DialogDescription>
            {pago.socio ? `${pago.socio} · ` : ""}
            {formatCOP(pago.valor)} · {pago.fecha ? formatFechaCorta(pago.fecha) : "sin fecha"}
            {pago.prestamo_id ? ` · préstamo #${pago.prestamo_id}` : ""}
          </DialogDescription>
        </DialogHeader>

        {hecho ? (
          <div className="space-y-2 text-sm">
            <p className="flex items-start gap-2 text-[var(--color-success)]">
              <CircleCheck className="mt-0.5 size-4 shrink-0" />
              Pago eliminado ({formatCOP(hecho.valor)}).
            </p>
            <ul className="space-y-0.5 text-xs">
              {hecho.prestamos_despues.map((d) => {
                const a = hecho.prestamos_antes.find((x) => x.id === d.id);
                return (
                  <li key={d.id}>
                    Préstamo #{d.id}: debe {formatCOP(a?.saldo ?? 0)} → <strong>{formatCOP(d.saldo)}</strong>
                    {a && a.estado !== d.estado && ` (${a.estado} → ${d.estado})`}
                  </li>
                );
              })}
            </ul>
            {hecho.extractos.length > 0 && (
              <p className="text-xs text-[var(--color-muted)]">
                El movimiento del banco quedó pendiente otra vez: desglósalo de nuevo en Banco si ese dinero sí entró.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--color-muted)]">
              <li>Se borra el pago completo; si también abonó a otro préstamo, se quita de allá.</li>
              <li>El saldo del préstamo se recalcula: lo que debe sube {pago.tipo === "abono" ? "en lo abonado" : "(los intereses vuelven a quedar pendientes)"}.</li>
              {pago.con_banco && (
                <li className="text-[var(--color-warning)]">
                  Está unido a un movimiento del banco: ese movimiento vuelve a quedar pendiente por desglosar.
                </li>
              )}
              <li>Queda constancia en el historial. No se puede deshacer.</li>
            </ul>
            <div className="space-y-1.5">
              <Label htmlFor="motivo-eliminar">Motivo</Label>
              <Input
                id="motivo-eliminar"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej: abono falso, no entró la plata"
              />
            </div>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 text-sm text-[var(--color-destructive)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={cerrar} disabled={enviando}>
            {hecho ? "Cerrar" : "Cancelar"}
          </Button>
          {!hecho && (
            <Button variant="destructive" onClick={eliminar} disabled={enviando}>
              <Trash2 />
              {enviando ? "Eliminando…" : "Eliminar pago"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
