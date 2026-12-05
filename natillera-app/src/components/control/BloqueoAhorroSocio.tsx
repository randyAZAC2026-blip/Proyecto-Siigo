import { useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/dashboard/api";
import { formatCOP } from "@/lib/natillera/format";

/**
 * Bloquear (o desbloquear) todo el ahorro de un socio, p. ej. uno que se
 * retiró: sus pagos siguen ahí pero no suman en ninguna parte.
 */
export function BloqueoAhorroSocio({
  socio,
  ahorroQueSuma,
  bloqueado,
  onCambio,
}: {
  socio: { id: number; nombre: string };
  /** Ahorro del socio que hoy suma. */
  ahorroQueSuma: number;
  /** Ahorro del socio ya bloqueado. */
  bloqueado: { pagos: number; valor: number };
  onCambio: () => void;
}) {
  const [confirmar, setConfirmar] = useState<"bloquear" | "desbloquear" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function aplicar(bloquear: boolean) {
    setOcupado(true);
    setError(null);
    try {
      await api.bloquearAhorro(socio.id, null, bloquear);
      setConfirmar(null);
      onCambio();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  if (ahorroQueSuma <= 0 && bloqueado.pagos === 0) return null;

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-[var(--color-border)] p-3 text-xs">
      <p className="font-medium text-[var(--color-text)]">Todo el ahorro de {socio.nombre}</p>
      <p className="text-[var(--color-muted)]">
        Suma {formatCOP(ahorroQueSuma)}
        {bloqueado.pagos > 0 && ` · bloqueado ${formatCOP(bloqueado.valor)} en ${bloqueado.pagos} pago(s)`}. Bloquear
        deja los pagos a la vista pero sin sumar en ninguna parte (ahorro, liquidación, panel).
      </p>

      {confirmar ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[var(--color-warning)]/10 p-2">
          <span>
            {confirmar === "bloquear"
              ? `¿Bloquear todo su ahorro (${formatCOP(ahorroQueSuma)})? Dejará de sumar.`
              : `¿Desbloquear ${bloqueado.pagos} pago(s) (${formatCOP(bloqueado.valor)})? Volverán a sumar.`}
          </span>
          <span className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setConfirmar(null)} disabled={ocupado}>
              No
            </Button>
            <Button size="sm" onClick={() => aplicar(confirmar === "bloquear")} disabled={ocupado}>
              {ocupado ? "Guardando…" : "Sí"}
            </Button>
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {ahorroQueSuma > 0 && (
            <Button variant="outline" size="sm" onClick={() => setConfirmar("bloquear")}>
              <Lock className="size-4" /> Bloquear todo su ahorro
            </Button>
          )}
          {bloqueado.pagos > 0 && (
            <Button variant="outline" size="sm" onClick={() => setConfirmar("desbloquear")}>
              <LockOpen className="size-4" /> Desbloquear todo
            </Button>
          )}
        </div>
      )}
      {error && <p className="text-[var(--color-destructive)]">{error}</p>}
    </div>
  );
}
