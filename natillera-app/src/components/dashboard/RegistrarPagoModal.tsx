import { useEffect, useMemo, useState } from "react";
import { CircleCheck, AlertCircle, Search, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCOP, formatFechaCorta, parseCOP } from "@/lib/natillera/format";
import {
  api,
  USA_SUPABASE,
  type Socio,
  type Periodo,
} from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import {
  ModoSalida,
  PremioDesdeBanco,
} from "@/components/actividades/PremioDesdeBanco";
import { PagosSinBanco } from "@/components/dashboard/PagosSinBanco";
import {
  LineaDesgloseFila,
  type LineaPago,
} from "@/components/dashboard/LineaDesgloseFila";
import {
  actividadPorDefecto,
  actividadesDelConcepto,
  esConceptoConActividad,
  vincularAportes,
} from "@/components/actividades/ActividadDeLinea";
import { periodoDeActividad, periodoPorCorte } from "@/lib/dashboard/periodos";

const CONCEPTOS = [
  { key: "AHORRO", label: "Ahorro" },
  { key: "ACTIVIDADES", label: "Actividades" },
  { key: "RIFA_CHANCE", label: "Rifa chance" },
  { key: "ABONO_PRESTAMO", label: "Abono a préstamo" },
  { key: "INTERESES_PRESTAMO", label: "Intereses préstamo" },
  { key: "MULTA", label: "Multa" },
  { key: "PRESTAMO", label: "Desembolso préstamo" },
];

export interface PagoPreset {
  socio_id?: number | null;
  concepto?: string;
  valor?: number; // total del movimiento del extracto
  fecha_pago?: string;
  periodo_id?: number | null;
  notas?: string;
  extracto_id?: number | null;
  /** Sentido del movimiento del banco: entra (ingreso) o sale (egreso). */
  direccion?: "ingreso" | "egreso";
  origen_contexto?: string;
  /** Desglose propuesto (p. ej. por la IA): llega ya armado, listo para corregir. */
  lineas?: { concepto: string; valor: number }[];
}

/** Préstamo entregado sale de la natillera; todo lo demás entra. */
const sentidoDe = (concepto: string): "ingreso" | "egreso" =>
  concepto === "PRESTAMO" ? "egreso" : "ingreso";

type Linea = LineaPago;

interface Props {
  open: boolean;
  onClose: () => void;
  onGuardado?: () => void;
  preset: PagoPreset;
  titulo?: string;
  /** Botón arriba para otra acción (p. ej. "No lo pagó: registrarlo como pendiente"). */
  accionAlterna?: { etiqueta: string; onClick: () => void };
}

let idSeq = 1;

export function RegistrarPagoModal({
  open,
  onClose,
  onGuardado,
  preset,
  titulo,
  accionAlterna,
}: Props) {
  const socios = useApi(() => api.socios(), []);
  const periodos = useApi(() => api.periodos(), []);

  const [socioId, setSocioId] = useState<string>("");
  const [fecha, setFecha] = useState<string>("");
  const [periodoId, setPeriodoId] = useState<string>("");
  const [notasGlobal, setNotasGlobal] = useState<string>("");
  const [busqueda, setBusqueda] = useState<string>("");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  // Salida del banco: desglose normal o pago de un premio de rifa polla / actividad.
  const [modo, setModo] = useState<"desglose" | "premio">("desglose");
  // Rifa polla / actividad elegida a mano para cada línea (si no, la propuesta).
  const [actividadDe, setActividadDe] = useState<Record<number, string>>({});
  // El pago incluye a otros socios (p. ej. la mamá paga por el hijo): cada línea dice de quién es.
  const [variosSocios, setVariosSocios] = useState(false);

  // Desde un movimiento del banco el pago SE DESGLOSA antes de registrarse:
  // no se supone ningún concepto. Una salida arranca con el préstamo entregado.
  // El desglose cuadra por NETO: los conceptos en el sentido del movimiento
  // suman y los del sentido contrario restan (p. ej. préstamo 450.000 −
  // intereses descontados 50.000 = salen 400.000).
  const desdeExtracto = preset.extracto_id != null;
  const direccion =
    preset.direccion ?? (preset.concepto === "PRESTAMO" ? "egreso" : "ingreso");
  const esEgreso = direccion === "egreso";
  const conceptosValidos = CONCEPTOS;
  // Aportes que se unen como boleta a la rifa polla o actividad del mes (solo nube).
  const conActividades = USA_SUPABASE && !esEgreso;
  const actividadesQ = useApi(
    () => (conActividades ? api.listarActividades() : Promise.resolve([])),
    [conActividades],
  );
  const signo = (concepto: string) =>
    !desdeExtracto || !concepto || sentidoDe(concepto) === direccion ? 1 : -1;

  // Al abrir: datos del movimiento y desglose vacío. Solo depende de open/preset,
  // para no borrar lo que la persona ya escribió cuando terminan de cargar otros datos.
  useEffect(() => {
    if (!open) return;
    setSocioId(preset.socio_id ? String(preset.socio_id) : "");
    setFecha(preset.fecha_pago || new Date().toISOString().slice(0, 10));
    setNotasGlobal(preset.notas || "");
    setBusqueda("");
    setError(null);
    setOk(null);
    setModo("desglose");
    setActividadDe({});
    setVariosSocios(false);
    setPeriodoId(preset.periodo_id ? String(preset.periodo_id) : "");
    if (preset.lineas && preset.lineas.length > 0) {
      setLineas(
        preset.lineas.map((l) => ({
          id: idSeq++,
          concepto: l.concepto,
          valor: String(l.valor),
        })),
      );
      return;
    }
    const armada = !desdeExtracto || esEgreso;
    setLineas([
      {
        id: idSeq++,
        concepto: armada ? preset.concepto || "AHORRO" : "",
        valor: armada && preset.valor ? String(preset.valor) : "",
      },
    ]);
  }, [open, preset, desdeExtracto, esEgreso]);

  // Periodo sugerido por el corte (un pago del 1-sep es de AGOSTO), solo si aún no hay uno elegido.
  useEffect(() => {
    if (!open || !periodos.data || preset.periodo_id) return;
    setPeriodoId((actual) => {
      if (actual) return actual;
      const iso = preset.fecha_pago || new Date().toISOString().slice(0, 10);
      const match = periodoPorCorte(iso, periodos.data!);
      return match ? String(match.id) : "";
    });
  }, [open, periodos.data, preset.periodo_id, preset.fecha_pago]);

  const sugeridoId = preset.socio_id ? String(preset.socio_id) : "";
  const sociosFiltrados = useMemo(() => {
    // Socios y referidos (estos últimos pagan intereses y abonos de sus préstamos).
    // Los retirados (inactivos) no aparecen, salvo que vengan sugeridos o ya elegidos.
    const lista = (socios.data ?? []).filter(
      (s) =>
        (s.tipo === "persona" || s.tipo === "referido") &&
        (s.estado !== "inactivo" ||
          String(s.id) === sugeridoId ||
          String(s.id) === socioId),
    );
    // El sugerido y el ya elegido van siempre arriba, aunque no coincidan con la búsqueda.
    const fijos = [sugeridoId, socioId]
      .filter((id, i, arr) => id && arr.indexOf(id) === i)
      .map((id) => lista.find((s) => String(s.id) === id))
      .filter((s): s is Socio => !!s);
    const q = busqueda.trim().toLowerCase().replace(/^#/, "");
    const coinciden = lista.filter(
      (s) =>
        !fijos.includes(s) &&
        (!q || s.nombre.toLowerCase().includes(q) || String(s.id) === q),
    );
    return [...fijos, ...coinciden];
  }, [socios.data, busqueda, sugeridoId, socioId]);

  // "¿De quién?": todos los socios y referidos activos (no depende de "Buscar socio").
  const sociosLinea = useMemo(
    () =>
      (socios.data ?? [])
        .filter(
          (s) =>
            (s.tipo === "persona" || s.tipo === "referido") &&
            s.estado !== "inactivo",
        )
        .filter((s) => String(s.id) !== socioId)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [socios.data, socioId],
  );

  const socioSel = (socios.data ?? []).find((s) => String(s.id) === socioId);
  // Solo un movimiento del banco fija un total a cuadrar. Sin banco (p. ej. desde
  // Control de pagos) el valor del preset es apenas una sugerencia para la línea.
  const totalObjetivo = desdeExtracto ? (preset.valor ?? 0) : 0;
  const totalAsignado = lineas.reduce(
    (a, l) => a + signo(l.concepto) * parseCOP(l.valor),
    0,
  );
  const hayEnSentido = lineas.some(
    (l) =>
      l.concepto &&
      sentidoDe(l.concepto) === direccion &&
      parseCOP(l.valor) > 0,
  );
  const restante = totalObjetivo - totalAsignado;

  // Mes de cada línea: el suyo (puede pagar hoy lo de meses atrás) o el general.
  const listaPeriodos = periodos.data ?? [];
  const periodoPorId = (id: string) =>
    listaPeriodos.find((p) => String(p.id) === id);
  const mesElegido = (l: Linea) => l.periodoId || periodoId;
  const opcionesDe = (concepto: string) =>
    esConceptoConActividad(concepto)
      ? actividadesDelConcepto(concepto, actividadesQ.data ?? [])
      : [];
  // Rifa polla / actividad: la elegida a mano, o la del mes de la línea.
  const actividadElegida = (l: Linea): string => {
    if (!esConceptoConActividad(l.concepto)) return "";
    if (l.id in actividadDe) return actividadDe[l.id];
    const d = actividadPorDefecto(
      l.concepto,
      opcionesDe(l.concepto),
      periodoPorId(mesElegido(l)),
      listaPeriodos,
    );
    return d ? String(d.id) : "";
  };
  // Mes en que queda la línea: el de su rifa polla o actividad, si tiene; si no, el elegido.
  const periodoDeLinea = (l: Linea) => {
    const actId = conActividades ? actividadElegida(l) : "";
    const act = actId
      ? opcionesDe(l.concepto).find((a) => String(a.id) === actId)
      : undefined;
    return (
      (act && periodoDeActividad(act, listaPeriodos)) ||
      periodoPorId(mesElegido(l))
    );
  };
  const mesDe = (l: Linea) => String(periodoDeLinea(l)?.id ?? "");

  // Socio de cada línea: el suyo, o el principal (el que paga).
  const socioDe = (l: Linea) => (variosSocios && l.socioId) || socioId;
  // Una línea se repite si coinciden concepto, socio y mes (el ahorro de agosto
  // y el de septiembre pueden ir en el mismo pago).
  const claveDe = (l: Linea) => `${l.concepto}|${socioDe(l)}|${mesDe(l)}`;
  // Los atajos agregan para el socio de la última línea (si el pago es de varios).
  const socioAtajo = variosSocios
    ? (lineas[lineas.length - 1]?.socioId ?? "")
    : "";

  function addLinea(conceptoInicial = "", valorInicial = "") {
    setLineas((prev) => {
      // Si hay una línea vacía sin concepto, se reutiliza en vez de agregar otra.
      const vacia = prev.find((l) => !l.concepto && parseCOP(l.valor) === 0);
      if (vacia && conceptoInicial) {
        return prev.map((l) =>
          l.id === vacia.id ? { ...l, concepto: conceptoInicial } : l,
        );
      }
      return [
        ...prev,
        {
          id: idSeq++,
          concepto: conceptoInicial,
          valor: valorInicial,
          socioId: socioAtajo,
        },
      ];
    });
  }

  const nombreSocio = (id: string) =>
    (socios.data ?? []).find((s) => String(s.id) === id)?.nombre ?? `#${id}`;
  const repetida = lineas.find(
    (l, i) =>
      l.concepto && lineas.findIndex((o) => claveDe(o) === claveDe(l)) !== i,
  );
  const sinConcepto = lineas.some((l) => !l.concepto && parseCOP(l.valor) > 0);
  const sinValor = lineas.some((l) => l.concepto && parseCOP(l.valor) === 0);
  // Desde el banco, el desglose debe cuadrar exacto con el movimiento.
  const faltaCuadrar =
    desdeExtracto && totalObjetivo > 0 && totalAsignado !== totalObjetivo;
  // Abonos e intereses: su socio debe tener un préstamo activo (o uno nuevo en este pago).
  const esPagoPrestamo = (c: string) =>
    c === "ABONO_PRESTAMO" || c === "INTERESES_PRESTAMO";
  const conPrestamoNuevo = new Set(
    lineas.filter((l) => l.concepto === "PRESTAMO").map((l) => socioDe(l)),
  );
  const idsPagoPrestamo = [
    ...new Set(
      lineas
        .filter(
          (l) =>
            l.transaccionId == null &&
            esPagoPrestamo(l.concepto) &&
            socioDe(l) &&
            !conPrestamoNuevo.has(socioDe(l)),
        )
        .map((l) => socioDe(l)),
    ),
  ].sort();
  const prestamosQ = useApi(
    () =>
      USA_SUPABASE && idsPagoPrestamo.length > 0
        ? api.prestamosActivos(idsPagoPrestamo.map(Number))
        : Promise.resolve(null),
    [idsPagoPrestamo.join(",")],
  );
  const sinPrestamo = prestamosQ.data
    ? idsPagoPrestamo.find(
        (id) => !prestamosQ.data!.some((p) => p.socio_id === Number(id)),
      )
    : undefined;
  // Un abono solo va solo a préstamos entregados antes de la fecha del pago.
  const prestamosDelSocio = (l: Linea) =>
    (prestamosQ.data ?? []).filter((p) => String(p.socio_id) === socioDe(l));
  const todosPosteriores = (l: Linea) => {
    const lista = prestamosDelSocio(l);
    return (
      lista.length > 0 &&
      !!fecha &&
      lista.every((p) => !!p.fecha_desembolso && p.fecha_desembolso > fecha)
    );
  };
  // Con varios préstamos activos (o si todos son posteriores a la fecha) se
  // elige a cuál va; si no, el más antiguo con saldo.
  const prestamosDe = (l: Linea) => {
    if (l.transaccionId != null || !esPagoPrestamo(l.concepto))
      return undefined;
    const lista = prestamosDelSocio(l);
    return lista.length > 1 || todosPosteriores(l) ? lista : undefined;
  };
  const abonoAntesDelPrestamo = lineas.find(
    (l) =>
      l.transaccionId == null &&
      l.concepto === "ABONO_PRESTAMO" &&
      !l.prestamoId &&
      todosPosteriores(l),
  );
  const lineaSinPrestamo = sinPrestamo
    ? lineas.find(
        (l) => esPagoPrestamo(l.concepto) && socioDe(l) === sinPrestamo,
      )
    : undefined;

  const motivoBloqueo = repetida
    ? `${CONCEPTOS.find((c) => c.key === repetida.concepto)?.label ?? repetida.concepto} de ${nombreSocio(
        socioDe(repetida),
      )}${periodoDeLinea(repetida) ? ` de ${periodoDeLinea(repetida)!.nombre}` : ""} está repetido: ${
        variosSocios
          ? "cámbiale el socio («¿De quién?») o el mes, o déjalo en una sola línea."
          : "cámbiale el mes, o marca «Incluye a otros socios» si es de otra persona."
      }`
    : lineaSinPrestamo
      ? `${nombreSocio(sinPrestamo!)} no tiene un préstamo activo al cual aplicar ${
          lineaSinPrestamo.concepto === "ABONO_PRESTAMO"
            ? "el abono"
            : "los intereses"
        }: regístralo en Préstamos o cambia el concepto.`
      : abonoAntesDelPrestamo
        ? (() => {
            const lista = prestamosDelSocio(abonoAntesDelPrestamo);
            const p = lista[0];
            return `${lista.length === 1 ? `El préstamo de ${nombreSocio(socioDe(abonoAntesDelPrestamo))} (#${p.id}) se entregó el ${formatFechaCorta(p.fecha_desembolso)}` : `Los préstamos de ${nombreSocio(socioDe(abonoAntesDelPrestamo))} se entregaron`}, después de la fecha de este pago (${formatFechaCorta(fecha)}). Si el abono es de ahora, cambia la fecha o el mes del pago; si no, elige el préstamo en «¿A qué préstamo?».`;
          })()
        : sinConcepto
          ? "Elige el concepto de cada valor."
          : sinValor
            ? "Escribe el valor de cada concepto o quita la línea."
            : desdeExtracto && !hayEnSentido && lineas.some((l) => l.concepto)
              ? esEgreso
                ? "En una salida del banco debe haber un préstamo entregado; lo descontado (intereses, cuotas) va restando."
                : "En una entrada del banco debe haber al menos un concepto que entre (ahorro, actividades, abono…)."
              : faltaCuadrar
                ? restante > 0
                  ? `Faltan ${formatCOP(restante)} por repartir entre los conceptos.`
                  : `El desglose se pasa por ${formatCOP(-restante)}.`
                : null;

  function updateLinea(id: number, patch: Partial<Linea>) {
    setLineas((prev) =>
      prev.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    );
    // Al cambiar el mes, la rifa polla / actividad vuelve a ser la de ese mes.
    if (patch.periodoId !== undefined) {
      setActividadDe((prev) => {
        const { [id]: _quitada, ...resto } = prev;
        return resto;
      });
    }
  }

  function removeLinea(id: number) {
    setLineas((prev) =>
      prev.length > 1 ? prev.filter((l) => l.id !== id) : prev,
    );
  }

  function autocompletar() {
    // Pone el "restante" en la última línea vacía o la última.
    if (restante <= 0) return;
    const editables = lineas.filter((l) => l.transaccionId == null);
    const ultimaVacia = [...editables]
      .reverse()
      .find((l) => parseCOP(l.valor) === 0);
    if (ultimaVacia) {
      updateLinea(ultimaVacia.id, {
        valor: String(parseCOP(ultimaVacia.valor) + restante),
      });
    } else if (editables.length > 0) {
      const ultima = editables[editables.length - 1];
      updateLinea(ultima.id, {
        valor: String(parseCOP(ultima.valor) + restante),
      });
    }
  }

  // Cuánto va para cada socio (solo se muestra si el pago es de varios).
  const porSocio = [...new Set(lineas.filter((l) => l.concepto).map(socioDe))]
    .filter(Boolean)
    .map((id) => ({
      id,
      total: lineas
        .filter((l) => l.concepto && socioDe(l) === id)
        .reduce((t, l) => t + signo(l.concepto) * parseCOP(l.valor), 0),
    }));

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(null);
    if (!socioId) return setError("Elige un socio");
    if (motivoBloqueo) return setError(motivoBloqueo);
    // Las líneas que se envían, en el mismo orden que `preparadas`.
    const lineasPreparadas = lineas.filter(
      (l) => l.concepto && parseCOP(l.valor) > 0,
    );
    const preparadas = lineasPreparadas.map((l) => ({
      concepto: l.concepto,
      valor: parseCOP(l.valor),
      transaccion_id: l.transaccionId,
      periodo_id:
        l.transaccionId == null ? (periodoDeLinea(l)?.id ?? null) : undefined,
      socio_id: Number(socioDe(l)),
      prestamo_id:
        prestamosDe(l) && l.prestamoId ? Number(l.prestamoId) : undefined,
    }));
    if (preparadas.length === 0)
      return setError("Ingresa al menos un concepto con su valor");

    setEnviando(true);
    try {
      const res = await api.crearDesglose({
        socio_id: Number(socioId),
        fecha_pago: fecha || undefined,
        periodo_id: periodoId ? Number(periodoId) : null,
        notas: notasGlobal || undefined,
        extracto_id: preset.extracto_id ?? null,
        lineas: preparadas,
      });
      // Cada aporte de Rifa chance o Actividades queda como boleta en su actividad del mes.
      // La actividad de cada aporte es la de la línea de la que salió.
      const lineaDe = (c: {
        concepto: string;
        socio_id: number;
        indice?: number;
      }) =>
        c.indice != null
          ? lineasPreparadas[c.indice]
          : lineas.find(
              (l) =>
                l.transaccionId == null &&
                l.concepto === c.concepto &&
                Number(socioDe(l)) === c.socio_id,
            );
      const faltaron = conActividades
        ? await vincularAportes(
            res.creadas ?? [],
            (c) => {
              const l = lineaDe(c);
              return l ? actividadElegida(l) : "";
            },
            opcionesDe,
            fecha || null,
          )
        : [];
      setOk(
        `Guardado ${res.ids.length} concepto${res.ids.length > 1 ? "s" : ""} · Total ${formatCOP(res.total)}`,
      );
      onGuardado?.();
      if (faltaron.length > 0) {
        setError(
          `El pago quedó guardado, pero falta la boleta en: ${faltaron.join("; ")}. Agrégala desde Actividades.`,
        );
      } else {
        setTimeout(() => onClose(), 900);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{titulo || "Registrar pago"}</DialogTitle>
          {preset.origen_contexto && (
            <DialogDescription className="text-xs">
              {preset.origen_contexto}
            </DialogDescription>
          )}
        </DialogHeader>
        {accionAlterna && (
          <button
            type="button"
            onClick={accionAlterna.onClick}
            className="w-full rounded-md border border-[var(--color-warning)]/60 bg-[var(--color-warning)]/10 px-3 py-2 text-left text-sm font-medium text-[#7a4a10] hover:bg-[var(--color-warning)]/20"
          >
            {accionAlterna.etiqueta}
          </button>
        )}

        {desdeExtracto && esEgreso && USA_SUPABASE && (
          <ModoSalida modo={modo} onModo={setModo} />
        )}

        {modo === "premio" && preset.extracto_id != null ? (
          <PremioDesdeBanco
            salida={{
              id: preset.extracto_id,
              monto: -(preset.valor ?? 0),
              fecha: preset.fecha_pago ?? null,
            }}
            onPagado={() => {
              onGuardado?.();
              onClose();
            }}
            onCancelar={onClose}
          />
        ) : (
          <form onSubmit={guardar} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Buscar socio</Label>
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-[var(--color-muted)]" />
                  <Input
                    className="pl-7"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="Nombre o número del socio…"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Socio *</Label>
                <select
                  className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-sm"
                  value={socioId}
                  onChange={(e) => setSocioId(e.target.value)}
                  required
                >
                  <option value="">— Elige —</option>
                  {sociosFiltrados.map((s: Socio) => (
                    <option key={s.id} value={s.id}>
                      #{s.id} · {s.nombre}
                      {s.tipo === "referido" ? " (referido)" : ""}
                      {String(s.id) === sugeridoId
                        ? " (sugerido)"
                        : String(s.id) === socioId
                          ? " (elegido)"
                          : ""}
                    </option>
                  ))}
                </select>
                {socioSel && (
                  <p className="text-xs text-[var(--color-muted)]">
                    Cuota base {formatCOP(socioSel.cuota_sostenimiento)} ·
                    aportado {formatCOP(socioSel.total_aportado)}
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Fecha</Label>
                <Input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label title="Mes que toma cada línea si no le cambias el mes">
                  Mes por defecto
                </Label>
                <select
                  className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-sm"
                  value={periodoId}
                  onChange={(e) => setPeriodoId(e.target.value)}
                >
                  <option value="">— Sin periodo —</option>
                  {(periodos.data ?? []).map((p: Periodo) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Notas generales</Label>
                <Input
                  value={notasGlobal}
                  onChange={(e) => setNotasGlobal(e.target.value)}
                  placeholder="Comentario del pago"
                  maxLength={200}
                />
              </div>
            </div>

            {conActividades && desdeExtracto && socioId && (
              <PagosSinBanco
                socioId={Number(socioId)}
                fecha={fecha}
                usados={
                  new Set(
                    lineas.flatMap((l) =>
                      l.transaccionId != null ? [l.transaccionId] : [],
                    ),
                  )
                }
                onUsar={(p) =>
                  setLineas((prev) => {
                    // Reemplaza una línea vacía si la hay; si no, agrega una.
                    const nueva: Linea = {
                      id: idSeq++,
                      concepto: p.concepto,
                      valor: String(p.valor),
                      transaccionId: p.id,
                    };
                    const vacia = prev.find(
                      (l) => !l.concepto && parseCOP(l.valor) === 0,
                    );
                    return vacia
                      ? prev.map((l) => (l.id === vacia.id ? nueva : l))
                      : [...prev, nueva];
                  })
                }
              />
            )}

            <div className="rounded-md border border-[var(--color-border)] p-3 space-y-3 bg-[var(--color-primary)]/[0.03]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <Label className="text-sm">Desglose del pago</Label>
                  <p className="text-[11px] text-[var(--color-muted)]">
                    {!desdeExtracto
                      ? "Distribuye el monto entre los conceptos que correspondan."
                      : esEgreso
                        ? "Pon el préstamo por su valor completo y agrega lo que se le descontó al socio (intereses, cuotas): resta. Se registra cuando el neto cuadra con lo que salió del banco."
                        : "Reparte el valor del movimiento entre sus conceptos. Se registra solo cuando el desglose cuadra exacto."}
                  </p>
                </div>
                {totalObjetivo > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <div className="text-right">
                      <div className="text-[10px] text-[var(--color-muted)]">
                        Total extracto
                      </div>
                      <div className="font-semibold tabular-nums">
                        {formatCOP(totalObjetivo)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[var(--color-muted)]">
                        {desdeExtracto ? "Neto" : "Asignado"}
                      </div>
                      <div
                        className={`font-semibold tabular-nums ${
                          totalAsignado === totalObjetivo
                            ? "text-[var(--color-success)]"
                            : "text-[var(--color-warning)]"
                        }`}
                      >
                        {formatCOP(totalAsignado)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-[var(--color-muted)]">
                        Falta
                      </div>
                      <div
                        className={`font-semibold tabular-nums ${
                          restante === 0
                            ? "text-[var(--color-success)]"
                            : "text-[var(--color-warning)]"
                        }`}
                      >
                        {formatCOP(restante)}
                      </div>
                    </div>
                    {restante > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={autocompletar}
                        className="h-7 px-2 text-[11px]"
                      >
                        Autocompletar
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {!esEgreso && socioId && (
                <label className="flex items-center gap-2 text-xs text-[var(--color-text)]">
                  <input
                    type="checkbox"
                    checked={variosSocios}
                    onChange={(e) => setVariosSocios(e.target.checked)}
                    className="size-4 accent-[var(--color-primary)]"
                  />
                  Incluye a otros socios (p. ej. la mamá paga por el hijo): cada
                  valor dice de quién es.
                </label>
              )}

              <div className="space-y-2">
                {lineas.map((l) => (
                  <LineaDesgloseFila
                    key={l.id}
                    linea={l}
                    conceptos={conceptosValidos}
                    repetida={!!repetida && claveDe(l) === claveDe(repetida)}
                    descuenta={signo(l.concepto) < 0}
                    esEgreso={esEgreso}
                    variosSocios={variosSocios}
                    socios={sociosLinea}
                    nombrePrincipal={socioSel?.nombre ?? "Socio elegido"}
                    periodos={listaPeriodos}
                    periodoGeneral={periodoPorId(periodoId)?.nombre ?? null}
                    mesLinea={mesDe(l)}
                    quitarDeshabilitado={lineas.length === 1}
                    prestamos={prestamosDe(l)}
                    actividad={
                      conActividades && l.transaccionId == null
                        ? {
                            opciones: opcionesDe(l.concepto),
                            valor: actividadElegida(l),
                            mes: periodoDeLinea(l)?.nombre,
                            onCambio: (id) =>
                              setActividadDe((prev) => ({
                                ...prev,
                                [l.id]: id,
                              })),
                          }
                        : undefined
                    }
                    onCambio={(patch) => updateLinea(l.id, patch)}
                    onQuitar={() => removeLinea(l.id)}
                  />
                ))}
                {/* Atajos: agregan una línea con el concepto ya elegido. */}
                <div className="flex flex-wrap gap-1.5">
                  {conceptosValidos.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => addLinea(c.key)}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] text-[var(--color-text)] hover:border-[var(--color-primary)]/60 hover:text-[var(--color-primary)]"
                    >
                      <Plus className="size-3" aria-hidden />
                      {c.label}
                    </button>
                  ))}
                </div>
                {variosSocios && porSocio.length > 1 && (
                  <p
                    className="text-[11px] text-[var(--color-muted)]"
                    aria-label="Por socio"
                  >
                    Por socio:{" "}
                    {porSocio.map((p, i) => (
                      <span key={p.id} className="tabular-nums">
                        {i > 0 && " · "}
                        <span className="font-medium text-[var(--color-text)]">
                          {nombreSocio(p.id)}
                        </span>{" "}
                        {formatCOP(p.total)}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </div>

            {desdeExtracto && (
              <div className="flex items-center gap-2 rounded-md border border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5 p-2">
                <Badge className="bg-[var(--color-primary)] text-white">
                  Extracto #{preset.extracto_id}
                </Badge>
                <span className="text-xs text-[var(--color-text)]">
                  Todos los conceptos del desglose quedan unidos a este
                  movimiento del banco.
                </span>
              </div>
            )}

            {motivoBloqueo && !error && (
              <p className="flex items-center gap-2 text-xs text-[var(--color-warning)]">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                {motivoBloqueo}
              </p>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-3">
                <AlertCircle className="size-4 text-[var(--color-destructive)] shrink-0 mt-0.5" />
                <p className="text-sm text-[var(--color-destructive)]">
                  {error}
                </p>
              </div>
            )}
            {ok && (
              <div className="flex items-center gap-2 rounded-md border border-[var(--color-success)]/40 bg-[var(--color-success)]/10 p-3">
                <CircleCheck className="size-4 text-[var(--color-success)]" />
                <p className="text-sm text-[var(--color-success)]">{ok}</p>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={enviando || !!motivoBloqueo || !socioId}
                className="bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)]"
              >
                {enviando ? "Guardando…" : "Registrar"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
