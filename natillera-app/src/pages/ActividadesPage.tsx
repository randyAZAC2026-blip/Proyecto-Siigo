import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Sparkles, AlertCircle, RefreshCw, ChevronLeft, Search, Calendar, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatCOP } from "@/lib/natillera/format";
import { api, esRifaPolla, USA_SUPABASE, type ActividadBoleta } from "@/lib/dashboard/api";
import { useApi } from "@/lib/dashboard/useApi";
import { EditarActividadModal } from "@/components/actividades/EditarActividadModal";
import { ActividadCard } from "@/components/actividades/ActividadCard";
import { TablaBoletas } from "@/components/actividades/TablaBoletas";
import { PagarPremioModal } from "@/components/actividades/PagarPremioModal";
import { ResumenActividad } from "@/components/actividades/ResumenActividad";
import { ResumenRubro } from "@/components/actividades/ResumenRubro";
import { EncabezadoRubro } from "@/components/actividades/EncabezadoRubro";

/** Dos rubros aparte: la rifa polla mensual y las demás actividades. */
export type Rubro = "rifa_polla" | "actividades";

const RUBROS: Record<Rubro, { titulo: string; subtitulo: string; conteo: string; vacio: string; Icon: LucideIcon }> = {
  rifa_polla: {
    titulo: "Rifa polla",
    subtitulo: "Rifas polla mensuales: $5.000 por boleta. Marca el ganador de cada mes y paga su premio.",
    conteo: "Rifas polla",
    vacio: "Aún no hay rifas polla registradas.",
    Icon: Ticket,
  },
  actividades: {
    titulo: "Actividades",
    subtitulo: "Rifas, bazares y eventos de la natillera.",
    conteo: "Actividades",
    vacio: "Aún no hay actividades registradas.",
    Icon: Sparkles,
  },
};

export function ActividadesPage({ rubro, onVolver }: { rubro: Rubro; onVolver: () => void }) {
  const [actividadId, setActividadId] = useState<number | null>(null);
  const lista = useApi(() => api.listarActividades(), []);
  const r = RUBROS[rubro];
  const delRubro = (lista.data ?? []).filter((a) => esRifaPolla(a) === (rubro === "rifa_polla"));

  if (actividadId !== null) {
    return (
      <ActividadDetalleView
        actividadId={actividadId}
        volverA={r.titulo}
        onVolver={() => {
          // Al volver, el listado refleja ganadores y premios pagados en el detalle.
          setActividadId(null);
          lista.reload();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <EncabezadoRubro
        onVolver={onVolver}
        titulo={r.titulo}
        subtitulo={r.subtitulo}
        Icon={r.Icon}
        onRecargar={lista.reload}
        cargando={lista.loading}
      />

      {lista.error && (
        <div className="flex items-start gap-2 rounded-md border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-3">
          <AlertCircle className="size-4 text-[var(--color-destructive)] shrink-0 mt-0.5" />
          <p className="text-sm text-[var(--color-destructive)]">{lista.error}</p>
        </div>
      )}

      {lista.loading && !lista.data && (
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
      )}

      {lista.data && delRubro.length === 0 && (
        <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
          <CardContent className="py-8 text-center text-sm text-[var(--color-muted)]">{r.vacio}</CardContent>
        </Card>
      )}

      {delRubro.length > 0 && <ResumenRubro actividades={delRubro} nombre={r.conteo} />}

      {delRubro.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {delRubro.map((a) => (
            <ActividadCard key={a.id} actividad={a} onAbrir={() => setActividadId(a.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// =========================== DETALLE ===========================

function ActividadDetalleView({
  actividadId,
  volverA,
  onVolver,
}: {
  actividadId: number;
  /** Nombre de la ventana a la que se vuelve (Rifa polla o Actividades). */
  volverA: string;
  onVolver: () => void;
}) {
  const detalle = useApi(() => api.actividadDetalle(actividadId), [actividadId]);
  const [filtro, setFiltro] = useState("");
  const [verSolo, setVerSolo] = useState<"todas" | "pagadas" | "pendientes" | "ganadoras">("todas");
  const [boletaPremio, setBoletaPremio] = useState<ActividadBoleta | null>(null);

  const toggle = async (b: ActividadBoleta) => {
    try {
      await api.marcarBoletaPagada(b.id, !b.pagada);
      detalle.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const marcarGanadora = async (b: ActividadBoleta, premio: "mayor" | "segundo" | null) => {
    try {
      await api.marcarBoletaGanadora(b.id, premio);
      detalle.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const anularPremio = async (b: ActividadBoleta) => {
    const nombre = b.socio_nombre ?? b.nombre_externo ?? "";
    const abonado = (b.premio_abonos ?? []).length > 0 ? " Se reversan también los abonos que hizo con el premio." : "";
    if (!confirm(`¿Anular el pago del premio de ${formatCOP(b.premio_valor ?? 0)} a ${nombre}?${abonado} La boleta queda como premio por pagar.`)) return;
    try {
      await api.anularPremio(b.id);
      detalle.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" className="mb-1 px-1 h-7" onClick={onVolver}>
            <ChevronLeft className="size-4" />
            {volverA}
          </Button>
          <h1 className="text-2xl font-semibold text-[var(--color-text)]">
            {detalle.data?.actividad.nombre ?? "Cargando…"}
          </h1>
          {detalle.data?.actividad.fecha_evento && (
            <p className="text-sm text-[var(--color-muted)] mt-1 flex items-center gap-1">
              <Calendar className="size-4" />
              {detalle.data.actividad.fecha_evento}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {detalle.data && (
            <EditarActividadModal
              actividad={detalle.data.actividad}
              onGuardado={detalle.reload}
            />
          )}
          <Button variant="outline" size="sm" onClick={detalle.reload} disabled={detalle.loading}>
            <RefreshCw className={`size-4 ${detalle.loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        </div>
      </div>

      {detalle.error && (
        <div className="flex items-start gap-2 rounded-md border border-[var(--color-destructive)]/40 bg-[var(--color-destructive)]/5 p-3">
          <AlertCircle className="size-4 text-[var(--color-destructive)] shrink-0 mt-0.5" />
          <p className="text-sm text-[var(--color-destructive)]">{detalle.error}</p>
        </div>
      )}

      {detalle.loading && !detalle.data && (
        <Skeleton className="h-96 rounded-[var(--radius-card)]" />
      )}

      {detalle.data && (
        <>
          <ResumenActividad actividad={detalle.data.actividad} />

          <Card className="rounded-[var(--radius-card)] border-[var(--color-border)]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Boletas asignadas</CardTitle>
              <CardDescription>
                Clic en el círculo para marcar pagada; usa los íconos de trofeo/medalla para registrar ganadores
                {USA_SUPABASE ? " y luego paga el premio desde la columna Premio." : "."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-4 text-[var(--color-muted)]" />
                  <Input
                    placeholder="Buscar número o persona…"
                    value={filtro}
                    onChange={(e) => setFiltro(e.target.value)}
                    className="pl-8 h-9"
                  />
                </div>
                <div className="flex gap-1 text-xs">
                  {(["todas", "pagadas", "pendientes", "ganadoras"] as const).map((v) => (
                    <button
                      key={v}
                      onClick={() => setVerSolo(v)}
                      className={`rounded-md border px-3 py-1 transition-colors ${
                        verSolo === v
                          ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                          : "border-[var(--color-border)] text-[var(--color-muted)] hover:border-[var(--color-primary)]/50"
                      }`}
                    >
                      {v === "todas" ? "Todas" : v === "pagadas" ? "Pagadas" : v === "pendientes" ? "Pendientes" : "Ganadoras"}
                    </button>
                  ))}
                </div>
              </div>

              <TablaBoletas
                boletas={filtrar(detalle.data.boletas, filtro, verSolo)}
                onToggle={toggle}
                onGanadora={marcarGanadora}
                onPagarPremio={setBoletaPremio}
                onAnularPremio={anularPremio}
                puedePagarPremios={USA_SUPABASE}
              />
            </CardContent>
          </Card>

          {boletaPremio && (
            <PagarPremioModal
              boleta={boletaPremio}
              actividad={detalle.data.actividad}
              onClose={() => setBoletaPremio(null)}
              onPagado={() => {
                setBoletaPremio(null);
                detalle.reload();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function filtrar(
  boletas: ActividadBoleta[],
  filtro: string,
  verSolo: "todas" | "pagadas" | "pendientes" | "ganadoras",
) {
  const q = filtro.trim().toLowerCase();
  return boletas.filter((b) => {
    if (verSolo === "pagadas" && !b.pagada) return false;
    if (verSolo === "pendientes" && b.pagada) return false;
    if (verSolo === "ganadoras" && !b.es_ganadora) return false;
    if (!q) return true;
    const nombre = b.socio_nombre ?? b.nombre_externo ?? "";
    return b.numero.includes(q) || nombre.toLowerCase().includes(q);
  });
}
