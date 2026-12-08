import { useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { api, type Periodo, type Socio } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { formatCOPCompacto } from "@/lib/natillera/format";
import { InformeLayout } from "@/components/informes/InformeLayout";
import type { ItemResumen } from "@/components/informes/ResumenInforme";
import { MatrizControl } from "@/components/control/MatrizControl";
import { PagosCeldaModal } from "@/components/control/PagosCeldaModal";
import { PrestamoEfectivoModal } from "@/components/control/PrestamoEfectivoModal";
import { InteresPendienteModal } from "@/components/control/InteresPendienteModal";
import { DeudaActividadModal } from "@/components/control/DeudaActividadModal";
import { RegistrarPagoModal, type PagoPreset } from "@/components/dashboard/RegistrarPagoModal";
import { QuitarSocioModal } from "@/components/dashboard/QuitarSocioModal";
import {
  hojaControl,
  totalConcepto,
  unirMatrices,
  type ColumnaControl,
  type FilaControl,
} from "@/lib/natillera/controlPagos";

type Pestana = "ahorro" | "actividades" | "prestamos";

const VERDE = "bg-[var(--color-success)]/15 text-[#2e6b4c]";
const CELESTE = "bg-[#dde8f3] text-[#2c4f72]";
const ROJO = "bg-[var(--color-destructive)]/10 text-[#8a2f28]";
const AZUL = "bg-[var(--color-primary)]/10 text-[var(--color-primary)]";
const NARANJA = "bg-[var(--color-warning)]/20 text-[#7a4a10] font-semibold";

const PESTANAS: Record<
  Pestana,
  { etiqueta: string; titulo: string; descripcion: string; columnas: ColumnaControl[]; totalCombinado: boolean }
> = {
  ahorro: {
    etiqueta: "Ahorro / Rifa chance",
    titulo: "Ahorro y rifa chance",
    descripcion: "Cada mes: ahorro (A) y rifa chance (R). En naranja: pendiente (sin pago). Clic en una celda para registrar el pago de ese mes.",
    columnas: [
      { concepto: "AHORRO", letra: "A", nombre: "Ahorro", tono: VERDE, registrable: true, editable: true, pendienteSiVacia: true },
      { concepto: "RIFA_CHANCE", letra: "R", nombre: "Rifa chance", tono: CELESTE, registrable: true, editable: true, pendienteSiVacia: true },
    ],
    totalCombinado: true,
  },
  actividades: {
    etiqueta: "Actividades",
    titulo: "Actividades",
    descripcion:
      "Cada mes: lo pagado en actividades (Act.) y lo que quedó debiendo (Debe, se descuenta en la liquidación). Clic en una celda de Act. para registrar un pago o de Debe para cargar una deuda.",
    columnas: [
      { concepto: "ACTIVIDADES", letra: "Act", nombre: "Actividades pagadas", tono: VERDE, registrable: true, editable: true, pendienteSiVacia: true },
      { concepto: "DEUDA_ACTIVIDADES", letra: "Debe", nombre: "Actividades que debe", tono: NARANJA, registrable: true, editable: false },
    ],
    totalCombinado: false,
  },
  prestamos: {
    etiqueta: "Préstamos / Intereses",
    titulo: "Préstamos, abonos e intereses",
    descripcion:
      "Cada mes: préstamo entregado (P), abono a capital (Ab), intereses pagados (Int.) e intereses que quedó debiendo (Debe, se descuentan en la liquidación). Clic en una celda de Debe para registrar un interés que no pagó.",
    columnas: [
      { concepto: "PRESTAMO", letra: "P", nombre: "Préstamo", tono: ROJO, registrable: true, editable: false },
      { concepto: "ABONO_PRESTAMO", letra: "Ab", nombre: "Abono capital", tono: AZUL, registrable: true, editable: false },
      { concepto: "INTERESES_PRESTAMO", letra: "Int.", nombre: "Intereses pagados", tono: VERDE, registrable: true, editable: false },
      { concepto: "INTERES_PENDIENTE", letra: "Debe", nombre: "Intereses que debe (no pagó)", tono: NARANJA, registrable: true, editable: false },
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
  const [celda, setCelda] = useState<{ socioId: number; mes: string; concepto: string } | null>(null);
  // Préstamo en efectivo desde una celda de la columna P.
  const [prestamoNuevo, setPrestamoNuevo] = useState<{ socioId: number; mes: string } | null>(null);
  // Intereses pendientes de pago (columna IP).
  const [interesPend, setInteresPend] = useState<{ socioId: number; mes: string } | null>(null);
  // Deuda de actividades (columna Debe de Actividades).
  const [deudaAct, setDeudaAct] = useState<{ socioId: number; mes: string } | null>(null);
  const tasas = useApi(() => api.tasasPrestamo(), []);
  // Retirados: ocultos salvo que se pidan; desde el nombre se quita a un socio.
  const [verRetirados, setVerRetirados] = useState(false);
  const [aQuitar, setAQuitar] = useState<Socio | null>(null);
  // Socios ya revisados (fila en verde). null: falta supabase-socios-listos.sql.
  const listosQ = useApi(() => api.sociosListos(), []);
  const [listos, setListos] = useState<Set<number> | null>(null);
  const [ocultarListos, setOcultarListos] = useState(false);
  const [errorListo, setErrorListo] = useState<string | null>(null);
  const listosVista = listos ?? listosQ.data ?? null;
  async function marcarListo(socioId: number, listo: boolean) {
    const antes = listosVista;
    const nuevo = new Set(antes ?? []);
    if (listo) nuevo.add(socioId);
    else nuevo.delete(socioId);
    setListos(nuevo);
    setErrorListo(null);
    try {
      await api.marcarListo(socioId, listo);
    } catch (e) {
      setListos(antes);
      setErrorListo(e instanceof Error ? e.message : String(e));
    }
  }

  const socios = useApi(() => api.socios(), []);
  const periodos = useApi(() => api.periodos(), []);
  const datos = useApi(
    () =>
      Promise.all([
        api.matrizAhorro(),
        api.matrizConcepto("RIFA_CHANCE"),
        api.matrizActividades(),
        api.matrizConcepto("PRESTAMO"),
        api.matrizConcepto("ABONO_PRESTAMO"),
        api.matrizConcepto("INTERESES_PRESTAMO"),
        api.ahorrosBloqueados(),
        api.matrizInteresesPendientes(),
        api.matrizDeudaActividades(),
      ]),
    [],
  );
  const [ahorro, rifa, actividades, prestamo, abonos, intereses, bloqueados, pendientesIP, deudaActividades] =
    datos.data ?? [];
  const meses = ahorro?.meses ?? [];

  const sociosPorId = useMemo(() => new Map<number, Socio>((socios.data ?? []).map((s) => [s.id, s])), [socios.data]);
  const periodoPorNombre = useMemo(
    () => new Map<string, Periodo>((periodos.data ?? []).map((p) => [p.nombre, p])),
    [periodos.data],
  );

  // Ahorro bloqueado (no suma) por socio y mes: se marca con candado en la tabla.
  const bloqueadoPor = useMemo(() => {
    const nombrePeriodo = new Map((periodos.data ?? []).map((p) => [p.id, p.nombre]));
    const m = new Map<string, number>();
    for (const b of bloqueados ?? []) {
      const mes = b.periodo_id != null ? nombrePeriodo.get(b.periodo_id) : undefined;
      if (mes) m.set(`${b.socio_id}|${mes}`, (m.get(`${b.socio_id}|${mes}`) ?? 0) + b.valor);
    }
    return m;
  }, [bloqueados, periodos.data]);
  const totalBloqueado = (bloqueados ?? []).reduce((t, b) => t + b.valor, 0);
  const conBloqueo = useMemo(() => new Set((bloqueados ?? []).map((b) => b.socio_id)), [bloqueados]);
  const conPrestamos = useMemo(
    () =>
      new Set(
        [prestamo, abonos, intereses, pendientesIP].flatMap((m) => (m?.socios ?? []).filter((s) => s.total > 0).map((s) => s.socio_id)),
      ),
    [prestamo, abonos, intereses, pendientesIP],
  );

  // Todos los socios activos (para registrar los meses en blanco y préstamos en
  // efectivo a quien aún no tiene ninguno). Los retirados con algo, solo si se pide.
  const tablas = useMemo<Record<Pestana, FilaControl[]>>(() => {
    const persona = (id: number) => sociosPorId.get(id)?.tipo === "persona";
    const activoOConValores = (id: number, con: boolean) =>
      persona(id) && (sociosPorId.get(id)?.estado !== "inactivo" || (verRetirados && con));
    return {
      ahorro: unirMatrices(
        [
          { concepto: "AHORRO", matriz: ahorro },
          { concepto: "RIFA_CHANCE", matriz: rifa },
        ],
        // Un retirado con todo su ahorro bloqueado sigue apareciendo para poder desbloquearlo.
        (id, con) => activoOConValores(id, con || conBloqueo.has(id)),
      ),
      actividades: unirMatrices(
        [
          { concepto: "ACTIVIDADES", matriz: actividades },
          { concepto: "DEUDA_ACTIVIDADES", matriz: deudaActividades },
        ],
        activoOConValores,
      ),
      prestamos: unirMatrices(
        [
          // Ahorro solo aporta la lista de socios (no es columna de esta tabla).
          { concepto: "_SOCIOS", matriz: ahorro },
          { concepto: "PRESTAMO", matriz: prestamo },
          { concepto: "ABONO_PRESTAMO", matriz: abonos },
          { concepto: "INTERESES_PRESTAMO", matriz: intereses },
          { concepto: "INTERES_PENDIENTE", matriz: pendientesIP },
        ],
        (id) => activoOConValores(id, conPrestamos.has(id)),
      ),
    };
  }, [ahorro, rifa, actividades, prestamo, abonos, intereses, sociosPorId, conBloqueo, conPrestamos, verRetirados, pendientesIP, deudaActividades]);

  const config = PESTANAS[pestana];
  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return tablas[pestana].filter(
      (f) => (!q || f.nombre.toLowerCase().includes(q)) && !(ocultarListos && listosVista?.has(f.socio_id)),
    );
  }, [tablas, pestana, busqueda, ocultarListos, listosVista]);
  const nListos = listosVista ? tablas[pestana].filter((f) => listosVista.has(f.socio_id)).length : 0;

  const resumen: ItemResumen[] = (() => {
    const t = (c: string) => totalConcepto(tablas[pestana], c);
    const nSocios = { label: "Socios", valor: String(tablas[pestana].length) };
    if (pestana === "ahorro") {
      return [
        { label: "Total ahorrado", valor: formatCOPCompacto(t("AHORRO")) },
        { label: "Rifa chance", valor: formatCOPCompacto(t("RIFA_CHANCE")), detalle: `${Math.round(t("RIFA_CHANCE") / 5000)} boletas de $5.000` },
        { label: "Ahorro + rifa", valor: formatCOPCompacto(t("AHORRO") + t("RIFA_CHANCE")) },
        totalBloqueado > 0
          ? { label: "Ahorro bloqueado", valor: formatCOPCompacto(totalBloqueado), detalle: `${(bloqueados ?? []).length} pago(s) · no suman` }
          : nSocios,
      ];
    }
    if (pestana === "actividades")
      return [
        { label: "Total actividades", valor: formatCOPCompacto(t("ACTIVIDADES")) },
        { label: "Deben de actividades", valor: formatCOPCompacto(t("DEUDA_ACTIVIDADES")), detalle: "se descuenta en la liquidación" },
        nSocios,
      ];
    return [
      { label: "Prestado", valor: formatCOPCompacto(t("PRESTAMO")) },
      { label: "Abonado a capital", valor: formatCOPCompacto(t("ABONO_PRESTAMO")) },
      { label: "Intereses pagados", valor: formatCOPCompacto(t("INTERESES_PRESTAMO")) },
      { label: "Intereses pendientes", valor: formatCOPCompacto(t("INTERES_PENDIENTE")), detalle: "se descuentan en la liquidación" },
      { label: "Socios con préstamo", valor: String(tablas.prestamos.filter((f) => conPrestamos.has(f.socio_id)).length) },
    ];
  })();

  // Socios para repartir un pago: personas, activos primero en orden alfabético.
  const sociosReparto = useMemo(
    () =>
      (socios.data ?? [])
        .filter((s) => s.tipo === "persona")
        .sort((a, b) => Number(a.estado === "inactivo") - Number(b.estado === "inactivo") || a.nombre.localeCompare(b.nombre, "es")),
    [socios.data],
  );
  const nRetirados = (socios.data ?? []).filter((s) => s.tipo === "persona" && s.estado === "inactivo").length;
  const columnaDe = (concepto: string) => config.columnas.find((c) => c.concepto === concepto);

  /** Con valor: ver y corregir sus pagos. Vacía: registrar un pago nuevo. */
  function abrirCelda(socioId: number, mes: string, concepto: string, valorActual: number) {
    if (concepto === "INTERES_PENDIENTE") return setInteresPend({ socioId, mes });
    if (concepto === "DEUDA_ACTIVIDADES") return setDeudaAct({ socioId, mes });
    if (valorActual > 0) setCelda({ socioId, mes, concepto });
    else registrar(socioId, mes, concepto);
  }

  function registrar(socioId: number, mes: string, concepto: string) {
    if (concepto === "PRESTAMO") return setPrestamoNuevo({ socioId, mes });
    const periodo = periodoPorNombre.get(mes);
    const socio = sociosPorId.get(socioId);
    const nombre = columnaDe(concepto)?.nombre ?? concepto;
    setPreset({
      socio_id: socioId,
      concepto,
      valor: concepto === "AHORRO" ? socio?.cuota_sostenimiento ?? 0 : 0,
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
          {nRetirados > 0 && (
            <label
              className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]"
              title="Mientras estén ocultos, sus pagos no se cuentan en los totales de la tabla."
            >
              <input type="checkbox" checked={verRetirados} onChange={(e) => setVerRetirados(e.target.checked)} />
              Ver retirados ({nRetirados})
            </label>
          )}
          {listosVista && (
            <label
              className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]"
              title="Con el ✓ al lado del nombre marcas al socio como listo: su fila queda en verde."
            >
              <input type="checkbox" checked={ocultarListos} onChange={(e) => setOcultarListos(e.target.checked)} />
              Ocultar listos ({nListos} de {tablas[pestana].length})
            </label>
          )}
          {errorListo && <p className="w-full text-xs text-[var(--color-destructive)]">{errorListo}</p>}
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
        bloqueadoDe={(socioId, concepto, mes) => (concepto === "AHORRO" ? bloqueadoPor.get(`${socioId}|${mes}`) ?? 0 : 0)}
        onCelda={abrirCelda}
        onSocio={(id) => setAQuitar(sociosPorId.get(id) ?? null)}
        listos={listosVista}
        onListo={listosVista ? (id, listo) => void marcarListo(id, listo) : undefined}
      />
      {celda && periodoPorNombre.get(celda.mes) && (
        <PagosCeldaModal
          socio={{ id: celda.socioId, nombre: sociosPorId.get(celda.socioId)?.nombre ?? "" }}
          concepto={celda.concepto}
          nombreConcepto={columnaDe(celda.concepto)?.nombre ?? celda.concepto}
          periodo={periodoPorNombre.get(celda.mes)!}
          editable={columnaDe(celda.concepto)?.editable ?? false}
          registrable={columnaDe(celda.concepto)?.registrable ?? false}
          socios={sociosReparto}
          periodos={periodos.data ?? []}
          onCerrar={() => setCelda(null)}
          onCambio={() => {
            datos.reload();
            socios.reload();
          }}
          ahorroSocio={
            celda.concepto === "AHORRO"
              ? {
                  queSuma: sociosPorId.get(celda.socioId)?.ahorro ?? 0,
                  bloqueado: (bloqueados ?? [])
                    .filter((b) => b.socio_id === celda.socioId)
                    .reduce((r, b) => ({ pagos: r.pagos + 1, valor: r.valor + b.valor }), { pagos: 0, valor: 0 }),
                }
              : undefined
          }
          onRegistrar={() => {
            setCelda(null);
            registrar(celda.socioId, celda.mes, celda.concepto);
          }}
        />
      )}
      <QuitarSocioModal
        conservarAhorro
        socio={aQuitar}
        onClose={() => setAQuitar(null)}
        onHecho={() => {
          socios.reload();
          datos.reload();
        }}
      />
      {deudaAct && periodoPorNombre.get(deudaAct.mes) && (
        <DeudaActividadModal
          socio={{ id: deudaAct.socioId, nombre: sociosPorId.get(deudaAct.socioId)?.nombre ?? "" }}
          periodo={periodoPorNombre.get(deudaAct.mes)!}
          onClose={() => setDeudaAct(null)}
          onCambio={datos.reload}
        />
      )}
      {interesPend && periodoPorNombre.get(interesPend.mes) && (
        <InteresPendienteModal
          socio={{ id: interesPend.socioId, nombre: sociosPorId.get(interesPend.socioId)?.nombre ?? "" }}
          periodo={periodoPorNombre.get(interesPend.mes)!}
          tasa={tasas.data?.socios ?? null}
          onClose={() => setInteresPend(null)}
          onCambio={datos.reload}
        />
      )}
      {prestamoNuevo && periodoPorNombre.get(prestamoNuevo.mes) && (
        <PrestamoEfectivoModal
          socio={{ id: prestamoNuevo.socioId, nombre: sociosPorId.get(prestamoNuevo.socioId)?.nombre ?? "" }}
          periodo={periodoPorNombre.get(prestamoNuevo.mes)!}
          tasa={tasas.data?.socios ?? null}
          onClose={() => setPrestamoNuevo(null)}
          onGuardado={datos.reload}
        />
      )}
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
          accionAlterna={
            // Desde la columna de intereses pagados: si no pagó, va a "Debe".
            preset.concepto === "INTERESES_PRESTAMO" && preset.socio_id != null && preset.periodo_id != null
              ? {
                  etiqueta: "¿No pagó los intereses? Registrarlos como deuda (se descuentan en la liquidación) →",
                  onClick: () => {
                    const mes = (periodos.data ?? []).find((x) => x.id === preset.periodo_id)?.nombre;
                    setPreset(null);
                    if (mes) setInteresPend({ socioId: Number(preset.socio_id), mes });
                  },
                }
              : undefined
          }
        />
      )}
    </InformeLayout>
  );
}
