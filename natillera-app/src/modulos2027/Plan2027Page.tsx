import { Construction } from "lucide-react";
import { MODULOS_2027, type Modulo2027 } from "@/modulos2027/catalogo";

const GRUPOS: Modulo2027["grupo"][] = ["Inicio", "Operación", "Cierre", "Socios", "Configuración"];
const ESTADO: Record<Modulo2027["estado"], string> = { en_construccion: "En construcción", diseno: "Diseño" };

/** Plan de módulos de la natillera 2027 (solo lectura; nada está activo). */
export function Plan2027Page() {
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-[var(--color-muted)]">Natillera 2027 · en construcción</p>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Construction className="size-5 text-[var(--color-warning)]" /> Estructura 2027
        </h1>
        <p className="max-w-3xl text-sm text-[var(--color-muted)]">
          Módulos que tendrá la natillera en 2027, con lo aprendido en 2026: nada en efectivo (todo por la cuenta bancaria, por trazabilidad), un ciclo por año, reglas fijas del ciclo, libro único de
          movimientos, préstamos que nacen de un desembolso real, causación automática de intereses y cierre mensual. Ninguno está
          activo todavía.
        </p>
      </div>
      {GRUPOS.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">{g}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {MODULOS_2027.filter((m) => m.grupo === g).map((m) => (
              <article
                key={m.clave}
                className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] p-4"
              >
                <div className="mb-1 flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold">{m.nombre}</h3>
                  <span className="shrink-0 rounded-full bg-[var(--color-warning)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--color-warning)]">
                    {ESTADO[m.estado]} · fase {m.fase}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-text)]">{m.descripcion}</p>
                {m.corrige && <p className="mt-1.5 text-[11px] text-[var(--color-muted)]">Corrige: {m.corrige}</p>}
                {m.reemplaza && <p className="text-[11px] text-[var(--color-muted)]">Reemplaza: {m.reemplaza}</p>}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
