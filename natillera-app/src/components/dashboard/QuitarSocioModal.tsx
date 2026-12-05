import { useEffect, useState } from "react";
import { AlertCircle, CircleCheck, Trash2, UserMinus, UserCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, type AhorroSocio, type HistorialRegistrado, type Socio } from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Quitar un socio que ya no va.
 *  · Sin nada registrado: se borra de la base.
 *  · Con historial: se retira. Al retirarlo se borran sus pagos de ahorro (su
 *    ahorro queda en $0); rifa, actividades, intereses y préstamos se
 *    conservan. Un retirado al que aún le quede ahorro se puede poner en cero.
 */
export function QuitarSocioModal({
  socio,
  onClose,
  onHecho,
  conservarAhorro = false,
}: {
  socio: Socio | null;
  onClose: () => void;
  onHecho: () => void;
  /** Retirar sin borrar nada (solo deja de aparecer); se puede reactivar. */
  conservarAhorro?: boolean;
}) {
  const [historial, setHistorial] = useState<HistorialRegistrado | null>(null);
  const [ahorro, setAhorro] = useState<AhorroSocio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setHistorial(null);
    setAhorro(null);
    setError(null);
    setHecho(null);
    if (!socio) return;
    let vigente = true;
    Promise.all([api.historialRegistrado(socio.id), api.ahorroDeSocio(socio.id)])
      .then(([h, a]) => {
        if (!vigente) return;
        setHistorial(h);
        setAhorro(a);
      })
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
  const listo = !!historial && !!ahorro;
  const sePuedeBorrar = listo && tiene.length === 0;
  const retirado = socio.estado === "inactivo";
  const conAhorro = (ahorro?.pagos ?? 0) > 0;

  async function ejecutar(accion: () => Promise<string>) {
    setEnviando(true);
    setError(null);
    try {
      setHecho(await accion());
      onHecho();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  const avisoAhorro = conservarAhorro ? (
    <p className="rounded-md border border-[var(--color-border)] bg-[var(--color-background)] p-2">
      No se borra nada: sus pagos y préstamos quedan como están y se puede reactivar.
      {conAhorro && ` Su ahorro (${formatCOP(socio?.ahorro ?? 0)}) sigue sumando; si se le devolvió, bloquéalo desde su celda de ahorro.`}
      {(socio?.saldo_prestamos ?? 0) > 0 && ` Aún debe ${formatCOP(socio!.saldo_prestamos)} en préstamos.`}
    </p>
  ) : ahorro && conAhorro && (
    <p className="rounded-md border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-2">
      Se borran sus <span className="font-semibold">{ahorro.pagos} pagos de ahorro ({formatCOP(ahorro.valor)})</span>:
      su ahorro queda en $0.
      {ahorro.conBanco > 0 &&
        ` ${ahorro.conBanco} de esos pagos estaban unidos al banco: esos movimientos vuelven a quedar pendientes (o parciales) en Banco.`}{" "}
      Rifa, actividades, intereses y préstamos se conservan. No se puede deshacer.
    </p>
  );

  function retirar() {
    if (conservarAhorro) {
      if (!confirm(`¿Retirar a ${socio!.nombre}? No se borra nada; deja de aparecer y se puede reactivar.`)) return;
      void ejecutar(async () => {
        await api.cambiarEstadoSocio(socio!.id, "inactivo");
        return "Socio retirado: ya no aparece en Control de pagos. Sus pagos no se tocaron.";
      });
      return;
    }
    const texto = retirado
      ? `¿Poner en cero el ahorro de ${socio!.nombre}? Se borran ${ahorro!.pagos} pagos (${formatCOP(ahorro!.valor)}).`
      : `¿Retirar a ${socio!.nombre}?${conAhorro ? ` Se borran ${ahorro!.pagos} pagos de ahorro (${formatCOP(ahorro!.valor)}).` : ""}`;
    if (!confirm(texto)) return;
    void ejecutar(async () => {
      const r = await api.retirarSocio(socio!.id);
      const pendientes = r.extractos_pendientes.length;
      return (
        `${retirado ? "Ahorro puesto en cero" : "Socio retirado"}: se borraron ${r.pagos_borrados} pagos de ahorro (${formatCOP(r.valor_borrado)}).` +
        (pendientes > 0 ? ` ${pendientes} movimientos del banco quedaron pendientes por conciliar.` : "")
      );
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Quitar a {socio.nombre}</DialogTitle>
          <DialogDescription>
            #{socio.id} · ahorro {formatCOP(socio.ahorro)} · aportado {formatCOP(socio.total_aportado)}
            {socio.saldo_prestamos > 0 && ` · debe ${formatCOP(socio.saldo_prestamos)}`}
            {retirado && " · retirado"}
          </DialogDescription>
        </DialogHeader>

        {hecho ? (
          <p className="flex items-start gap-2 text-sm text-[var(--color-success)]">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            {hecho}
          </p>
        ) : (
          <>
            {!listo && !error && (
              <p className="text-sm text-[var(--color-muted)]">Revisando lo que tiene registrado…</p>
            )}

            {sePuedeBorrar && (
              <p className="text-sm">
                {retirado ? "Está retirado y no" : "No"} tiene pagos, préstamos ni boletas: se puede{" "}
                {retirado && "reactivar o "}
                <span className="font-semibold">borrar del todo</span>.
                {historial!.banco > 0 &&
                  ` Sus ${historial!.banco} movimientos del banco quedan sin socio asignado (no se borran).`}{" "}
                Borrar no se puede deshacer.
              </p>
            )}

            {listo && !sePuedeBorrar && (
              <div className="space-y-2 text-sm">
                <p>
                  <span className="font-semibold">No se puede borrar del todo:</span> tiene {tiene.join(", ")}.
                </p>
                {retirado ? (
                  conAhorro && !conservarAhorro ? (
                    <>
                      <p className="text-[var(--color-muted)]">Ya está retirado, pero todavía le queda ahorro: puedes reactivarlo o poner su ahorro en cero.</p>
                      {avisoAhorro}
                    </>
                  ) : (
                    <p className="text-[var(--color-muted)]">
                      {conservarAhorro
                        ? "Ya está retirado. Puedes reactivarlo."
                        : "Ya está retirado y su ahorro está en $0. Puedes reactivarlo (el ahorro borrado no vuelve)."}
                    </p>
                  )
                ) : (
                  <>
                    <p className="text-[var(--color-muted)]">
                      Al retirarlo deja de aparecer al registrar pagos y en el estado de cuenta.
                    </p>
                    {avisoAhorro}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {error && (
          <p className="flex items-start gap-2 text-sm text-[var(--color-destructive)]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={enviando}>
            {hecho ? "Cerrar" : "Cancelar"}
          </Button>
          {!hecho && sePuedeBorrar && (
            <Button
              variant="destructive"
              disabled={enviando}
              onClick={() =>
                ejecutar(async () => {
                  await api.eliminarSocio(socio.id);
                  return "Socio borrado.";
                })
              }
            >
              <Trash2 />
              Borrar socio
            </Button>
          )}
          {!hecho && listo && !sePuedeBorrar && (!retirado || (conAhorro && !conservarAhorro)) && (
            <Button variant="destructive" disabled={enviando} onClick={retirar}>
              <UserMinus />
              {retirado ? "Poner ahorro en cero" : "Retirar"}
            </Button>
          )}
          {/* Un retirado siempre se puede reactivar (tenga o no historial o ahorro). */}
          {!hecho && listo && retirado && (
            <Button
              disabled={enviando}
              onClick={() =>
                ejecutar(async () => {
                  await api.cambiarEstadoSocio(socio.id, "activo");
                  return "Socio reactivado: vuelve a aparecer en Control de pagos, Préstamos y Liquidación, y ya cuenta para la administración y los gastos bancarios.";
                })
              }
            >
              <UserCheck />
              Reactivar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
