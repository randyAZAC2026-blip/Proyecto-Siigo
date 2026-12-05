// Lógica pura de sugerir-desglose: contexto para el modelo y validación de
// lo que propone. Sin dependencias de Deno ni de red, para poder probarla.

export const CONCEPTOS = [
  "AHORRO",
  "ACTIVIDADES",
  "RIFA_CHANCE",
  "ABONO_PRESTAMO",
  "INTERESES_PRESTAMO",
  "MULTA",
  "PRESTAMO",
] as const;
export type Concepto = (typeof CONCEPTOS)[number];
export type Confianza = "alta" | "media" | "baja";

export interface Movimiento {
  id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  dependencia: string | null;
}

export interface SocioCtx {
  id: number;
  nombre: string;
  tipo: string;
  cuota: number;
  /** Desgloses que la tesorería ya registró para este socio, del más al menos usado. */
  patrones: { patron: string; veces: number }[];
  /** Préstamo activo más reciente: el que recibe abonos e intereses al guardar. */
  prestamo: { saldo: number; tasa: number } | null;
}

export interface LineaPropuesta {
  concepto: Concepto;
  valor: number;
}

export interface PropuestaModelo {
  extracto_id: number;
  socio_id: number | null;
  lineas: LineaPropuesta[];
  confianza: Confianza;
  razon: string;
}

export interface Sugerencia {
  extracto_id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  dependencia: string | null;
  socio_id: number;
  socio_nombre: string;
  /** Vacío = solo se propone el socio; el desglose lo define la tesorería. */
  lineas: LineaPropuesta[];
  confianza: Confianza;
  razon: string;
}

export interface SinSugerencia {
  extracto_id: number;
  fecha: string;
  descripcion: string | null;
  monto: number;
  motivo: string;
}

/** Préstamo entregado sale de la natillera; todo lo demás entra. */
export const sentidoDe = (concepto: Concepto): "ingreso" | "egreso" =>
  concepto === "PRESTAMO" ? "egreso" : "ingreso";

/** Clave estable de un desglose: "AHORRO:100000+RIFA_CHANCE:5000". */
export function claveDesglose(lineas: { concepto: string; valor: number }[]): string {
  return lineas
    .map((l) => `${l.concepto}:${l.valor}`)
    .sort()
    .join("+");
}

/**
 * Agrupa los pagos creados en la app por movimiento del banco y cuenta, por
 * socio, cuántas veces se repite cada desglose. Un movimiento repartido entre
 * varios socios no enseña el patrón de ninguno y se descarta.
 */
export function patronesPorSocio(
  filas: { extracto_id: number; socio_id: number; concepto: string; valor: number }[],
): Map<number, { patron: string; veces: number }[]> {
  const porExtracto = new Map<number, typeof filas>();
  for (const f of filas) {
    const grupo = porExtracto.get(f.extracto_id) ?? [];
    grupo.push(f);
    porExtracto.set(f.extracto_id, grupo);
  }
  const cuenta = new Map<number, Map<string, number>>();
  for (const grupo of porExtracto.values()) {
    const socio = grupo[0].socio_id;
    if (grupo.some((g) => g.socio_id !== socio)) continue;
    const clave = claveDesglose(grupo);
    const m = cuenta.get(socio) ?? new Map<string, number>();
    m.set(clave, (m.get(clave) ?? 0) + 1);
    cuenta.set(socio, m);
  }
  const salida = new Map<number, { patron: string; veces: number }[]>();
  for (const [socio, m] of cuenta) {
    salida.set(
      socio,
      [...m.entries()]
        .map(([patron, veces]) => ({ patron, veces }))
        .sort((a, b) => b.veces - a.veces || a.patron.localeCompare(b.patron)),
    );
  }
  return salida;
}

/** Quita secuencias largas de dígitos (cuentas, celulares) antes de enviar el texto al modelo. */
export function sinNumerosLargos(texto: string | null): string {
  return (texto ?? "").replace(/\d{6,}/g, "#").trim();
}

/** Parte estable del prompt: reglas + socios. Orden determinista para que la caché sirva. */
export function construirSistema(socios: SocioCtx[], actividades: { nombre: string; valor_boleta: number }[]): string {
  const lineasSocios = [...socios]
    .sort((a, b) => a.id - b.id)
    .map((s) => {
      const partes = [`id ${s.id}`, s.nombre, s.tipo === "referido" ? "referido (solo préstamos)" : `cuota de ahorro ${s.cuota}`];
      if (s.patrones.length > 0) {
        partes.push(
          "desgloses usados: " +
            s.patrones
              .slice(0, 5)
              .map((p) => `${p.patron} (x${p.veces})`)
              .join("; "),
        );
      }
      if (s.prestamo) partes.push(`préstamo activo con saldo ${s.prestamo.saldo}, tasa mensual ${s.prestamo.tasa}`);
      return "- " + partes.join(" | ");
    })
    .join("\n");

  const lineasActividades =
    actividades.length > 0
      ? actividades.map((a) => `- ${a.nombre}${a.valor_boleta > 0 ? ` (boleta de ${a.valor_boleta})` : ""}`).join("\n")
      : "- (ninguna abierta)";

  return `Ayudas a la tesorera de una natillera (fondo de ahorro entre socios, en Colombia) a conciliar el extracto de Bancolombia. Cada movimiento pendiente debe quedar asignado a un socio y repartido en conceptos. Para cada movimiento que recibas, propón el socio y el desglose más probable.

La tesorera revisa cada propuesta antes de guardarla. Una propuesta dudosa marcada como dudosa le ahorra trabajo; una propuesta equivocada marcada como segura le daña la contabilidad. Por eso, cuando no haya base suficiente, dilo en lugar de adivinar.

Conceptos disponibles (valores en pesos, enteros, sin decimales):
- AHORRO: cuota de ahorro del socio. Suele ser su cuota o un múltiplo (varios meses juntos).
- RIFA_CHANCE: rifa mensual; lo habitual es 5000 o 10000 junto con el ahorro.
- ACTIVIDADES: aporte a actividades del grupo; lo habitual es 40000 o 60000.
- ABONO_PRESTAMO: pago a capital de un préstamo. Solo para socios con préstamo activo, y nunca mayor que el saldo.
- INTERESES_PRESTAMO: intereses de un préstamo. Solo para socios con préstamo activo; lo habitual es saldo × tasa mensual.
- MULTA: multa por mora.
- PRESTAMO: dinero que la natillera le entrega a un socio. Es el único concepto que sale.

Cómo debe cuadrar:
- Entrada (monto positivo): usa conceptos que entran y haz que sumen exactamente el monto.
- Salida (monto negativo): es un préstamo entregado. Si se descontaron intereses por adelantado, el desglose es PRESTAMO menos INTERESES_PRESTAMO y el neto debe ser el valor absoluto del monto (ejemplo: PRESTAMO 450000 e INTERESES_PRESTAMO 50000 para una salida de 400000).
- No repitas un concepto dentro del mismo movimiento.

Cómo identificar al socio, de la señal más fuerte a la más débil:
1. "socio_por_cuenta": la cuenta de origen ya se registró antes a nombre de ese socio.
2. Un nombre en la descripción (por ejemplo "TRANSF DE NAYIBE NAVA") que coincide con un solo socio de la lista.
3. El monto por sí solo no identifica a nadie: si es la única pista, deja socio_id en null.

Cómo proponer el desglose:
- Prefiere un desglose que ese socio ya haya usado y que cuadre con el monto.
- Si no hay uno, arma el desglose con su cuota de ahorro y los valores habituales de rifa y actividades, solo si cuadra de forma natural.
- Si identificas al socio pero no hay un desglose razonable, devuelve el socio con "lineas" vacío: la tesorera lo reparte a mano.

Movimientos que no parecen pagos de socios (compras, pagos PSE, comisiones, traslados propios): socio_id null, lineas vacío, y di en "razon" qué parece ser.

Confianza:
- alta: socio identificado por cuenta conocida y desglose que ese socio ya usó.
- media: socio identificado por nombre, o desglose armado con la cuota y valores habituales.
- baja: hay una pista, pero también otra lectura razonable.

"razon": una frase corta en español, para la tesorera, con la pista que usaste. No incluyas números de cuenta.

Devuelve exactamente una entrada por cada movimiento recibido, con su mismo "id" en "extracto_id".

Actividades abiertas:
${lineasActividades}

Socios activos:
${lineasSocios}`;
}

/** Parte variable del prompt: los movimientos del lote, sin números de cuenta. */
export function construirMovimientos(movs: Movimiento[], cuentaSocio: Map<string, number>): string {
  const filas = movs.map((m) => ({
    id: m.id,
    fecha: m.fecha,
    descripcion: sinNumerosLargos(m.descripcion),
    monto: m.monto,
    socio_por_cuenta: m.dependencia ? (cuentaSocio.get(m.dependencia) ?? null) : null,
  }));
  return `Movimientos pendientes por conciliar:\n${JSON.stringify(filas)}`;
}

type Veredicto = { ok: true; sugerencia: Sugerencia } | { ok: false; motivo: string };

/**
 * Revisa una propuesta del modelo con las mismas reglas que aplica
 * natillera_conciliar_extracto al guardar. Lo que no las cumple se devuelve
 * como "sin sugerencia": nunca se corrige ni se completa una propuesta.
 */
export function validarPropuesta(
  p: PropuestaModelo,
  mov: Movimiento,
  socios: Map<number, SocioCtx>,
  cuentaSocio: Map<string, number>,
): Veredicto {
  const razon = p.razon.trim() || "Sin explicación";
  if (p.socio_id == null) return { ok: false, motivo: razon };

  const socio = socios.get(p.socio_id);
  if (!socio) return { ok: false, motivo: "El socio propuesto no existe o no está activo." };

  const socioCuenta = mov.dependencia ? cuentaSocio.get(mov.dependencia) : undefined;
  const base = {
    extracto_id: mov.id,
    fecha: mov.fecha,
    descripcion: mov.descripcion,
    monto: mov.monto,
    dependencia: mov.dependencia,
    socio_id: socio.id,
    socio_nombre: socio.nombre,
  };

  // Solo socio: útil para abrir el registro con el socio ya puesto.
  if (p.lineas.length === 0) {
    return { ok: true, sugerencia: { ...base, lineas: [], confianza: socioCuenta === socio.id ? "media" : "baja", razon } };
  }

  if (p.lineas.some((l) => !Number.isInteger(l.valor) || l.valor <= 0)) {
    return { ok: false, motivo: "El desglose propuesto tiene valores que no son enteros positivos." };
  }
  const conceptos = p.lineas.map((l) => l.concepto);
  if (new Set(conceptos).size !== conceptos.length) {
    return { ok: false, motivo: "El desglose propuesto repite un concepto." };
  }

  const direccion = mov.monto > 0 ? "ingreso" : "egreso";
  let neto = 0;
  let enSentido = 0;
  for (const l of p.lineas) {
    if (sentidoDe(l.concepto) === direccion) {
      neto += l.valor;
      enSentido += 1;
    } else {
      neto -= l.valor;
    }
  }
  if (enSentido === 0) {
    return { ok: false, motivo: "El desglose propuesto no tiene ningún concepto en el sentido del movimiento." };
  }
  if (neto !== Math.abs(mov.monto)) {
    return { ok: false, motivo: "El desglose propuesto no cuadra con el monto del movimiento." };
  }

  const prestamoNuevo = p.lineas.find((l) => l.concepto === "PRESTAMO");
  const abono = p.lineas.find((l) => l.concepto === "ABONO_PRESTAMO");
  const tocaPrestamo = abono || p.lineas.some((l) => l.concepto === "INTERESES_PRESTAMO");
  if (tocaPrestamo && !prestamoNuevo && !socio.prestamo) {
    return { ok: false, motivo: `${socio.nombre} no tiene un préstamo activo al cual aplicar abonos o intereses.` };
  }
  const saldo = prestamoNuevo ? prestamoNuevo.valor : (socio.prestamo?.saldo ?? 0);
  if (abono && abono.valor > saldo) {
    return { ok: false, motivo: "El abono propuesto es mayor que el saldo del préstamo." };
  }

  // "alta" se gana con datos, no con la palabra del modelo.
  let confianza: Confianza = p.confianza;
  let razonFinal = razon;
  const patronConocido = socio.patrones.some((x) => x.patron === claveDesglose(p.lineas));
  if (socioCuenta !== undefined && socioCuenta !== socio.id) {
    confianza = "baja";
    const otro = socios.get(socioCuenta);
    if (otro) razonFinal = `${razon} (la cuenta de origen suele ser de ${otro.nombre})`;
  } else if (confianza === "alta" && !(socioCuenta === socio.id && patronConocido)) {
    confianza = "media";
  }

  return { ok: true, sugerencia: { ...base, lineas: p.lineas, confianza, razon: razonFinal } };
}

/** Cruza las propuestas con el lote: una por movimiento; las que falten o sobren no pasan. */
export function armarRespuesta(
  propuestas: PropuestaModelo[],
  movs: Movimiento[],
  socios: Map<number, SocioCtx>,
  cuentaSocio: Map<string, number>,
): { sugerencias: Sugerencia[]; sin_sugerencia: SinSugerencia[] } {
  const porId = new Map<number, PropuestaModelo>();
  for (const p of propuestas) if (!porId.has(p.extracto_id)) porId.set(p.extracto_id, p);

  const sugerencias: Sugerencia[] = [];
  const sin_sugerencia: SinSugerencia[] = [];
  for (const mov of movs) {
    const p = porId.get(mov.id);
    const v: Veredicto = p
      ? validarPropuesta(p, mov, socios, cuentaSocio)
      : { ok: false, motivo: "El modelo no devolvió una propuesta para este movimiento." };
    if (v.ok) sugerencias.push(v.sugerencia);
    else {
      sin_sugerencia.push({
        extracto_id: mov.id,
        fecha: mov.fecha,
        descripcion: mov.descripcion,
        monto: mov.monto,
        motivo: v.motivo,
      });
    }
  }
  return { sugerencias, sin_sugerencia };
}
