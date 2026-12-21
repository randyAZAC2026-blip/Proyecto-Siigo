import { useEffect, useState } from "react";
import { FlaskConical, Info } from "lucide-react";
import { formatCOPCompacto, formatFechaCorta } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import { ControlesSimulador } from "@/components/simulador/ControlesSimulador";
import { TablaSimulacion } from "@/components/simulador/TablaSimulacion";
import { CIERRE_CICLO } from "@/components/simulador/ProyeccionCtrl";
import type { HojaExcel } from "@/lib/informes/excel";
import { api, type SimuladorParams, type SimuladorResultado } from "@/lib/dashboard/api";

const HOY = new Date().toISOString().slice(0, 10);

const NOMBRE_REPARTO: Record<string, string> = {
  proporcional_ahorro: "por ahorro",
  proporcional_intereses: "por intereses pagados",
  mixto: "mixto ahorro + préstamos",
  proporcional_aportes: "por aportes",
  igual: "igual para todos",
};

export function SimuladorLiquidacionPage({ onVolver: _onVolver }: { onVolver: () => void }) {
  const [params, setParams] = useState<SimuladorParams>({
    fecha_corte: HOY,
    // En el cierre 2025-26 la mora no se cobra (es regla de 2027); las boletas
    // de rifa sin pagar sí se descuentan.
    mora_ahorros: { modo: "condonar" },
    mora_intereses: { modo: "condonar" },
    rifas: { modo: "descontar" },
    prestamos: { modo: "total" },
    utilidad: { modo: "toda" },
    reparto: { modo: "proporcional_ahorro" },
    proyeccion: { hasta: CIERRE_CICLO, recuperacion: 1 },
  });
  const [data, setData] = useState<SimuladorResultado | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Simula con debounce cuando cambia cualquier param.
  useEffect(() => {
    let cancelado = false;
    setLoading(true);
    setError(null);
    const t = setTimeout(async () => {
      try {
        const res = await api.simularLiquidacion(params);
        if (!cancelado) setData(res);
      } catch (err) {
        if (!cancelado) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelado) setLoading(false);
      }
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [params]);

  const t = data?.totales;
  const proy = params.proyeccion;
  const deducciones = t
    ? t.total_prestamos + t.total_multas + t.total_mora_ahorro_cobrada + t.total_mora_intereses_cobrada + t.total_rifas_descontadas
    : 0;
  const corte = proy ? proy.hasta : params.fecha_corte;
  const escenario = [
    proy ? `proyección al ${formatFechaCorta(proy.hasta)} (recupera ${Math.round((proy.recuperacion ?? 1) * 100)}%)` : "a la fecha",
    `reparto ${NOMBRE_REPARTO[params.reparto?.modo ?? "proporcional_ahorro"]}`,
    `mora ${params.mora_ahorros?.modo === "condonar" ? "condonada" : "cobrada"}`,
    `rifas ${params.rifas?.modo === "no_descontar" ? "sin descontar" : "descontadas"}`,
  ].join(" · ");

  return (
    <InformeLayout
      titulo="Simulador de cierre"
      descripcion="Proyecta escenarios de liquidación sin modificar la base de datos. Ajusta cualquier control y los resultados se recalculan solos."
      Icon={FlaskConical}
      corte={formatFechaCorta(corte)}
      horizontal
      cargando={loading}
      error={error}
      listo={!!data}
      detalleImpresion={`Escenario: ${escenario}`}
      resumen={
        t
          ? [
              {
                label: "Aportes",
                valor: formatCOPCompacto(t.total_aportes),
                detalle: proy ? `${t.cuotas_futuras ?? 0} cuotas por vencer` : undefined,
              },
              {
                label: "Utilidad a repartir",
                valor: formatCOPCompacto(t.utilidad_a_repartir),
                detalle: t.reserva > 0 ? `reserva ${formatCOPCompacto(t.reserva)}` : undefined,
              },
              { label: "Deducciones", valor: formatCOPCompacto(-deducciones) },
              {
                label: proy ? "Neto al cierre" : "Neto a pagar",
                valor: formatCOPCompacto(t.total_neto),
                detalle: proy ? `hoy ${formatCOPCompacto(t.total_neto_real ?? 0)}` : undefined,
              },
              {
                label: "Quedan debiendo",
                valor: String(t.socios_negativos),
                detalle: `de ${t.socios_negativos + t.socios_positivos} socios`,
                tono: t.socios_negativos > 0 ? "alerta" : "bueno",
              },
            ]
          : undefined
      }
      excel={() => hojasExcel(data, escenario)}
      avisos={
        <>
          <div
            className="flex items-start gap-2 rounded-[var(--radius-card)] border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 p-3"
            data-print="hide"
          >
            <Info className="mt-0.5 size-4 shrink-0 text-[var(--color-primary)]" />
            <p className="text-xs text-[var(--color-text)]">
              <strong>Este simulador no toca la base de datos.</strong> Es solo un análisis de escenarios. La
              proyección supone que cada cuota del mes se paga del 1 al 5 del mes siguiente y que los préstamos
              mantienen su saldo actual hasta el cierre.
            </p>
          </div>
          {/* Los controles se ven siempre, aunque la simulación aún esté cargando. */}
          <ControlesSimulador params={params} hoy={HOY} onChange={setParams} />
        </>
      }
    >
      {data && <TablaSimulacion data={data} />}
    </InformeLayout>
  );
}

function hojasExcel(data: SimuladorResultado | null, escenario: string): HojaExcel[] {
  const t = data?.totales;
  const proy = !!data?.parametros.proyeccion;
  return [
    {
      nombre: proy ? "Proyección por socio" : "Liquidación por socio",
      columnas: [
        { titulo: "Socio", tipo: "texto", ancho: 30 },
        { titulo: "Aportes", tipo: "moneda" },
        { titulo: "Ahorro por vencer", tipo: "moneda" },
        { titulo: "Intereses por vencer", tipo: "moneda" },
        { titulo: "Utilidad por ahorro", tipo: "moneda" },
        { titulo: "Utilidad por préstamo", tipo: "moneda" },
        { titulo: "Préstamo", tipo: "moneda" },
        { titulo: "Multas", tipo: "moneda" },
        { titulo: "Mora ahorro", tipo: "moneda" },
        { titulo: "Mora intereses", tipo: "moneda" },
        { titulo: "Rifas sin pagar", tipo: "moneda" },
        { titulo: "Neto hoy", tipo: "moneda" },
        { titulo: "Neto a recibir", tipo: "moneda" },
      ],
      filas: (data?.socios ?? []).map((x) => [
        x.nombre,
        x.total_aportes,
        x.ahorro_proyectado,
        x.intereses_proyectados,
        x.utilidad_por_ahorro,
        x.utilidad_por_prestamo,
        -x.deducc_prestamo_aplicada,
        -x.deducc_multas,
        -x.deducc_mora_ahorro,
        -x.deducc_mora_intereses,
        -x.deducc_rifas,
        x.neto_real ?? x.neto_a_recibir,
        x.neto_a_recibir,
      ]),
      totales: t
        ? [
            "TOTAL",
            t.total_aportes,
            t.total_ahorro_proyectado,
            t.total_intereses_proyectados,
            (data?.socios ?? []).reduce((a, s) => a + s.utilidad_por_ahorro, 0),
            (data?.socios ?? []).reduce((a, s) => a + s.utilidad_por_prestamo, 0),
            -t.total_prestamos,
            -t.total_multas,
            -t.total_mora_ahorro_cobrada,
            -t.total_mora_intereses_cobrada,
            -t.total_rifas_descontadas,
            t.total_neto_real ?? t.total_neto,
            t.total_neto,
          ]
        : undefined,
    },
    {
      nombre: "Escenario",
      columnas: [
        { titulo: "Parámetro", tipo: "texto", ancho: 24 },
        { titulo: "Valor", tipo: "texto", ancho: 60 },
      ],
      filas: [
        ["Escenario", escenario],
        ["Corte / cierre", data?.parametros.fecha_corte ?? ""],
        ["Utilidad total", String(t?.utilidad_total ?? 0)],
        ["Utilidad repartida", String(t?.utilidad_repartida ?? 0)],
        ["Reserva", String(t?.reserva ?? 0)],
      ],
    },
  ];
}
