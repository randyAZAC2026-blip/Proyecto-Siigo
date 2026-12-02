import { useMemo } from "react";
import { BarChart3 } from "lucide-react";
import { api, type Matriz } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { MatrizSocioMes } from "@/components/dashboard/MatrizSocioMes";
import { MatrizAhorroRifa, type FilaAhorroRifa } from "@/components/dashboard/MatrizAhorroRifa";

const mesLargo = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();
const sumar = (m: Matriz | null | undefined) => (m?.socios ?? []).reduce((t, s) => t + s.total, 0);

/**
 * Matrices en una sola página: tabla 1 con el ahorro y la rifa chance de cada
 * socio por mes; tabla 2 con las actividades. Totales, Excel e impresión.
 */
export function MatrizPage() {
  const datos = useApi(
    () => Promise.all([api.matrizAhorro(), api.matrizRifa(), api.matrizActividades()]),
    [],
  );
  const [ahorro, rifa, actividades] = datos.data ?? [];
  const meses = ahorro?.meses ?? rifa?.meses ?? [];

  const filas = useMemo<FilaAhorroRifa[]>(() => {
    const porSocio = new Map<number, FilaAhorroRifa>();
    const fila = (id: number, nombre: string) => {
      const f = porSocio.get(id) ?? { socio_id: id, nombre, ahorro: {}, rifa: {}, totalAhorro: 0, totalRifa: 0 };
      porSocio.set(id, f);
      return f;
    };
    for (const s of ahorro?.socios ?? []) {
      if (s.total <= 0) continue;
      const f = fila(s.socio_id, s.nombre);
      f.ahorro = s.celdas;
      f.totalAhorro = s.total;
    }
    for (const s of rifa?.socios ?? []) {
      if (s.total <= 0) continue;
      const f = fila(s.socio_id, s.nombre);
      f.rifa = s.celdas;
      f.totalRifa = s.total;
    }
    return [...porSocio.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [ahorro, rifa]);

  const totalAhorro = sumar(ahorro);
  const totalRifa = sumar(rifa);
  const totalActividades = sumar(actividades);
  const sociosActividades = (actividades?.socios ?? []).filter((s) => s.total > 0);

  return (
    <InformeLayout
      titulo="Matrices"
      descripcion="Socio por mes. Tabla 1: ahorro y rifa chance. Tabla 2: actividades. Las celdas sin pago quedan en blanco."
      Icon={BarChart3}
      horizontal
      cargando={datos.loading}
      error={datos.error}
      listo={!!datos.data}
      onActualizar={datos.reload}
      resumen={[
        { label: "Total ahorrado", valor: formatCOPCompacto(totalAhorro) },
        {
          label: "Rifa chance",
          valor: formatCOPCompacto(totalRifa),
          detalle: `${Math.round(totalRifa / 5000)} boletas de $5.000`,
        },
        { label: "Actividades", valor: formatCOPCompacto(totalActividades) },
        { label: "Socios", valor: String(filas.length), detalle: `${sociosActividades.length} con actividades` },
      ]}
      excel={() => [
        {
          nombre: "Ahorro y rifa chance",
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            ...meses.flatMap((m) => [
              { titulo: `${mesLargo(m.nombre)} ahorro`, tipo: "moneda" as const, ancho: 12 },
              { titulo: `${mesLargo(m.nombre)} rifa`, tipo: "moneda" as const, ancho: 10 },
            ]),
            { titulo: "Total ahorro", tipo: "moneda" as const },
            { titulo: "Total rifa", tipo: "moneda" as const },
          ],
          filas: filas.map((f) => [
            f.nombre,
            ...meses.flatMap((m) => [f.ahorro[m.nombre] || null, f.rifa[m.nombre] || null]),
            f.totalAhorro || null,
            f.totalRifa || null,
          ]),
          totales: [
            "TOTAL",
            ...meses.flatMap((m) => [
              filas.reduce((t, f) => t + (f.ahorro[m.nombre] || 0), 0) || null,
              filas.reduce((t, f) => t + (f.rifa[m.nombre] || 0), 0) || null,
            ]),
            totalAhorro,
            totalRifa,
          ],
        },
        {
          nombre: "Actividades",
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            ...meses.map((m) => ({ titulo: mesLargo(m.nombre), tipo: "moneda" as const, ancho: 12 })),
            { titulo: "Total", tipo: "moneda" as const },
          ],
          filas: sociosActividades.map((s) => [s.nombre, ...meses.map((m) => s.celdas[m.nombre] || null), s.total]),
          totales: [
            "TOTAL",
            ...meses.map((m) => sociosActividades.reduce((t, s) => t + (s.celdas[m.nombre] || 0), 0) || null),
            totalActividades,
          ],
        },
      ]}
    >
      <div className="space-y-5">
        <MatrizAhorroRifa meses={meses} filas={filas} />
        {actividades && <MatrizSocioMes matriz={actividades} titulo="Actividades" />}
      </div>
    </InformeLayout>
  );
}
