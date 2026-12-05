/**
 * Duplicados del banco. Dos movimientos son el mismo si coinciden banco,
 * fecha, monto, descripción, cuenta de origen (dependencia) y saldo; si uno de
 * los dos no trae cuenta o saldo, ese dato no los diferencia. Es la misma regla
 * que usan la base al importar y natillera_borrar_movimientos_duplicados.
 */

export interface MovimientoBanco {
  id: number;
  banco: string;
  fecha: string;
  monto: number;
  descripcion: string | null;
  dependencia: string | null;
  saldo: number | null;
  /** Cuándo se cargó (fecha y hora), o null si vino en la carga inicial. */
  cargado: string | null;
  /** Unido a algún pago: no se puede borrar. */
  unido: boolean;
}

export interface FilaDuplicada extends MovimientoBanco {
  /** Id del movimiento anterior igual (null = es el original, se queda). */
  copiaDe: number | null;
}

export interface GrupoDuplicados {
  clave: string;
  fecha: string;
  monto: number;
  descripcion: string | null;
  filas: FilaDuplicada[];
}

const texto = (s: string | null) => (s ?? "").trim();

export function sonIguales(a: MovimientoBanco, b: MovimientoBanco): boolean {
  return (
    a.banco === b.banco &&
    a.fecha === b.fecha &&
    a.monto === b.monto &&
    texto(a.descripcion) === texto(b.descripcion) &&
    (a.dependencia === b.dependencia || !a.dependencia || !b.dependencia) &&
    (a.saldo === b.saldo || a.saldo == null || b.saldo == null)
  );
}

/**
 * Grupos con al menos una copia que se pueda borrar (sin unir a pagos). En
 * cada grupo, el primero cargado es el original; los demás iguales a él (o a
 * otra copia) son copias.
 */
export function buscarDuplicados(movimientos: MovimientoBanco[]): GrupoDuplicados[] {
  const porClave = new Map<string, MovimientoBanco[]>();
  for (const m of movimientos) {
    const k = `${m.banco}|${m.fecha}|${m.monto}|${texto(m.descripcion)}`;
    const lista = porClave.get(k) ?? [];
    lista.push(m);
    porClave.set(k, lista);
  }
  const grupos: GrupoDuplicados[] = [];
  for (const [k, lista] of porClave) {
    if (lista.length < 2) continue;
    const orden = [...lista].sort((a, b) => a.id - b.id);
    const raiz = new Map<number, number>();
    const filas: FilaDuplicada[] = orden.map((m, i) => {
      const anterior = orden.slice(0, i).find((o) => sonIguales(o, m));
      if (anterior) raiz.set(m.id, raiz.get(anterior.id) ?? anterior.id);
      return { ...m, copiaDe: anterior ? anterior.id : null };
    });
    // Un grupo por original, con sus copias.
    const porRaiz = new Map<number, FilaDuplicada[]>();
    for (const f of filas) {
      const r = raiz.get(f.id) ?? f.id;
      porRaiz.set(r, [...(porRaiz.get(r) ?? []), f]);
    }
    for (const [r, fs] of porRaiz) {
      if (fs.length < 2 || !fs.some((f) => f.copiaDe != null && !f.unido)) continue;
      grupos.push({ clave: `${k}|${r}`, fecha: fs[0].fecha, monto: fs[0].monto, descripcion: fs[0].descripcion, filas: fs });
    }
  }
  return grupos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.monto - b.monto);
}

export interface FilaArchivo {
  fecha: string | null;
  descripcion: string | null;
  dependencia: string | null;
  monto: number;
  saldo: number | null;
}

/**
 * Filas repetidas dentro de un mismo archivo (idénticas en fecha, monto,
 * descripción, cuenta y saldo). Devuelve el índice de cada repetida y cuántas
 * veces va (2 = la segunda).
 */
export function repetidasEnArchivo(filas: FilaArchivo[]): { indice: number; vez: number }[] {
  const vistas = new Map<string, number>();
  const repetidas: { indice: number; vez: number }[] = [];
  filas.forEach((f, i) => {
    const k = `${f.fecha}|${f.monto}|${texto(f.descripcion)}|${f.dependencia ?? ""}|${f.saldo ?? ""}`;
    const vez = (vistas.get(k) ?? 0) + 1;
    vistas.set(k, vez);
    if (vez > 1) repetidas.push({ indice: i, vez });
  });
  return repetidas;
}
