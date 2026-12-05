import { useState } from "react";
import { Sparkles, Ticket } from "lucide-react";
import { Label } from "@/components/ui/label";
import { FormularioPremio, type SalidaFija } from "@/components/actividades/FormularioPremio";
import { api, esRifaPolla, type ActividadBoleta } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";

type Rubro = "rifa_polla" | "actividades";

const selectClase =
  "h-9 w-full rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm";

/**
 * Desde una salida del banco: elegir la rifa polla o actividad del mes, su
 * ganador (o marcarlo ahí mismo) y registrar el premio unido a esa salida.
 */
export function PremioDesdeBanco({
  salida,
  onPagado,
  onCancelar,
}: {
  salida: SalidaFija;
  onPagado: () => void;
  onCancelar: () => void;
}) {
  const [rubro, setRubro] = useState<Rubro>("rifa_polla");
  const [actividadId, setActividadId] = useState("");
  const [boletaId, setBoletaId] = useState("");

  const lista = useApi(() => api.listarActividades(), []);
  const delRubro = (lista.data ?? [])
    .filter((a) => esRifaPolla(a) === (rubro === "rifa_polla"))
    .sort((a, b) => (b.fecha_evento ?? "").localeCompare(a.fecha_evento ?? ""));
  const detalle = useApi(
    () => (actividadId ? api.actividadDetalle(Number(actividadId)) : Promise.resolve(null)),
    [actividadId],
  );

  const boletas = detalle.data?.boletas ?? [];
  const ganadoras = boletas.filter((b) => b.es_ganadora && b.premio_transaccion_id == null);
  const participantes = boletas.filter((b) => !b.es_ganadora && b.socio_id != null);
  const elegida = boletas.find((b) => String(b.id) === boletaId);
  const sinMarcar = elegida != null && !elegida.es_ganadora;
  // Un participante elegido aquí se paga como premio mayor.
  const boletaParaPagar: ActividadBoleta | undefined = elegida
    ? sinMarcar
      ? { ...elegida, es_ganadora: true, premio_tipo: "mayor" }
      : elegida
    : undefined;

  const etiqueta = (b: ActividadBoleta) => `${b.socio_nombre ?? b.nombre_externo ?? "—"} · boleta ${b.numero}`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { r: "rifa_polla", texto: "Rifa polla", Icono: Ticket },
            { r: "actividades", texto: "Actividades", Icono: Sparkles },
          ] as const
        ).map(({ r, texto, Icono }) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setRubro(r);
              setActividadId("");
              setBoletaId("");
            }}
            className={`flex items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-sm transition-colors ${
              rubro === r
                ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 font-medium text-[var(--color-primary)]"
                : "border-[var(--color-border)] text-[var(--color-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            <Icono className="size-4" />
            {texto}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="premio-actividad">{rubro === "rifa_polla" ? "Rifa polla del mes" : "Actividad"}</Label>
          <select
            id="premio-actividad"
            className={selectClase}
            value={actividadId}
            onChange={(e) => {
              setActividadId(e.target.value);
              setBoletaId("");
            }}
          >
            <option value="">{lista.loading ? "Cargando…" : "Elige…"}</option>
            {delRubro.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
                {(a.premios_por_pagar ?? 0) > 0 ? ` · ${a.premios_por_pagar} por pagar` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="premio-ganador">Ganador</Label>
          <select
            id="premio-ganador"
            className={selectClase}
            value={boletaId}
            disabled={!actividadId}
            onChange={(e) => setBoletaId(e.target.value)}
          >
            <option value="">{detalle.loading ? "Cargando…" : "Elige el ganador…"}</option>
            {ganadoras.length > 0 && (
              <optgroup label="Ganadores con premio por pagar">
                {ganadoras.map((b) => (
                  <option key={b.id} value={b.id}>
                    {etiqueta(b)}
                  </option>
                ))}
              </optgroup>
            )}
            {participantes.length > 0 && (
              <optgroup label="Otros participantes (se marca como ganador)">
                {participantes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {etiqueta(b)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      {lista.error && <p className="text-sm text-[var(--color-destructive)]">{lista.error}</p>}
      {detalle.error && <p className="text-sm text-[var(--color-destructive)]">{detalle.error}</p>}
      {sinMarcar && (
        <p className="text-xs text-[var(--color-muted)]">
          Al registrar, esta boleta queda marcada como ganadora del premio mayor.
        </p>
      )}

      {boletaParaPagar && detalle.data ? (
        <FormularioPremio
          key={boletaParaPagar.id}
          boleta={boletaParaPagar}
          actividad={detalle.data.actividad}
          salidaFija={salida}
          antesDePagar={
            sinMarcar
              ? async () => {
                  await api.marcarBoletaGanadora(boletaParaPagar.id, "mayor");
                }
              : undefined
          }
          onPagado={onPagado}
          onCancelar={onCancelar}
        />
      ) : (
        <p className="text-xs text-[var(--color-muted)]">
          Elige la {rubro === "rifa_polla" ? "rifa polla" : "actividad"} y su ganador para registrar el premio con
          esta salida del banco.
        </p>
      )}
    </div>
  );
}

/** En una salida del banco: desglose normal (préstamo) o pago de un premio. */
export function ModoSalida({
  modo,
  onModo,
}: {
  modo: "desglose" | "premio";
  onModo: (m: "desglose" | "premio") => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--color-border)] p-1 text-sm">
      {(
        [
          { m: "desglose", texto: "Préstamo u otro desglose" },
          { m: "premio", texto: "Pago de premio" },
        ] as const
      ).map(({ m, texto }) => (
        <button
          key={m}
          type="button"
          onClick={() => onModo(m)}
          className={`rounded-md px-3 py-1.5 transition-colors ${
            modo === m
              ? "bg-[var(--color-primary)] font-medium text-white"
              : "text-[var(--color-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
