import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";
import {
  registrarPago,
  type EstadoSocio2027,
  type Pago2027,
} from "@/modulos2027/api2027";

const hoy = () => new Date().toLocaleDateString("en-CA");

/**
 * Registra un pago (por transferencia) de un socio inscrito. Se aplica solo a
 * la cuota más antigua que tenga pendiente del concepto elegido.
 */
export function RegistrarPago2027({
  socios,
  recientes,
  onListo,
}: {
  socios: EstadoSocio2027[];
  recientes: Pago2027[];
  onListo: () => void;
}) {
  const [socio, setSocio] = useState("");
  const [concepto, setConcepto] = useState<"ahorro" | "rifa">("ahorro");
  const [valor, setValor] = useState("");
  const [fecha, setFecha] = useState(hoy());
  const [notas, setNotas] = useState("");
  const [estado, setEstado] = useState<{
    tipo: "ok" | "error";
    texto: string;
  } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const monto = parseCOP(valor);
  const elegido = socios.find((s) => String(s.socio_id) === socio);
  const nombre = (id: number) =>
    socios.find((s) => s.socio_id === id)?.nombre ?? `Socio ${id}`;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!elegido || monto <= 0 || !fecha) return;
    setGuardando(true);
    setEstado(null);
    try {
      await registrarPago({
        socioId: elegido.socio_id,
        fecha,
        valor: monto,
        concepto,
        notas,
      });
      setEstado({
        tipo: "ok",
        texto: `Pago de ${formatCOP(monto)} registrado a ${elegido.nombre}.`,
      });
      setValor("");
      setNotas("");
      onListo();
    } catch (err) {
      setEstado({
        tipo: "error",
        texto: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setGuardando(false);
    }
  }

  const campo =
    "h-11 w-full rounded-[var(--radius-default)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-base sm:h-9 sm:text-sm";
  const tarjeta =
    "rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]";
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <form onSubmit={guardar} className={`space-y-3 ${tarjeta}`}>
        <h2 className="text-sm font-semibold">Registrar pago</h2>
        <p className="text-xs text-[var(--color-muted)]">
          Todo pago entra por la cuenta bancaria. Un registro por cada valor
          (ahorro y rifa por aparte).
        </p>
        <label className="block space-y-1 text-xs text-[var(--color-muted)]">
          Socio
          <select
            className={campo}
            value={socio}
            onChange={(e) => setSocio(e.target.value)}
            aria-label="Socio"
          >
            <option value="">Elige…</option>
            {socios
              .filter((s) => s.estado === "activa")
              .map((s) => (
                <option key={s.socio_id} value={s.socio_id}>
                  {s.nombre}
                </option>
              ))}
          </select>
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block space-y-1 text-xs text-[var(--color-muted)]">
            Concepto
            <select
              className={campo}
              value={concepto}
              onChange={(e) => setConcepto(e.target.value as "ahorro" | "rifa")}
              aria-label="Concepto"
            >
              <option value="ahorro">Ahorro</option>
              <option value="rifa">Rifa polla</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs text-[var(--color-muted)]">
            Valor
            <Input
              inputMode="numeric"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              onBlur={() => monto > 0 && setValor(formatCOP(monto))}
              aria-label="Valor"
            />
          </label>
          <label className="block space-y-1 text-xs text-[var(--color-muted)]">
            Fecha de la transferencia
            <Input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              aria-label="Fecha"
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
            Cuota {formatCOP(elegido.cuota_fija)} · vencido de ahorro{" "}
            {formatCOP(elegido.ahorro_vencido)} · rifa vencida{" "}
            {formatCOP(elegido.rifa_vencida)}
          </p>
        )}
        <Button type="submit" disabled={guardando || !elegido || monto <= 0}>
          {guardando ? "Registrando…" : "Registrar pago"}
        </Button>
        {estado && (
          <p
            className={`text-xs ${estado.tipo === "ok" ? "text-[var(--color-success)]" : "text-[var(--color-destructive)]"}`}
          >
            {estado.texto}
          </p>
        )}
      </form>
      <section className={tarjeta}>
        <h2 className="mb-2 text-sm font-semibold">Últimos pagos</h2>
        {recientes.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            Aún no hay pagos de 2027.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)] text-sm">
            {recientes.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 py-1.5"
              >
                <span>
                  <span className="font-medium">{nombre(p.socio_id)}</span>{" "}
                  <span className="text-xs text-[var(--color-muted)]">
                    {p.concepto === "ahorro" ? "Ahorro" : "Rifa"} ·{" "}
                    {formatFechaCorta(p.fecha)}
                    {p.notas ? ` · ${p.notas}` : ""}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">
                  {formatCOP(p.valor)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
