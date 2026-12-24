import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCOP, parseCOP } from "@/lib/natillera/format";
import {
  crearPersona,
  inscribir,
  type Mes2027,
  type Persona,
  type Reglas2027,
} from "@/modulos2027/api2027";

const NUEVA = "nueva";

/** Inscribe a una persona en 2027 con su cuota fija: queda debiendo su ahorro del año. */
export function NuevaInscripcion({
  personas,
  meses,
  reglas,
  onListo,
}: {
  personas: Persona[];
  meses: Mes2027[];
  reglas: Reglas2027;
  onListo: () => void;
}) {
  const [quien, setQuien] = useState("");
  const [nombre, setNombre] = useState("");
  const [cedula, setCedula] = useState("");
  const [telefono, setTelefono] = useState("");
  const [cuota, setCuota] = useState(formatCOP(reglas.cuota_ahorro_minima));
  const [mes, setMes] = useState(meses[0]?.mes ?? "2027-01-01");
  const [estado, setEstado] = useState<{
    tipo: "ok" | "error";
    texto: string;
  } | null>(null);
  const [guardando, setGuardando] = useState(false);

  const valor = parseCOP(cuota);
  const mesesQueDebe = meses.filter((m) => m.mes >= mes).length;
  const cuotaValida =
    valor >= reglas.cuota_ahorro_minima &&
    valor % reglas.cuota_ahorro_multiplo === 0;

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!quien || (quien === NUEVA && !nombre.trim()) || !cuotaValida) return;
    setGuardando(true);
    setEstado(null);
    try {
      const id =
        quien === NUEVA
          ? await crearPersona(nombre, cedula, telefono)
          : Number(quien);
      await inscribir(id, valor, mes);
      setEstado({
        tipo: "ok",
        texto: "Inscrito. Ya tiene sus cuotas de ahorro y rifa del año.",
      });
      setQuien("");
      setNombre("");
      setCedula("");
      setTelefono("");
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
  return (
    <form
      onSubmit={guardar}
      className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)]"
    >
      <h2 className="text-sm font-semibold">Inscribir socio</h2>
      <label className="block space-y-1 text-xs text-[var(--color-muted)]">
        Persona
        <select
          className={campo}
          value={quien}
          onChange={(e) => setQuien(e.target.value)}
          aria-label="Persona"
        >
          <option value="">Elige…</option>
          <option value={NUEVA}>+ Persona nueva</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.estado !== "activo" ? " (inactivo en 2026)" : ""}
            </option>
          ))}
        </select>
      </label>
      {quien === NUEVA && (
        <div className="grid gap-2 sm:grid-cols-3">
          <Input
            placeholder="Nombre completo"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            aria-label="Nombre"
          />
          <Input
            placeholder="Cédula"
            value={cedula}
            onChange={(e) => setCedula(e.target.value)}
            aria-label="Cédula"
            inputMode="numeric"
            autoComplete="off"
          />
          <Input
            placeholder="Celular"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            aria-label="Celular"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
          />
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block space-y-1 text-xs text-[var(--color-muted)]">
          Cuota fija de ahorro al mes
          <Input
            inputMode="numeric"
            value={cuota}
            onChange={(e) => setCuota(e.target.value)}
            onBlur={() => setCuota(formatCOP(valor))}
            aria-label="Cuota fija"
          />
        </label>
        <label className="block space-y-1 text-xs text-[var(--color-muted)]">
          Entra desde
          <select
            className={campo}
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            aria-label="Mes de ingreso"
          >
            {meses.map((m) => (
              <option key={m.id} value={m.mes}>
                {m.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      {cuotaValida ? (
        <p className="text-xs text-[var(--color-muted)]">
          Compromiso: {mesesQueDebe} meses × {formatCOP(valor)} ={" "}
          <span className="font-semibold text-[var(--color-text)] tabular-nums">
            {formatCOP(valor * mesesQueDebe)}
          </span>{" "}
          de ahorro, más {formatCOP(reglas.rifa_mensual * mesesQueDebe)} de
          rifa.
        </p>
      ) : (
        <p className="text-xs text-[var(--color-destructive)]">
          La cuota debe ser mínimo {formatCOP(reglas.cuota_ahorro_minima)} y en
          múltiplos de {formatCOP(reglas.cuota_ahorro_multiplo)}.
        </p>
      )}
      <Button
        type="submit"
        disabled={
          guardando ||
          !quien ||
          !cuotaValida ||
          (quien === NUEVA && !nombre.trim())
        }
      >
        {guardando ? "Inscribiendo…" : "Inscribir"}
      </Button>
      {estado && (
        <p
          className={`text-xs ${estado.tipo === "ok" ? "text-[var(--color-success)]" : "text-[var(--color-destructive)]"}`}
        >
          {estado.texto}
        </p>
      )}
    </form>
  );
}
