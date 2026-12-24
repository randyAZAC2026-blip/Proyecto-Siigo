import { useState } from "react";
import type {
  EstadoSocio2027,
  Mes2027,
  Reglas2027,
} from "@/modulos2027/api2027";
import { Bienvenida2027 } from "@/modulos2027/Bienvenida2027";

/** Para la administración: cómo verá cada socio su bienvenida a 2027. */
export function VistaPreviaBienvenida({
  socios,
  reglas,
  meses,
}: {
  socios: EstadoSocio2027[];
  reglas: Reglas2027;
  meses: Mes2027[];
}) {
  const [elegido, setElegido] = useState(
    socios[0] ? String(socios[0].socio_id) : "",
  );
  const [hoy] = useState(() => new Date().toLocaleDateString("en-CA"));
  const socio = socios.find((s) => String(s.socio_id) === elegido) ?? null;
  return (
    <div className="space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-muted)]">
        Ver como
        <select
          className="h-11 rounded-[var(--radius-default)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-text)] sm:h-9"
          value={elegido}
          onChange={(e) => setElegido(e.target.value)}
          aria-label="Ver la bienvenida como"
        >
          {socios.map((s) => (
            <option key={s.socio_id} value={s.socio_id}>
              {s.nombre}
            </option>
          ))}
          <option value="">Alguien que aún no se inscribe</option>
        </select>
      </label>
      <Bienvenida2027
        nombre={socio?.nombre ?? "socio"}
        inscripcion={socio}
        reglas={reglas}
        meses={meses}
        hoy={hoy}
      />
    </div>
  );
}
