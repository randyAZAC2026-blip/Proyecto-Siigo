import { Calendar, Medal, Sparkles, Ticket, Trophy } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCOP } from "@/lib/natillera/format";
import { esRifaPolla, type ActividadResumen } from "@/lib/dashboard/api";

/** Tarjeta de una actividad en el listado: premios, recaudo y avance de cobro. */
export function ActividadCard({ actividad, onAbrir }: { actividad: ActividadResumen; onAbrir: () => void }) {
  const progreso =
    actividad.boletas_asignadas > 0
      ? Math.round((actividad.boletas_pagadas / actividad.boletas_asignadas) * 100)
      : 0;
  const esRifa = actividad.tipo === "rifa" || esRifaPolla(actividad);
  const premios = actividad.premios as Record<string, number | string>;
  const porPagar = actividad.premios_por_pagar ?? 0;
  const pagados = actividad.premios_pagados ?? 0;

  const estadoBadge =
    actividad.estado === "activa"
      ? { label: "Activa", clase: "bg-[var(--color-success)]/15 text-[var(--color-success)]" }
      : actividad.estado === "cerrada"
        ? { label: "Cerrada", clase: "bg-[var(--color-muted)]/20 text-[var(--color-muted)]" }
        : { label: "Cancelada", clase: "bg-[var(--color-destructive)]/15 text-[var(--color-destructive)]" };

  return (
    <Card
      className="rounded-[var(--radius-card)] border-[var(--color-border)] cursor-pointer hover:border-[var(--color-primary)]/50 transition-colors"
      onClick={onAbrir}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            {esRifa ? (
              <Ticket className="size-4 text-[var(--color-primary)]" />
            ) : (
              <Sparkles className="size-4 text-[var(--color-primary)]" />
            )}
            {actividad.nombre}
          </CardTitle>
          <Badge variant="secondary" className={estadoBadge.clase}>
            {estadoBadge.label}
          </Badge>
        </div>
        {actividad.fecha_evento && (
          <CardDescription className="flex items-center gap-1 text-xs">
            <Calendar className="size-3" />
            {actividad.fecha_evento}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {esRifa && typeof premios.mayor === "number" && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-semibold">
              <Trophy className="size-3" /> {formatCOP(Number(premios.mayor))}
            </span>
            {typeof premios.segundo === "number" && (
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--color-muted)]/15 text-[var(--color-text)] font-semibold">
                <Medal className="size-3" /> {formatCOP(Number(premios.segundo))}
              </span>
            )}
            {porPagar > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--color-warning)]/15 text-[var(--color-warning)] font-semibold">
                {porPagar === 1 ? "1 premio por pagar" : `${porPagar} premios por pagar`}
              </span>
            )}
            {porPagar === 0 && pagados > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[var(--color-success)]/15 text-[var(--color-success)] font-semibold">
                Premio pagado
              </span>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <Stat label="Recaudado" valor={formatCOP(actividad.recaudado)} color="var(--color-success)" />
          <Stat label="Por cobrar" valor={formatCOP(actividad.por_cobrar)} color="var(--color-warning)" />
          <Stat label="Boletas" valor={`${actividad.boletas_pagadas} / ${actividad.boletas_asignadas}`} color="var(--color-primary)" />
          <Stat label="Participantes" valor={String(actividad.participantes)} color="var(--color-text)" />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-[var(--color-muted)] uppercase tracking-wide">
            <span>Avance de cobro</span>
            <span>{progreso}%</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--color-muted)]/15 overflow-hidden">
            <div className="h-full bg-[var(--color-success)]" style={{ width: `${progreso}%` }} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, valor, color }: { label: string; valor: string; color: string }) {
  return (
    <div>
      <div className="text-[9px] uppercase tracking-wide text-[var(--color-muted)] font-semibold">{label}</div>
      <div className="font-semibold tabular-nums mt-0.5" style={{ color }}>
        {valor}
      </div>
    </div>
  );
}
