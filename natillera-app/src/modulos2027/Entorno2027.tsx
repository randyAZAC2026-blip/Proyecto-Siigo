import { useState } from "react";
import { useApi } from "@/lib/dashboard/useApi";
import {
  cargarCiclo,
  estadoSocios,
  pagosRecientes,
  personas,
} from "@/modulos2027/api2027";
import { EstadoSocios2027 } from "@/modulos2027/EstadoSocios2027";
import { NuevaInscripcion } from "@/modulos2027/NuevaInscripcion";
import { Reglas2027 } from "@/modulos2027/Reglas2027";
import { RegistrarPago2027 } from "@/modulos2027/RegistrarPago2027";

export type Pestana2027 = "reglas" | "socios" | "aportes";

/** Fase 1 de 2027 (esquema natillera2027): reglas, socios inscritos y aportes. */
export function Entorno2027({ pestana }: { pestana: Pestana2027 }) {
  const ciclo = useApi(cargarCiclo, []);
  const [tick, setTick] = useState(0);
  const estado = useApi(estadoSocios, [tick]);
  const gente = useApi(personas, [tick]);
  const pagos = useApi(pagosRecientes, [tick]);
  const recargar = () => setTick((t) => t + 1);

  const error = ciclo.error ?? estado.error;
  if (error) {
    return (
      <p className="rounded-[var(--radius-card)] border border-[var(--color-warning)] bg-[var(--color-warning)]/10 p-4 text-sm">
        {error}
      </p>
    );
  }
  if (!ciclo.data || !estado.data)
    return <p className="text-sm text-[var(--color-muted)]">Cargando 2027…</p>;
  const { reglas, meses } = ciclo.data;

  if (pestana === "reglas") return <Reglas2027 {...ciclo.data} />;

  if (pestana === "socios") {
    const inscritos = new Set(estado.data.map((e) => e.socio_id));
    return (
      <div className="space-y-4">
        <NuevaInscripcion
          personas={(gente.data ?? []).filter((p) => !inscritos.has(p.id))}
          meses={meses}
          reglas={reglas}
          onListo={recargar}
        />
        <EstadoSocios2027 filas={estado.data} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <RegistrarPago2027
        socios={estado.data}
        recientes={pagos.data ?? []}
        onListo={recargar}
      />
      <EstadoSocios2027 filas={estado.data} />
    </div>
  );
}
