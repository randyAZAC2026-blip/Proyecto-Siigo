import * as XLSX from "xlsx";

/**
 * Lector del extracto bancario (Excel o CSV de Bancolombia / Nequi).
 * Detecta las columnas por nombre (fecha, descripción, cuenta de origen,
 * monto, saldo) y devuelve una fila por movimiento con monto distinto de cero.
 * Lo usan el Banco de 2026 y el de 2027.
 */
export interface FilaExtracto {
  fecha: string | null;
  descripcion: string | null;
  dependencia: string | null;
  monto: number;
  saldo: number | null;
}

const KEYS_FECHA = ["fecha", "fecha valor", "date", "value date", "posted"];
const KEYS_DESCRIPCION = [
  "descripcion",
  "descripción",
  "detalle",
  "concepto",
  "description",
  "transaccion",
  "transacción",
];
const KEYS_CUENTA = [
  "cuenta",
  "cuenta origen",
  "cuenta destino",
  "dependencia",
  "nro cuenta",
  "numero cuenta",
];
const KEYS_MONTO = ["monto", "valor", "amount", "importe", "movimiento"];
const KEYS_SALDO = ["saldo", "balance", "saldo cuenta"];

function normalizar(s: string) {
  return String(s).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function encontrarColumna(headers: string[], candidatos: string[]) {
  for (const c of candidatos) {
    const idx = headers.findIndex((h) => normalizar(h) === c);
    if (idx >= 0) return headers[idx];
  }
  for (const c of candidatos) {
    const idx = headers.findIndex((h) => normalizar(h).includes(c));
    if (idx >= 0) return headers[idx];
  }
  return null;
}

function toIsoDate(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (typeof raw === "number") {
    // Serial Excel
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  // dd/mm/yyyy o yyyy-mm-dd
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const anio = y.length === 2 ? "20" + y : y;
    return `${anio}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const ymd = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd)
    return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function toNumber(raw: unknown): number {
  if (raw === null || raw === undefined || raw === "") return 0;
  if (typeof raw === "number") return Math.round(raw);
  const s = String(raw).replace(/[^\d.-]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Lee el archivo del banco. Lanza un error que se puede mostrar si no sirve. */
export async function leerExtracto(file: File): Promise<FilaExtracto[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  // Primera hoja con datos
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: "",
    raw: true,
  });
  if (rows.length === 0) throw new Error("El archivo no tiene filas de datos");
  const headers = Object.keys(rows[0]);
  const colFecha = encontrarColumna(headers, KEYS_FECHA);
  const colDesc = encontrarColumna(headers, KEYS_DESCRIPCION);
  const colCuenta = encontrarColumna(headers, KEYS_CUENTA);
  const colMonto = encontrarColumna(headers, KEYS_MONTO);
  const colSaldo = encontrarColumna(headers, KEYS_SALDO);
  if (!colFecha || !colMonto) {
    throw new Error(
      `No se detectaron columnas necesarias. Encontré: ${headers.join(", ")}. Necesito al menos una columna Fecha y una Monto.`,
    );
  }

  const filas: FilaExtracto[] = [];
  for (const row of rows) {
    const fecha = toIsoDate(row[colFecha]);
    const monto = toNumber(row[colMonto]);
    if (!fecha || monto === 0) continue;
    let dependencia: string | null = null;
    if (colCuenta) {
      const raw = String(row[colCuenta] ?? "").trim();
      // El extracto a veces trae la cadena literal "null" en vez de celda vacía.
      dependencia = raw && raw.toLowerCase() !== "null" ? raw : null;
    }
    filas.push({
      fecha,
      descripcion: colDesc ? String(row[colDesc] ?? "").trim() || null : null,
      dependencia,
      monto,
      saldo: colSaldo ? toNumber(row[colSaldo]) : null,
    });
  }
  return filas;
}
