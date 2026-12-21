import { NavLink } from "react-router-dom";
import {
  Calculator,
  PiggyBank,
  Settings,
  LogOut,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

interface TabProps {
  to: string;
  label: string;
  icon: LucideIcon;
}

function Tab({ to, label, icon: Icon }: TabProps) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
          isActive ? "text-[var(--color-primary)]" : "text-[var(--color-muted)]"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="size-5" />
          {label}
          <span
            className={`size-1 rounded-full ${isActive ? "bg-[var(--color-primary)]" : "bg-transparent"}`}
          />
        </>
      )}
    </NavLink>
  );
}

/**
 * Barra de navegación inferior solo para móvil (estilo "botón central"):
 * la acción principal — Calcular — va en un botón flotante al centro.
 * En `sm:` y superior se oculta y manda la barra superior de AppLayout.
 */
export function MobileBottomNav() {
  const { profile, signOut } = useAuth();
  const esSuperuser = profile?.role === "superuser";

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden"
    >
      <div className="relative mx-auto flex max-w-[480px] items-end rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 shadow-[0_4px_20px_rgba(31,42,36,0.08)]">
        <div className="flex flex-1">
          <Tab to="/natillera" label="Natillera" icon={PiggyBank} />
          {esSuperuser && (
            <Tab to="/admin/tablas" label="Tablas" icon={Settings} />
          )}
        </div>

        <div className="flex w-20 shrink-0 justify-center">
          <NavLink
            to="/"
            end
            aria-label="Calcular"
            className="-mt-6 mb-2 flex size-14 items-center justify-center rounded-full bg-[var(--color-primary)] text-white shadow-[0_6px_16px_rgba(63,122,92,0.35)] ring-4 ring-[var(--color-background)] active:bg-[var(--color-primary-hover)]"
          >
            <Calculator className="size-6" />
          </NavLink>
        </div>

        <div className="flex flex-1">
          <button
            type="button"
            onClick={() => signOut()}
            className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-[var(--color-muted)]"
          >
            <LogOut className="size-5" />
            Salir
            <span className="size-1" />
          </button>
        </div>
      </div>
    </nav>
  );
}
