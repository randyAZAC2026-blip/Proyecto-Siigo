const formatterCOP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function formatCOP(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  return formatterCOP.format(value);
}

/** Monto corto para tarjetas y ejes: $47,6 M · $850 mil · $12.000. */
export function formatCOPCompacto(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  const signo = value < 0 ? "−" : "";
  const v = Math.abs(value);
  if (v >= 1_000_000) {
    return `${signo}$${(v / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  }
  if (v >= 10_000) {
    return `${signo}$${Math.round(v / 1_000).toLocaleString("es-CO")} mil`;
  }
  return `${signo}$${Math.round(v).toLocaleString("es-CO")}`;
}

/** "6 sep 2026" */
export function formatFechaCorta(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }).replace(".", "");
}

function pesosDesdePartes(entera: string, frac: string): number {
  const ent = Number(entera.replace(/[^\d]/g, "") || "0");
  const dec = frac.replace(/[^\d]/g, "").slice(0, 2).padEnd(2, "0");
  const n = ent + (dec ? Number(dec) / 100 : 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/**
 * Lee un monto en pesos. Acepta el formato de Colombia (1.500.000 o
 * 1.500.000,50) y el de miles con coma (100,000). Los centavos se redondean
 * al peso. Sin esto, "1.500.000,00" se leía como 150.000.000.
 */
export function parseCOP(input: string): number {
  let s = input.trim().replace(/[$\u00a0\s]/g, "");
  if (!s) return 0;
  s = s.replace(/^[+−-]/, "");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalEsComa = lastComma > lastDot;
    const [entera, frac = ""] = s.split(decimalEsComa ? "," : ".");
    const miles = entera.replaceAll(decimalEsComa ? "." : ",", "");
    return pesosDesdePartes(miles, frac);
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replaceAll(".", ""));
  if (/^\d{1,3}(,\d{3})+$/.test(s)) return Number(s.replaceAll(",", ""));
  if (/^\d+,\d{1,2}$/.test(s)) {
    const [entera, frac] = s.split(",");
    return pesosDesdePartes(entera, frac);
  }
  const digits = s.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

const NOMBRES_CONCEPTO: Record<string, string> = {
  AHORRO: "Ahorro",
  ACTIVIDADES: "Actividades",
  RIFA_CHANCE: "Rifa / chance",
  PRESTAMO: "Préstamo recibido",
  ABONO_PRESTAMO: "Abono a préstamo",
  INTERESES_PRESTAMO: "Intereses de préstamo",
  MULTA: "Multa",
  PREMIO: "Premio de actividad",
};

/** Nombre legible de un concepto de la natillera (AHORRO → "Ahorro"). */
export function nombreConcepto(concepto: string): string {
  return NOMBRES_CONCEPTO[concepto] ?? concepto.replace(/_/g, " ");
}
