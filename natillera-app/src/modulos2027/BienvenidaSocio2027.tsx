import { useState } from "react";
import { useApi } from "@/lib/dashboard/useApi";
import { cargarCiclo, estadoSocios } from "@/modulos2027/api2027";
import { Bienvenida2027 } from "@/modulos2027/Bienvenida2027";

/**
 * Bienvenida 2027 en el inicio del socio. Lee su propia inscripción (la RLS
 * solo le deja ver la suya). Si 2027 aún no está disponible, no muestra nada
 * para no romper el resto del inicio.
 */
export function BienvenidaSocio2027({
  socioId,
  nombre,
}: {
  socioId: number;
  nombre: string;
}) {
  const [hoy] = useState(() => new Date().toLocaleDateString("en-CA"));
  const ciclo = useApi(cargarCiclo, []);
  const estado = useApi(estadoSocios, []);
  if (ciclo.error || estado.error || !ciclo.data || !estado.data) return null;
  const mia = estado.data.find((e) => e.socio_id === socioId) ?? null;
  return (
    <Bienvenida2027
      nombre={nombre}
      inscripcion={mia}
      reglas={ciclo.data.reglas}
      hoy={hoy}
      meses={ciclo.data.meses}
    />
  );
}
