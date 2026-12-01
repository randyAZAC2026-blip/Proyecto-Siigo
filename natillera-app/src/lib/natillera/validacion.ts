import type { ConceptoValidacion } from "@/lib/dashboard/api";

/** Títulos de las columnas de la validación por mes, en su orden. */
export const COLUMNAS_VALIDACION: Record<ConceptoValidacion, string> = {
  AHORRO: "Ahorro",
  RIFA_CHANCE: "Rifa",
  PRESTAMO: "Préstamos",
  INTERESES_PRESTAMO: "Intereses",
  ABONO_PRESTAMO: "Abono préstamo",
  ACTIVIDADES: "Actividades",
};

/** "SEPTIEMBRE" → "Septiembre". */
export const mesLargo = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();
