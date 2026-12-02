import { useEffect, useState } from "react";
import { AlertCircle, Trash2, UserMinus, UserCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, type HistorialRegistrado, type Socio } from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Quitar un socio que ya no va. Si no tiene nada registrado se borra de la
 * base. Si tiene pagos, préstamos o boletas, borrarlo haría desaparecer esa
 * plata de los totales y del banco: en ese caso solo se puede retirar (queda
 * oculto de las listas y conserva su historial) o reactivar.
 */
export function QuitarSocioModal({
  socio,
  onClose,
  onHecho,
}: {
  socio: Socio | null;
  onClose: () => void;
  onHecho: () => void;
}) {
  const [historial, setHistorial] = useState<HistorialRegistrado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setHistorial(null);
    setError(null);
    if (!socio) return;
    let vigente = true;
    api
      .historialRegistrado(socio.id)
      .then((h) => vigente && setHistorial(h))
      .catch((e: unknown) => vigente && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      vigente = false;
    };
  }, [socio]);

  if (!socio) return null;
  const tiene = historial
    ? [
        historial.pagos && `${historial.pagos} pagos`,
        historial.prestamos && `${historial.prestamos} préstamos`,
        historial.boletas && `${historial.boletas} boletas`,
        historial.auditoria && `${historial.auditoria} registros en el historial`,
        historial.referidos && `${historial.referidos} referidos a su cargo`,
      ].filter((x): x is string => !!x)
    : [];
  const sePuedeBorrar = !!historial && tiene.length === 0;
  const retirado = socio.estado === "inactivo";

  async function ejecutar(accion: () => Promise<unknown>) {
    setEnviando(true);
    setError(null);
    try {
      await accion();
      onHecho();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Quitar a {socio.nombre}</DialogTitle>
          <DialogDescription>
            #{socio.id} · aportado {formatCOP(socio.total_aportado)}
            {socio.saldo_prestamos > 0 && ` · debe ${formatCOP(socio.saldo_prestamos)}`}
            {retirado && " · retirado"}
          </DialogDescription>
        </DialogHeader>

        {!historial && !error && <p className="text-sm text-[var(--color-muted)]">Revisando lo que tiene registrado…</p>}

        {sePuedeBorrar && (
          <p className="text-sm">
            No tiene pagos, préstamos ni boletas: se puede <span className="font-semibold">borrar del todo</span>.
            {historial!.banco > 0 &&
              ` Sus ${historial!.banco} movimientos del banco quedan sin socio asignado (no se borran).`}{" "}
            Esto no se puede deshacer.
          </p>
        )}

        {historial && !sePuedeBorrar && (
          <div className="space-y-2 text-sm">
            <p>
              <span className="font-semibold">No se puede borrar:</span> tiene {tiene.join(", ")}. Borrarlo haría
              desaparecer esa plata de los totales, las matrices y el banco.
            </p>
            <p className="text-[var(--color-muted)]">
              {retirado
                ? "Ya está retirado: no aparece al registrar pagos ni en el estado de cuenta. Puedes reactivarlo."
                : "Puedes retirarlo: deja de aparecer al registrar pagos y en el estado de cuenta, y su historial y lo que pagó se conservan."}
            </p>
          </div>
        )}

        {error && (
          <p className="flex items-start gap-2 text-sm text-[var(--color-destructive)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={enviando}>
            Cancelar
          </Button>
          {sePuedeBorrar && (
            <Button
              variant="destructive"
              disabled={enviando}
              onClick={() => ejecutar(() => api.eliminarSocio(socio.id))}
            >
              <Trash2 />
              Borrar socio
            </Button>
          )}
          {historial && !sePuedeBorrar && (
            <Button
              disabled={enviando}
              onClick={() => ejecutar(() => api.cambiarEstadoSocio(socio.id, retirado ? "activo" : "inactivo"))}
            >
              {retirado ? <UserCheck /> : <UserMinus />}
              {retirado ? "Reactivar" : "Retirar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
