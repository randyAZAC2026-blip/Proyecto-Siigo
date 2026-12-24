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
import { Banco2027 } from "@/modulos2027/Banco2027";
import { VistaPreviaBienvenida } from "@/modulos2027/VistaPreviaBienvenida";
import {
  cuentasOrigen,
  movimientos,
  nombresSocios,
} from "@/modulos2027/banco2027";

export type Pestana2027 =
  | "bienvenida"
  | "reglas"
  | "socios"
  | "banco"
  | "aportes";

/** Fase 1 de 2027 (esquema natillera2027): reglas, socios inscritos, banco y aportes. */
export function Entorno2027({ pestana }: { pestana: Pestana2027 }) {
  const ciclo = useApi(cargarCiclo, []);
  const [tick, setTick] = useState(0);
  const estado = useApi(estadoSocios, [tick]);
  const gente = useApi(personas, [tick]);
  const pagos = useApi(pagosRecientes, [tick]);
  const esBanco = pestana === "banco";
  const banco = useApi(
    () => (esBanco ? movimientos() : Promise.resolve(null)),
    [tick, esBanco],
  );
  const cuentas = useApi(
    () => (esBanco ? cuentasOrigen() : Promise.resolve(null)),
    [tick, esBanco],
  );
  const nombres = useApi(
    () => (esBanco ? nombresSocios() : Promise.resolve(null)),
    [esBanco],
  );
  const recargar = () => setTick((t) => t + 1);

  const error =
    ciclo.error ??
    estado.error ??
    gente.error ??
    pagos.error ??
    banco.error ??
    cuentas.error ??
    nombres.error;
  if (error) {
    return (
      <div
        role="alert"
        className="space-y-2 rounded-[var(--radius-card)] border border-[var(--color-warning)] bg-[var(--color-warning)]/10 p-4 text-sm"
      >
        <p>No se pudo cargar 2027: {error}</p>
        <button
          type="button"
          onClick={recargar}
          className="min-h-11 rounded-[var(--radius-default)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 font-medium sm:min-h-9"
        >
          Reintentar
        </button>
      </div>
    );
  }
  if (!ciclo.data || !estado.data)
    return (
      <p role="status" className="text-sm text-[var(--color-muted)]">
        Cargando 2027…
      </p>
    );
  const { reglas, meses } = ciclo.data;

  if (pestana === "reglas") return <Reglas2027 {...ciclo.data} />;
  if (pestana === "bienvenida")
    return (
      <VistaPreviaBienvenida
        socios={estado.data}
        reglas={reglas}
        meses={meses}
      />
    );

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

  if (esBanco) {
    if (!banco.data || !cuentas.data || !nombres.data)
      return (
        <p role="status" className="text-sm text-[var(--color-muted)]">
          Cargando banco…
        </p>
      );
    return (
      <Banco2027
        ciclo={ciclo.data.ciclo}
        reglas={reglas}
        socios={estado.data}
        movimientos={banco.data}
        cuentas={cuentas.data}
        nombres={nombres.data}
        onCambio={recargar}
      />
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
