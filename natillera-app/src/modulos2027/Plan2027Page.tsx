import { useState } from "react";
import { Construction } from "lucide-react";
import { MODULOS_2027, type Modulo2027 } from "@/modulos2027/catalogo";
import { Entorno2027, type Pestana2027 } from "@/modulos2027/Entorno2027";

const PESTANAS: { clave: Pestana2027 | "plan"; nombre: string }[] = [
  { clave: "plan", nombre: "Plan" },
  { clave: "bienvenida", nombre: "Bienvenida" },
  { clave: "reglas", nombre: "Reglas del ciclo" },
  { clave: "socios", nombre: "Socios 2027" },
  { clave: "banco", nombre: "Banco" },
  { clave: "aportes", nombre: "Aportes" },
];

const GRUPOS: Modulo2027["grupo"][] = [
  "Inicio",
  "Operación",
  "Cierre",
  "Socios",
  "Configuración",
];
const ESTADO: Record<Modulo2027["estado"], string> = {
  en_construccion: "En construcción",
  diseno: "Diseño",
};

/** Natillera 2027 en construcción: plan de módulos y fase 1 (reglas, socios, aportes). */
export function Plan2027Page() {
  const [pestana, setPestana] = useState<Pestana2027 | "plan">("plan");
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-[var(--color-muted)]">
          Natillera 2027 · en construcción
        </p>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Construction className="size-5 text-[var(--color-warning)]" />{" "}
          Estructura 2027
        </h1>
        <p className="max-w-3xl text-sm text-[var(--color-muted)]">
          Módulos que tendrá la natillera en 2027, con lo aprendido en 2026:
          nada en efectivo (todo por la cuenta bancaria, por trazabilidad), un
          ciclo por año, reglas fijas del ciclo, libro único de movimientos,
          préstamos que nacen de un desembolso real, causación automática de
          intereses y cierre mensual. Ninguno está activo todavía para los
          socios.
        </p>
      </div>
      <div
        role="tablist"
        className="-mx-4 flex gap-1 overflow-x-auto border-b border-[var(--color-border)] px-4 sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {PESTANAS.map((p) => (
          <button
            key={p.clave}
            role="tab"
            aria-selected={pestana === p.clave}
            onClick={() => setPestana(p.clave)}
            className={`-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 text-sm sm:min-h-0 sm:py-2 ${
              pestana === p.clave
                ? "border-[var(--color-primary)] font-semibold text-[var(--color-text)]"
                : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            {p.nombre}
          </button>
        ))}
      </div>
      {pestana !== "plan" && <Entorno2027 pestana={pestana} />}
      {pestana === "plan" &&
        GRUPOS.map((g) => (
          <section key={g} className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
              {g}
            </h2>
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
                  <p className="text-xs text-[var(--color-text)]">
                    {m.descripcion}
                  </p>
                  {m.corrige && (
                    <p className="mt-1.5 text-[11px] text-[var(--color-muted)]">
                      Corrige: {m.corrige}
                    </p>
                  )}
                  {m.reemplaza && (
                    <p className="text-[11px] text-[var(--color-muted)]">
                      Reemplaza: {m.reemplaza}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
