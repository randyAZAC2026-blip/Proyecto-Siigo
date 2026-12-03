import { useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api, type Periodo, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import type { ItemResumen } from "@/components/informes/ResumenInforme";
import { MatrizControl } from "@/components/control/MatrizControl";
import { RegistrarPagoModal, type PagoPreset } from "@/components/dashboard/RegistrarPagoModal";
import {
  hojaControl,
  totalConcepto,
  unirMatrices,
  type ColumnaControl,
  type FilaControl,
} from "@/lib/natillera/controlPagos";

type Pestana = "ahorro" | "actividades" | "prestamos";

const VERDE = "bg-[var(--color-success)]/15 text-[#2e6b4c]";
const AMBAR = "bg-[var(--color-warning)]/15 text-[#7a5418]";
const ROJO = "bg-[var(--color-destructive)]/10 text-[#8a2f28]";

const PESTANAS: Record<
  Pestana,
  { etiqueta: string; titulo: string; descripcion: string; columnas: ColumnaControl[]; totalCombinado: boolean }
> = {
  ahorro: {
    etiqueta: "Ahorro / Rifa chance",
    titulo: "Ahorro y rifa chance",
    descripcion: "Cada mes: ahorro (A) y rifa chance (R). En blanco: sin pago. Clic en una celda para registrar el pago de ese mes.",
    columnas: [
      { concepto: "AHORRO", letra: "A", nombre: "Ahorro", tono: VERDE, clicable: true },
      { concepto: "RIFA_CHANCE", letra: "R", nombre: "Rifa chance", tono: AMBAR, clicable: true },
    ],
    totalCombinado: true,
  },
  actividades: {
    etiqueta: "Actividades",
    titulo: "Actividades",
    descripcion: "Lo pagado en actividades, en el mes de cada actividad. Clic en una celda para registrar un pago.",
    columnas: [{ concepto: "ACTIVIDADES", letra: "Act", nombre: "Actividades", tono: VERDE, clicable: true }],
    totalCombinado: false,
  },
  prestamos: {
    etiqueta: "Préstamos / Intereses",
    titulo: "Préstamos e intereses",
    descripcion:
      "Cada mes: préstamo entregado (P) e intereses pagados (I). Los préstamos se crean en Préstamos; clic en I para registrar intereses.",
    columnas: [
      { concepto: "PRESTAMO", letra: "P", nombre: "Préstamo", tono: ROJO, clicable: false },
      { concepto: "INTERESES_PRESTAMO", letra: "I", nombre: "Intereses", tono: VERDE, clicable: true },
    ],
    totalCombinado: false,
  },
};

/**
 * Control de pagos: tres tablas socio × mes (Ahorro/Rifa chance, Actividades,
 * Préstamos/Intereses) con totales por fila y por mes. Clic en una celda para
 * registrar el pago de ese socio, concepto y mes.
 */
export function ControlPagosPage({ onVolver: _onVolver }: { onVolver?: () => void }) {
  const [pestana, setPestana] = useState<Pestana>("ahorro");
  const [busqueda, setBusqueda] = useState("");
  const [preset, setPreset] = useState<PagoPreset | null>(null);

  const socios = useApi(() => api.socios(), []);
  const periodos = useApi(() => api.periodos(), []);
  const datos = useApi(
    () =>
      Promise.all([
        api.matrizAhorro(),
        api.matrizConcepto("RIFA_CHANCE"),
        api.matrizActividades(),
        api.matrizConcepto("PRESTAMO"),
        api.matrizConcepto("INTERESES_PRESTAMO"),
      ]),
    [],
  );
  const [ahorro, rifa, actividades, prestamo, intereses] = datos.data ?? [];
  const meses = ahorro?.meses ?? [];

  const sociosPorId = useMemo(() => new Map<number, Socio>((socios.data ?? []).map((s) => [s.id, s])), [socios.data]);
  const periodoPorNombre = useMemo(
    () => new Map<string, Periodo>((periodos.data ?? []).map((p) => [p.nombre, p])),
    [periodos.data],
  );

  // Ahorro y actividades: todos los socios activos (para registrar los meses en
  // blanco) y los retirados que tengan algo. Préstamos: solo quien tenga movimientos.
  const tablas = useMemo<Record<Pestana, FilaControl[]>>(() => {
    const persona = (id: number) => sociosPorId.get(id)?.tipo === "persona";
    const activoOConValores = (id: number, con: boolean) =>
      persona(id) && (con || sociosPorId.get(id)?.estado !== "inactivo");
    return {
      ahorro: unirMatrices(
        [
          { concepto: "AHORRO", matriz: ahorro },
          { concepto: "RIFA_CHANCE", matriz: rifa },
        ],
        activoOConValores,
      ),
      actividades: unirMatrices([{ concepto: "ACTIVIDADES", matriz: actividades }], activoOConValores),
      prestamos: unirMatrices(
        [
          { concepto: "PRESTAMO", matriz: prestamo },
          { concepto: "INTERESES_PRESTAMO", matriz: intereses },
        ],
        (id, con) => persona(id) && con,
      ),
    };
  }, [ahorro, rifa, actividades, prestamo, intereses, sociosPorId]);

  const config = PESTANAS[pestana];
  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return q ? tablas[pestana].filter((f) => f.nombre.toLowerCase().includes(q)) : tablas[pestana];
  }, [tablas, pestana, busqueda]);

  const resumen: ItemResumen[] = (() => {
    const t = (c: string) => totalConcepto(tablas[pestana], c);
    const nSocios = { label: "Socios", valor: String(tablas[pestana].length) };
    if (pestana === "ahorro") {
      return [
        { label: "Total ahorrado", valor: formatCOPCompacto(t("AHORRO")) },
        { label: "Rifa chance", valor: formatCOPCompacto(t("RIFA_CHANCE")), detalle: `${Math.round(t("RIFA_CHANCE") / 5000)} boletas de $5.000` },
        { label: "Ahorro + rifa", valor: formatCOPCompacto(t("AHORRO") + t("RIFA_CHANCE")) },
        nSocios,
      ];
    }
    if (pestana === "actividades") return [{ label: "Total actividades", valor: formatCOPCompacto(t("ACTIVIDADES")) }, nSocios];
    return [
      { label: "Prestado", valor: formatCOPCompacto(t("PRESTAMO")) },
      { label: "Intereses pagados", valor: formatCOPCompacto(t("INTERESES_PRESTAMO")) },
      { label: "Socios con préstamo", valor: String(tablas.prestamos.length) },
    ];
  })();

  function abrirCelda(socioId: number, mes: string, concepto: string, valorActual: number) {
    const periodo = periodoPorNombre.get(mes);
    const socio = sociosPorId.get(socioId);
    const nombre = config.columnas.find((c) => c.concepto === concepto)?.nombre ?? concepto;
    setPreset({
      socio_id: socioId,
      concepto,
      valor: valorActual > 0 ? valorActual : concepto === "AHORRO" ? socio?.cuota_sostenimiento ?? 0 : 0,
      periodo_id: periodo?.id ?? null,
      fecha_pago: periodo?.fecha_corte_ahorro ?? new Date().toISOString().slice(0, 10),
      origen_contexto: `Control de pagos · ${nombre} · ${socio?.nombre ?? ""} · ${mes}`,
    });
  }

  return (
    <InformeLayout
      titulo="Control de pagos"
      descripcion="Socio por mes, con totales por fila y por mes. Clic en una celda para registrar el pago de ese mes."
      Icon={CheckCircle2}
      horizontal
      cargando={datos.loading}
      error={datos.error}
      listo={!!datos.data}
      onActualizar={datos.reload}
      resumen={resumen}
      detalleImpresion={config.titulo}
      excel={() =>
        (Object.keys(PESTANAS) as Pestana[]).map((p) =>
          hojaControl(PESTANAS[p].titulo, meses, PESTANAS[p].columnas, tablas[p], PESTANAS[p].totalCombinado),
        )
      }
      acciones={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
          <div role="tablist" aria-label="Tabla" className="flex flex-wrap gap-1">
            {(Object.keys(PESTANAS) as Pestana[]).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={pestana === p}
                onClick={() => setPestana(p)}
                className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                  pestana === p
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                    : "border-[var(--color-border)] text-[var(--color-muted)] hover:border-[var(--color-primary)]/50"
                }`}
              >
                {PESTANAS[p].etiqueta}
              </button>
            ))}
          </div>
          <Input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar socio…"
            aria-label="Buscar socio"
            className="sm:max-w-xs"
          />
        </div>
      }
    >
      <MatrizControl
        titulo={config.titulo}
        descripcion={config.descripcion}
        meses={meses}
        columnas={config.columnas}
        filas={filas}
        totalCombinado={config.totalCombinado}
        onCelda={abrirCelda}
      />
      {preset && (
        <RegistrarPagoModal
          open
          onClose={() => setPreset(null)}
          onGuardado={() => {
            datos.reload();
            setPreset(null);
          }}
          preset={preset}
          titulo="Registrar pago"
        />
      )}
    </InformeLayout>
  );
}
