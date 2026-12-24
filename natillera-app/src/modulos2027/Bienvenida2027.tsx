import { CalendarDays, Landmark, PartyPopper, ShieldCheck } from "lucide-react";
import { formatCOP, formatFechaCorta } from "@/lib/natillera/format";
import type {
  EstadoSocio2027,
  Mes2027,
  Reglas2027,
} from "@/modulos2027/api2027";

const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const primerNombre = (n: string) => capital(n.trim().split(/\s+/)[0] ?? "");

/**
 * Bienvenida al ciclo 2027 para un socio: su plan del año (cuota, compromiso,
 * primera fecha de pago, cuánto tendrá en noviembre) y las reglas clave.
 * Si aún no está inscrito, le dice cómo inscribirse.
 */
export function Bienvenida2027({
  nombre,
  inscripcion,
  reglas,
  meses,
  hoy,
}: {
  nombre: string;
  inscripcion: EstadoSocio2027 | null;
  reglas: Reglas2027;
  meses: Mes2027[];
  /** Fecha de hoy (AAAA-MM-DD), para saber cuál es la próxima cuota. */
  hoy: string;
}) {
  const misMeses = inscripcion
    ? meses.filter((m) => m.mes >= inscripcion.mes_ingreso)
    : meses;
  const proxima = misMeses.find((m) => m.vence >= hoy) ?? null;
  const mensual = (inscripcion?.cuota_fija ?? 0) + reglas.rifa_mensual;

  return (
    <section
      aria-label="Bienvenida 2027"
      className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]"
    >
      <div className="bg-[var(--color-primary)] px-5 py-6 text-white">
        <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide opacity-90">
          <PartyPopper className="size-4" aria-hidden /> Natillera 2027
        </p>
        <h2 className="mt-1 text-2xl font-semibold">
          ¡Bienvenido, {primerNombre(nombre)}!
        </h2>
        <p className="mt-1 max-w-xl text-sm opacity-90">
          Arrancamos un nuevo año de ahorro. Aquí verás en tiempo real cómo van
          tus ahorros, cuánto tendrás en noviembre y lo que ganas moviendo tu
          dinero.
        </p>
      </div>

      <div className="space-y-5 p-5">
        {inscripcion ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Cifra
              etiqueta="Tu cuota de ahorro"
              valor={formatCOP(inscripcion.cuota_fija)}
              nota="cada mes"
            />
            <Cifra
              etiqueta="Pagas al mes"
              valor={formatCOP(mensual)}
              nota={`ahorro + rifa de ${formatCOP(reglas.rifa_mensual)}`}
            />
            <Cifra
              etiqueta="Tendrás en noviembre"
              valor={formatCOP(inscripcion.ahorro_comprometido)}
              nota={`${misMeses.length} meses de ahorro, más tus utilidades`}
              destacada
            />
          </div>
        ) : (
          <p
            role="status"
            className="rounded-[var(--radius-default)] border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 p-3 text-sm"
          >
            Todavía no estás inscrito en 2027. Escríbele a la administración
            para elegir tu cuota fija: mínimo{" "}
            {formatCOP(reglas.cuota_ahorro_minima)} al mes, en múltiplos de{" "}
            {formatCOP(reglas.cuota_ahorro_multiplo)}.
          </p>
        )}

        {proxima && (
          <p className="flex items-center gap-2 text-sm">
            <CalendarDays
              className="size-4 text-[var(--color-primary)]"
              aria-hidden
            />
            <span>
              {inscripcion ? "Tu próximo pago" : "El primer pago del año"} vence
              el <strong>{formatFechaCorta(proxima.vence)}</strong>
              {inscripcion && <> · {formatCOP(mensual)}</>}.
            </span>
          </p>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Tu calendario
          </h3>
          <ol className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-11">
            {meses.map((m) => {
              const mio = misMeses.includes(m);
              return (
                <li
                  key={m.id}
                  className={`rounded-[var(--radius-default)] border px-2 py-1.5 text-center ${
                    mio
                      ? "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5"
                      : "border-[var(--color-border)] opacity-50"
                  }`}
                >
                  <span className="block text-xs font-semibold">
                    {capital(m.nombre).slice(0, 3)}
                  </span>
                  <span className="block text-xs text-[var(--color-muted)]">
                    vence el {Number(m.vence.slice(8))}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Regla
            icono={<Landmark className="size-4" aria-hidden />}
            titulo="Todo por el banco"
          >
            Pagas solo por transferencia a la cuenta de la natillera. Nada en
            efectivo: así cada peso queda registrado.
          </Regla>
          <Regla
            icono={<CalendarDays className="size-4" aria-hidden />}
            titulo={`Paga antes del ${reglas.dia_vencimiento}`}
          >
            Cada cuota vence el día {reglas.dia_vencimiento} del mes. Si el
            ahorro o los intereses de un préstamo se atrasan, se cobra{" "}
            {formatCOP(reglas.multa_por_dia)} por día (la rifa no tiene mora), y
            con {reglas.cuotas_vencidas_retiro} cuotas vencidas seguidas se
            pierde el cupo.
          </Regla>
          <Regla
            icono={<ShieldCheck className="size-4" aria-hidden />}
            titulo="Préstamos con respaldo"
          >
            Puedes pedir hasta {reglas.tope_prestamo_veces_ahorro} veces lo que
            llevas ahorrado, al {Math.round(reglas.tasa_prestamo_socios * 100)}%
            mensual.
          </Regla>
          <Regla
            icono={<PartyPopper className="size-4" aria-hidden />}
            titulo="Tus utilidades"
          >
            Si prestas tu dinero, los intereses son tuyos (o en proporción a lo
            que pongas si prestan entre varios). Las multas se reparten entre
            los socios.
          </Regla>
        </div>
      </div>
    </section>
  );
}

function Cifra({
  etiqueta,
  valor,
  nota,
  destacada,
}: {
  etiqueta: string;
  valor: string;
  nota: string;
  destacada?: boolean;
}) {
  return (
    <div
      className={`rounded-[var(--radius-default)] border p-3 ${
        destacada
          ? "border-[var(--color-primary)] bg-[var(--color-primary)]/5"
          : "border-[var(--color-border)]"
      }`}
    >
      <p className="text-xs text-[var(--color-muted)]">{etiqueta}</p>
      <p className="text-xl font-semibold tabular-nums">{valor}</p>
      <p className="text-xs text-[var(--color-muted)]">{nota}</p>
    </div>
  );
}

function Regla({
  icono,
  titulo,
  children,
}: {
  icono: React.ReactNode;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2.5 rounded-[var(--radius-default)] bg-[var(--color-background)] p-3">
      <span className="mt-0.5 text-[var(--color-primary)]">{icono}</span>
      <div>
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-xs text-[var(--color-muted)]">{children}</p>
      </div>
    </div>
  );
}
