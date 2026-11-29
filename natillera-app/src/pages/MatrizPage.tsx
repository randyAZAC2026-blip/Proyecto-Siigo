import type { LucideIcon } from "lucide-react";
import { BarChart3, Sparkles, Ticket } from "lucide-react";
import { api, type Matriz } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { MatrizSocioMes } from "@/components/dashboard/MatrizSocioMes";

export type TipoMatriz = "ahorro" | "rifa" | "actividades";

const CONFIG: Record<
  TipoMatriz,
  {
    titulo: string;
    descripcion: string;
    Icon: LucideIcon;
    total: string;
    socios: string;
    cargar: () => Promise<Matriz>;
  }
> = {
  ahorro: {
    titulo: "Matriz de ahorros",
    descripcion:
      "Ahorro recaudado de cada socio en cada mes del ciclo. Para registrar o corregir pagos, usa Control de pagos.",
    Icon: BarChart3,
    total: "Total ahorrado",
    socios: "Socios con ahorro",
    cargar: () => api.matrizAhorro(),
  },
  rifa: {
    titulo: "Matriz de rifa polla",
    descripcion:
      "Lo que pagó cada socio en la rifa polla de cada mes ($5.000 por boleta). Los ganadores y el pago de premios están en Actividades.",
    Icon: Ticket,
    total: "Total recaudado",
    socios: "Socios que jugaron",
    cargar: () => api.matrizRifa(),
  },
  actividades: {
    titulo: "Matriz de actividades",
    descripcion:
      "Aportes de cada socio a las actividades en cada mes del ciclo. El detalle de cada actividad está en Actividades.",
    Icon: Sparkles,
    total: "Total recaudado",
    socios: "Socios que aportaron",
    cargar: () => api.matrizActividades(),
  },
};

const mesLargo = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();

/** Informe socio × mes de ahorro, rifa polla o actividades: totales, Excel e impresión. */
export function MatrizPage({ tipo }: { tipo: TipoMatriz }) {
  const c = CONFIG[tipo];
  const { data, loading, error, reload } = useApi(() => c.cargar(), [tipo]);

  const socios = (data?.socios ?? []).filter((s) => s.total > 0);
  const meses = data?.meses ?? [];
  const porMes = meses.map((m) => ({
    nombre: m.nombre,
    total: socios.reduce((t, s) => t + (s.celdas[m.nombre] || 0), 0),
    pagaron: socios.filter((s) => (s.celdas[m.nombre] || 0) > 0).length,
  }));
  const total = porMes.reduce((t, m) => t + m.total, 0);
  const conPagos = porMes.filter((m) => m.total > 0);
  const mejor = conPagos.reduce<(typeof porMes)[number] | null>((b, m) => (!b || m.total > b.total ? m : b), null);

  return (
    <InformeLayout
      titulo={c.titulo}
      descripcion={c.descripcion}
      Icon={c.Icon}
      horizontal
      cargando={loading}
      error={error}
      listo={!!data}
      onActualizar={reload}
      resumen={[
        {
          label: c.total,
          valor: formatCOPCompacto(total),
          detalle: tipo === "rifa" ? `${Math.round(total / 5000)} boletas de $5.000` : undefined,
        },
        { label: c.socios, valor: String(socios.length) },
        {
          label: "Promedio por mes",
          valor: formatCOPCompacto(conPagos.length ? total / conPagos.length : 0),
          detalle: `${conPagos.length} meses con pagos`,
        },
        {
          label: "Mejor mes",
          valor: mejor ? mesLargo(mejor.nombre) : "—",
          detalle: mejor ? `${formatCOPCompacto(mejor.total)} · ${mejor.pagaron} socios` : undefined,
        },
      ]}
      excel={() => [
        {
          nombre: c.titulo,
          columnas: [
            { titulo: "Socio", tipo: "texto", ancho: 30 },
            ...meses.map((m) => ({ titulo: mesLargo(m.nombre), tipo: "moneda" as const, ancho: 12 })),
            { titulo: "Total", tipo: "moneda" as const },
          ],
          filas: socios.map((s) => [s.nombre, ...meses.map((m) => s.celdas[m.nombre] || null), s.total]),
          totales: ["TOTAL", ...porMes.map((m) => m.total), total],
        },
      ]}
    >
      {data && <MatrizSocioMes matriz={data} />}
    </InformeLayout>
  );
}
