import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";
import type { EstadoSocio2027, Reglas2027 } from "@/modulos2027/api2027";
import {
  aplicarMovimiento,
  type Movimiento2027,
} from "@/modulos2027/banco2027";
import {
  repartoSugerido,
  type Sugerencia,
} from "@/modulos2027/sugerencias2027";

/**
 * Al hacer clic en un monto del banco: sugiere el socio por la cuenta de
 * origen y propone cuánto es ahorro y cuánto rifa. No registra nada hasta
 * que la administración confirma.
 */
export function AplicarMovimiento2027({
  movimiento: m,
  sugerencias,
  socios,
  reglas,
  onCerrar,
  onListo,
}: {
  movimiento: Movimiento2027;
  sugerencias: Sugerencia[];
  socios: EstadoSocio2027[];
  reglas: Reglas2027;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const restante = m.monto - m.aplicado;
  const propuesta = repartoSugerido(
    restante,
    reglas.rifa_mensual,
    reglas.cuota_ahorro_multiplo,
  );
  const primera = sugerencias.find((s) => s.inscrito);
  // Al abrir, el foco pasa al panel (Escape lo cierra).
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  const [socio, setSocio] = useState(primera ? String(primera.socio_id) : "");
  const [ahorro, setAhorro] = useState(
    propuesta.ahorro ? formatCOP(propuesta.ahorro) : "",
  );
  const [rifa, setRifa] = useState(
    propuesta.rifa ? formatCOP(propuesta.rifa) : "",
  );
  const [notas, setNotas] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vAhorro = parseCOP(ahorro);
  const vRifa = parseCOP(rifa);
  const suma = vAhorro + vRifa;
  const activos = socios.filter((s) => s.estado === "activa");
  const elegido = activos.find((s) => String(s.socio_id) === socio);

  async function registrar() {
    if (!elegido) return;
    setOcupado(true);
    setError(null);
    try {
      await aplicarMovimiento({
        movimiento: m,
        socioId: elegido.socio_id,
        ahorro: vAhorro,
        rifa: vRifa,
        notas,
      });
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  const campo =
    "h-11 w-full rounded-[var(--radius-default)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-base sm:h-9 sm:text-sm";
  return (
    <section
      aria-label="Aplicar movimiento"
      tabIndex={-1}
      ref={panel}
      onKeyDown={(e) => e.key === "Escape" && onCerrar()}
      className="space-y-3 rounded-[var(--radius-card)] outline-none border-2 border-[var(--color-primary)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-[var(--color-muted)]">
            {formatFechaCorta(m.fecha)} · cuenta {m.dependencia ?? "sin dato"}
          </p>
          <p className="text-lg font-semibold tabular-nums">
            {formatCOP(m.monto)}
          </p>
          <p className="line-clamp-2 break-words text-xs text-[var(--color-muted)]">
            {m.descripcion ?? "Sin descripción"}
            {m.aplicado > 0 &&
              ` · ya aplicado ${formatCOP(m.aplicado)}, queda ${formatCOP(restante)}`}
          </p>
        </div>
        <button
          onClick={onCerrar}
          aria-label="Cerrar"
          className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-default)] hover:bg-[var(--color-background)]"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium">Sugerido por la cuenta de origen</p>
        {sugerencias.length === 0 ? (
          <p className="text-xs text-[var(--color-muted)]">
            Esta cuenta no se conoce todavía. Elige el socio abajo: la app la
            aprende para la próxima.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {sugerencias.map((s) => (
              <button
                key={s.socio_id}
                type="button"
                disabled={!s.inscrito}
                onClick={() => setSocio(String(s.socio_id))}
                title={s.inscrito ? undefined : "No está inscrito en 2027"}
                className={`min-h-11 rounded-full border px-3 py-1 text-left text-xs disabled:opacity-50 sm:min-h-0 ${
                  socio === String(s.socio_id)
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 font-semibold"
                    : "border-[var(--color-border)]"
                }`}
              >
                {s.nombre} · {s.veces} {s.veces === 1 ? "vez" : "veces"}
                {s.monto_tipico ? ` · suele ${formatCOP(s.monto_tipico)}` : ""}
                {s.montoCoincide && " · monto coincide"}
                {!s.inscrito && " · no inscrito"}
              </button>
            ))}
          </div>
        )}
      </div>

      <label className="block space-y-1 text-xs text-[var(--color-muted)]">
        Socio
        <select
          className={campo}
          value={socio}
          onChange={(e) => setSocio(e.target.value)}
          aria-label="Socio"
        >
          <option value="">Elige…</option>
          {activos.map((s) => (
            <option key={s.socio_id} value={s.socio_id}>
              {s.nombre} · cuota {formatCOP(s.cuota_fija)}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1 text-xs text-[var(--color-muted)]">
          Ahorro
          <Input
            inputMode="numeric"
            value={ahorro}
            onChange={(e) => setAhorro(e.target.value)}
            aria-label="Ahorro"
          />
        </label>
        <label className="block space-y-1 text-xs text-[var(--color-muted)]">
          Rifa polla
          <Input
            inputMode="numeric"
            value={rifa}
            onChange={(e) => setRifa(e.target.value)}
            aria-label="Rifa"
          />
        </label>
      </div>
      <Input
        placeholder="Nota (opcional)"
        value={notas}
        onChange={(e) => setNotas(e.target.value)}
        aria-label="Nota"
      />

      {elegido && (
        <p className="text-xs text-[var(--color-muted)]">
          {elegido.nombre}: vencido de ahorro{" "}
          {formatCOP(elegido.ahorro_vencido)} · rifa vencida{" "}
          {formatCOP(elegido.rifa_vencida)}. Se abona a la cuota más antigua.
        </p>
      )}
      {suma !== restante && suma > 0 && (
        <p
          className={`text-xs ${suma > restante ? "text-[var(--color-destructive)]" : "text-[var(--color-warning)]"}`}
        >
          {suma > restante
            ? `Ahorro + rifa (${formatCOP(suma)}) supera lo que queda (${formatCOP(restante)}).`
            : `Quedan ${formatCOP(restante - suma)} sin aplicar (puedes aplicarlos después a otro socio).`}
        </p>
      )}
      {error && (
        <p className="text-xs text-[var(--color-destructive)]">{error}</p>
      )}
      <div className="flex gap-2">
        <Button
          onClick={registrar}
          disabled={ocupado || !elegido || suma <= 0 || suma > restante}
        >
          {ocupado ? "Registrando…" : `Registrar ${formatCOP(suma)}`}
        </Button>
        <Button variant="outline" onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
    </section>
  );
}
