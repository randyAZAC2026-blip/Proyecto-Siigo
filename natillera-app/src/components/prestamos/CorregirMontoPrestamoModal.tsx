import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CircleCheck, PencilLine } from "lucide-react";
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
import { api, type ResultadoCorregirPrestamo } from "@/lib/dashboard/api";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";

export interface PrestamoACorregir {
  prestamo_id: number;
  socio: string;
  monto_prestado: number;
  /** Capital ya abonado: el préstamo no puede quedar por menos. */
  abonado: number;
  fecha_desembolso: string | null;
}

/**
 * Corrige el valor de un préstamo mal digitado: cambia lo prestado, recalcula
 * lo que debe y deja constancia. Si el préstamo está unido a una salida del
 * banco, la base no deja (se corrige desde Banco).
 */
export function CorregirMontoPrestamoModal({
  prestamo,
  onClose,
  onHecho,
}: {
  prestamo: PrestamoACorregir | null;
  onClose: () => void;
  onHecho: () => void;
}) {
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<ResultadoCorregirPrestamo | null>(null);

  useEffect(() => {
    setMonto("");
    setMotivo("");
    setError(null);
    setHecho(null);
  }, [prestamo?.prestamo_id]);

  if (!prestamo) return null;
  const nuevo = parseCOP(monto);
  const debeNuevo = Math.max(0, nuevo - prestamo.abonado);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!prestamo) return;
    if (nuevo <= 0) return setError("Escribe el valor correcto del préstamo.");
    if (nuevo === prestamo.monto_prestado) return setError("Ese ya es el valor del préstamo.");
    if (nuevo < prestamo.abonado) return setError(`Ya abonó ${formatCOP(prestamo.abonado)} a capital: no puede quedar por menos.`);
    setOcupado(true);
    setError(null);
    try {
      setHecho(await api.corregirMontoPrestamo(prestamo.prestamo_id, nuevo, motivo));
      onHecho();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PencilLine className="size-5 text-[var(--color-primary)]" />
            Corregir préstamo #{prestamo.prestamo_id}
          </DialogTitle>
          <DialogDescription>
            {prestamo.socio} · {prestamo.fecha_desembolso ? formatFechaCorta(prestamo.fecha_desembolso) : "sin fecha"} ·
            registrado por {formatCOP(prestamo.monto_prestado)}
          </DialogDescription>
        </DialogHeader>

        {hecho ? (
          <p className="flex items-start gap-2 rounded-md bg-[var(--color-success)]/10 p-3 text-sm">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-[var(--color-success)]" />
            <span>
              Listo: el préstamo #{hecho.prestamo_id} quedó por <strong>{formatCOP(hecho.monto_despues)}</strong> (antes{" "}
              {formatCOP(hecho.monto_antes)}). Debe hoy {formatCOP(hecho.saldo)}.
            </span>
          </p>
        ) : (
          <form id="corregir-prestamo" onSubmit={guardar} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="cp-monto">Valor correcto del préstamo</Label>
              <Input
                id="cp-monto"
                inputMode="numeric"
                className="tabular-nums"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder={formatCOP(prestamo.monto_prestado)}
                autoFocus
              />
              {nuevo > 0 && (
                <p className="text-xs text-[var(--color-muted)]">
                  {prestamo.abonado > 0 ? `Abonado a capital ${formatCOP(prestamo.abonado)} · ` : ""}
                  quedaría debiendo <strong className="tabular-nums">{formatCOP(debeNuevo)}</strong>
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-motivo">Motivo (opcional)</Label>
              <Input id="cp-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: se digitó mal el valor" />
            </div>
          </form>
        )}

        {error && (
          <p className="flex items-start gap-1.5 text-sm text-[var(--color-destructive)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {hecho ? "Cerrar" : "Cancelar"}
          </Button>
          {!hecho && (
            <Button type="submit" form="corregir-prestamo" disabled={ocupado || nuevo <= 0}>
              Guardar corrección
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
