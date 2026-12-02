import { useEffect, useMemo, useState } from "react";
import { CircleCheck, AlertCircle, Search, Plus, X } from "lucide-react";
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
import { formatCOP, parseCOP } from "@/lib/natillera/format";
import { api, USA_SUPABASE, type Socio, type Periodo } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { ModoSalida, PremioDesdeBanco } from "@/components/actividades/PremioDesdeBanco";
import { PagosSinBanco } from "@/components/dashboard/PagosSinBanco";
import {
  ActividadDeLinea,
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

interface Linea {
  id: number;
  concepto: string;
  valor: string;
  /** Pago ya registrado sin banco que se une a este movimiento (no se crea otro). */
  transaccionId?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onGuardado?: () => void;
  preset: PagoPreset;
  titulo?: string;
}

let idSeq = 1;

export function RegistrarPagoModal({ open, onClose, onGuardado, preset, titulo }: Props) {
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
  // Rifa polla / actividad elegida a mano para cada concepto (si no, la propuesta).
  const [actividadDe, setActividadDe] = useState<Record<string, string>>({});

  // Desde un movimiento del banco el pago SE DESGLOSA antes de registrarse:
  // no se supone ningún concepto. Una salida arranca con el préstamo entregado.
  // El desglose cuadra por NETO: los conceptos en el sentido del movimiento
  // suman y los del sentido contrario restan (p. ej. préstamo 450.000 −
  // intereses descontados 50.000 = salen 400.000).
  const desdeExtracto = preset.extracto_id != null;
  const direccion = preset.direccion ?? (preset.concepto === "PRESTAMO" ? "egreso" : "ingreso");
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
    setPeriodoId(preset.periodo_id ? String(preset.periodo_id) : "");
    if (preset.lineas && preset.lineas.length > 0) {
      setLineas(preset.lineas.map((l) => ({ id: idSeq++, concepto: l.concepto, valor: String(l.valor) })));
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
        (s.estado !== "inactivo" || String(s.id) === sugeridoId || String(s.id) === socioId),
    );
    // El sugerido y el ya elegido van siempre arriba, aunque no coincidan con la búsqueda.
    const fijos = [sugeridoId, socioId]
      .filter((id, i, arr) => id && arr.indexOf(id) === i)
      .map((id) => lista.find((s) => String(s.id) === id))
      .filter((s): s is Socio => !!s);
    const q = busqueda.trim().toLowerCase().replace(/^#/, "");
    const coinciden = lista.filter(
      (s) => !fijos.includes(s) && (!q || s.nombre.toLowerCase().includes(q) || String(s.id) === q),
    );
    return [...fijos, ...coinciden];
  }, [socios.data, busqueda, sugeridoId, socioId]);

  const socioSel = (socios.data ?? []).find((s) => String(s.id) === socioId);
  const totalObjetivo = preset.valor ?? 0;
  const totalAsignado = lineas.reduce((a, l) => a + signo(l.concepto) * parseCOP(l.valor), 0);
  const hayEnSentido = lineas.some((l) => l.concepto && sentidoDe(l.concepto) === direccion && parseCOP(l.valor) > 0);
  const restante = totalObjetivo - totalAsignado;

  function addLinea(conceptoInicial = "", valorInicial = "") {
    setLineas((prev) => {
      // Si hay una línea vacía sin concepto, se reutiliza en vez de agregar otra.
      const vacia = prev.find((l) => !l.concepto && parseCOP(l.valor) === 0);
      if (vacia && conceptoInicial) {
        return prev.map((l) => (l.id === vacia.id ? { ...l, concepto: conceptoInicial } : l));
      }
      return [...prev, { id: idSeq++, concepto: conceptoInicial, valor: valorInicial }];
    });
  }

  const usados = new Set(lineas.map((l) => l.concepto).filter(Boolean));
  const repetido = lineas.map((l) => l.concepto).find((c, i, arr) => c && arr.indexOf(c) !== i);
  const sinConcepto = lineas.some((l) => !l.concepto && parseCOP(l.valor) > 0);
  const sinValor = lineas.some((l) => l.concepto && parseCOP(l.valor) === 0);
  // Desde el banco, el desglose debe cuadrar exacto con el movimiento.
  const faltaCuadrar = desdeExtracto && totalObjetivo > 0 && totalAsignado !== totalObjetivo;
  const motivoBloqueo = repetido
    ? `${CONCEPTOS.find((c) => c.key === repetido)?.label ?? repetido} está repetido: déjalo en una sola línea.`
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
    setLineas((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  function removeLinea(id: number) {
    setLineas((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  }

  function autocompletar() {
    // Pone el "restante" en la última línea vacía o la última.
    if (restante <= 0) return;
    const editables = lineas.filter((l) => l.transaccionId == null);
    const ultimaVacia = [...editables].reverse().find((l) => parseCOP(l.valor) === 0);
    if (ultimaVacia) {
      updateLinea(ultimaVacia.id, { valor: String(parseCOP(ultimaVacia.valor) + restante) });
    } else if (editables.length > 0) {
      const ultima = editables[editables.length - 1];
      updateLinea(ultima.id, { valor: String(parseCOP(ultima.valor) + restante) });
    }
  }

  const listaPeriodos = periodos.data ?? [];
  const periodoSel = listaPeriodos.find((p) => String(p.id) === periodoId);
  const opcionesDe = (concepto: string) =>
    esConceptoConActividad(concepto) ? actividadesDelConcepto(concepto, actividadesQ.data ?? []) : [];
  const actividadElegida = (concepto: string): string => {
    if (!esConceptoConActividad(concepto)) return "";
    if (concepto in actividadDe) return actividadDe[concepto];
    const d = actividadPorDefecto(concepto, opcionesDe(concepto), periodoSel, listaPeriodos);
    return d ? String(d.id) : "";
  };
  // El pago de una rifa polla o actividad queda en el mes de la actividad, no en el del pago.
  const periodoDeLinea = (concepto: string) => {
    const actId = conActividades ? actividadElegida(concepto) : "";
    if (!actId) return undefined;
    return periodoDeActividad(opcionesDe(concepto).find((a) => String(a.id) === actId), listaPeriodos);
  };

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(null);
    if (!socioId) return setError("Elige un socio");
    if (motivoBloqueo) return setError(motivoBloqueo);
    const preparadas = lineas
      .map((l) => ({
        concepto: l.concepto,
        valor: parseCOP(l.valor),
        transaccion_id: l.transaccionId,
        periodo_id: l.transaccionId == null ? periodoDeLinea(l.concepto)?.id : undefined,
      }))
      .filter((l) => l.concepto && l.valor > 0);
    if (preparadas.length === 0)
      return setError("Ingresa al menos un concepto con su valor");

    // Registro manual (sin movimiento del banco): se puede guardar distinto al
    // total sugerido, pero se pregunta.
    if (!desdeExtracto && totalObjetivo > 0 && totalAsignado !== totalObjetivo) {
      const diff = totalObjetivo - totalAsignado;
      if (!confirm(
        `El total desglosado (${formatCOP(totalAsignado)}) es distinto al del extracto (${formatCOP(totalObjetivo)}). Diferencia: ${formatCOP(diff)}. ¿Guardar de todas formas?`,
      )) return;
    }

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
      const faltaron = conActividades
        ? await vincularAportes(res.creadas ?? [], actividadElegida, opcionesDe, Number(socioId), fecha || null)
        : [];
      setOk(
        `Guardado ${res.ids.length} concepto${res.ids.length > 1 ? "s" : ""} · Total ${formatCOP(res.total)}`,
      );
      onGuardado?.();
      if (faltaron.length > 0) {
        setError(`El pago quedó guardado, pero falta la boleta en: ${faltaron.join("; ")}. Agrégala desde Actividades.`);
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
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo || "Registrar pago"}</DialogTitle>
          {preset.origen_contexto && (
            <DialogDescription className="text-xs">
              {preset.origen_contexto}
            </DialogDescription>
          )}
        </DialogHeader>

        {desdeExtracto && esEgreso && USA_SUPABASE && <ModoSalida modo={modo} onModo={setModo} />}

        {modo === "premio" && preset.extracto_id != null ? (
          <PremioDesdeBanco
            salida={{ id: preset.extracto_id, monto: -(preset.valor ?? 0), fecha: preset.fecha_pago ?? null }}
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
                    #{s.id} · {s.nombre}{s.tipo === "referido" ? " (referido)" : ""}
                    {String(s.id) === sugeridoId ? " (sugerido)" : String(s.id) === socioId ? " (elegido)" : ""}
                  </option>
                ))}
              </select>
              {socioSel && (
                <p className="text-xs text-[var(--color-muted)]">
                  Cuota base {formatCOP(socioSel.cuota_sostenimiento)} · aportado{" "}
                  {formatCOP(socioSel.total_aportado)}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Fecha</Label>
              <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Periodo</Label>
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
              usados={new Set(lineas.flatMap((l) => (l.transaccionId != null ? [l.transaccionId] : [])))}
              onUsar={(p) =>
                setLineas((prev) => {
                  // Reemplaza una línea vacía si la hay; si no, agrega una.
                  const nueva: Linea = { id: idSeq++, concepto: p.concepto, valor: String(p.valor), transaccionId: p.id };
                  const vacia = prev.find((l) => !l.concepto && parseCOP(l.valor) === 0);
                  return vacia ? prev.map((l) => (l.id === vacia.id ? nueva : l)) : [...prev, nueva];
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
                    <div className="text-[10px] text-[var(--color-muted)]">Total extracto</div>
                    <div className="font-semibold tabular-nums">
                      {formatCOP(totalObjetivo)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-[var(--color-muted)]">{desdeExtracto ? "Neto" : "Asignado"}</div>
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
                    <div className="text-[10px] text-[var(--color-muted)]">Falta</div>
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

            <div className="space-y-2">
              {lineas.map((l) => (
                <div key={l.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Concepto"
                    className={`flex-1 rounded-md border bg-[var(--color-surface)] px-2 py-1.5 text-sm ${
                      !l.concepto || l.concepto === repetido
                        ? "border-[var(--color-warning)]"
                        : "border-[var(--color-border)]"
                    }`}
                    value={l.concepto}
                    disabled={l.transaccionId != null}
                    onChange={(e) => updateLinea(l.id, { concepto: e.target.value })}
                  >
                    <option value="">— Elige el concepto —</option>
                    {conceptosValidos.map((c) => (
                      <option key={c.key} value={c.key} disabled={c.key !== l.concepto && usados.has(c.key)}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  {/* Concepto en sentido contrario al movimiento: resta del neto. */}
                  {signo(l.concepto) < 0 && (
                    <span
                      className="shrink-0 rounded-full bg-[var(--color-warning)]/15 px-2 py-0.5 text-[10px] font-medium text-[#8a5d00]"
                      title={esEgreso ? "Se le descontó al socio: resta de lo que salió" : "Sale de la natillera: resta de lo que entró"}
                    >
                      − descuenta
                    </span>
                  )}
                  <Input
                    inputMode="numeric"
                    value={l.valor}
                    readOnly={l.transaccionId != null}
                    onChange={(e) => updateLinea(l.id, { valor: e.target.value })}
                    placeholder="Valor"
                    className="w-32 tabular-nums"
                  />
                  {l.transaccionId != null && (
                    <span className="shrink-0 rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--color-primary)]">
                      ya registrado
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLinea(l.id)}
                    disabled={lineas.length === 1}
                    className="h-8 w-8 p-0 text-[var(--color-destructive)]"
                  >
                    <X className="size-4" />
                  </Button>
                </div>
                {conActividades && l.transaccionId == null && esConceptoConActividad(l.concepto) && (
                  <ActividadDeLinea
                    concepto={l.concepto}
                    opciones={opcionesDe(l.concepto)}
                    valor={actividadElegida(l.concepto)}
                    mes={periodoDeLinea(l.concepto)?.nombre}
                    onCambio={(id) => setActividadDe((prev) => ({ ...prev, [l.concepto]: id }))}
                  />
                )}
                </div>
              ))}
              {/* Atajos: agregan una línea con el concepto ya elegido. */}
              {(
                <div className="flex flex-wrap gap-1.5">
                  {conceptosValidos
                    .filter((c) => !usados.has(c.key))
                    .map((c) => (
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
              )}
            </div>
          </div>

          {desdeExtracto && (
            <div className="flex items-center gap-2 rounded-md border border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5 p-2">
              <Badge className="bg-[var(--color-primary)] text-white">
                Extracto #{preset.extracto_id}
              </Badge>
              <span className="text-xs text-[var(--color-text)]">
                Todos los conceptos del desglose quedan unidos a este movimiento del banco.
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
              <p className="text-sm text-[var(--color-destructive)]">{error}</p>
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
