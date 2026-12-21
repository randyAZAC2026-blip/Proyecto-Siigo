// natillera-backend/server.js
// API HTTP local sobre natillera.db.
//
// Uso:
//   pnpm dev          → arranca en http://localhost:4000 con --watch
//   pnpm start        → arranca sin auto-reload
//
// Variables de entorno:
//   NAT_DB   → ruta al archivo natillera.db
//              (default: ../scripts/natillera-migracion/natillera.db)
//   NAT_PORT → puerto (default 4000)
//
// Solo escucha en localhost — no expone la BD a la red.

// Silenciar el ExperimentalWarning de node:sqlite antes de importar el módulo.
process.removeAllListeners("warning");
process.on("warning", (w) => {
  if (w.name === "ExperimentalWarning" && /SQLite/i.test(w.message)) return;
  console.warn(`(node) ${w.name}: ${w.message}`);
});

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import * as motor from "../natillera-app/src/lib/natillera/motorLiquidacion.js";

// Reutilizamos el schema/DDL/vistas del script de migración para que
// una versión nueva del backend recree automáticamente cualquier vista
// añadida (evita "no such table: vw_xxx" cuando la BD fue creada con
// una versión previa). inicializarDB() usa CREATE TABLE IF NOT EXISTS
// y DROP VIEW IF EXISTS + CREATE VIEW — nunca borra datos.
const { inicializarDB } = await import(
  "../scripts/natillera-migracion/database.js"
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DB_PATH = path.resolve(
  process.env.NAT_DB ||
    path.join(__dirname, "..", "scripts", "natillera-migracion", "natillera.db"),
);
const PORT = Number(process.env.NAT_PORT) || 4000;

if (!fs.existsSync(DB_PATH)) {
  console.error(`❌ No existe la BD en ${DB_PATH}`);
  console.error("   Corre primero el importador:");
  console.error("     cd scripts/natillera-migracion");
  console.error('     node importador.js "ruta\\a\\tu\\excel.xlsm"');
  process.exit(1);
}

let db;
try {
  // Modo lectura+escritura + refresca schema/vistas.
  db = inicializarDB(DB_PATH);
  console.log("🔄 Schema y vistas sincronizadas.");
} catch (err) {
  console.error(`❌ Error abriendo la BD en ${DB_PATH}`);
  console.error(`   ${err.message}`);
  process.exit(1);
}

const app = express();
app.use(cors({ origin: /^http:\/\/localhost:\d+$/ }));
app.use(express.json());

// Middleware chico que envuelve `db.prepare(...).all()` en try/catch para
// devolver 500 con JSON en vez de romper el servidor.
function query(sql, params = []) {
  return db.prepare(sql).all(...(Array.isArray(params) ? params : [params]));
}
function queryOne(sql, params = []) {
  return db.prepare(sql).get(...(Array.isArray(params) ? params : [params]));
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, db: DB_PATH });
});

// ---------------- Resumen del dashboard ----------------
app.get("/api/resumen", (_req, res) => {
  const r = queryOne(`
    SELECT
      (SELECT COUNT(*) FROM socios WHERE tipo='persona') AS socios_activos,
      (SELECT COUNT(*) FROM socios WHERE tipo='cuenta_admin') AS cuentas_admin,
      (SELECT COUNT(*) FROM transacciones) AS n_transacciones,
      (SELECT COUNT(*) FROM movimientos_banco) AS n_bancos,
      (SELECT COUNT(*) FROM movimientos_banco
         WHERE socio_id IS NULL AND detalle_origen IS NULL AND transaccion_id IS NULL) AS pendientes_conciliar,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='AHORRO'), 0) AS ahorros,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='ACTIVIDADES'), 0) AS actividades,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='RIFA_CHANCE'), 0) AS rifa,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='INTERESES_PRESTAMO'), 0) AS intereses,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='PRESTAMO'), 0) AS prestamos_desembolsados,
      COALESCE((SELECT SUM(valor) FROM transacciones WHERE concepto='ABONO_PRESTAMO'), 0) AS abonos_prestamos,
      COALESCE((SELECT SUM(valor) FROM multas), 0) AS multas,
      (SELECT COUNT(DISTINCT socio_id) FROM transacciones
         WHERE concepto='AHORRO'
           AND strftime('%Y-%m', fecha_pago) = strftime('%Y-%m','now')) AS al_dia_mes_count,
      (SELECT COUNT(*) FROM prestamos p
         WHERE p.estado='activo' AND p.monto_prestado > 0
           AND COALESCE(
             (SELECT MAX(fecha_abono) FROM abonos_prestamos WHERE prestamo_id = p.id),
             p.fecha_desembolso
           ) < date('now','-30 days')) AS prestamos_sin_abono_reciente
  `);
  // Actividad activa más reciente (null si no hay).
  const activa = queryOne(`
    SELECT a.id, a.nombre,
           (SELECT COUNT(*) FROM actividad_boletas WHERE actividad_id=a.id AND pagada=1) AS pagadas,
           (SELECT COUNT(*) FROM actividad_boletas WHERE actividad_id=a.id) AS total
      FROM actividades a
     WHERE a.estado = 'activa'
     ORDER BY a.creado_en DESC
     LIMIT 1
  `);
  res.json({
    socios_activos: r.socios_activos,
    cuentas_admin: r.cuentas_admin,
    n_transacciones: r.n_transacciones,
    n_bancos: r.n_bancos,
    pendientes_conciliar: r.pendientes_conciliar,
    ahorros: r.ahorros,
    actividades: r.actividades,
    rifa: r.rifa,
    intereses: r.intereses,
    prestamos_desembolsados: r.prestamos_desembolsados,
    abonos_prestamos: r.abonos_prestamos,
    multas: r.multas,
    deuda_pendiente: r.prestamos_desembolsados - r.abonos_prestamos,
    utilidad_ciclo: r.intereses + r.multas + r.rifa,
    total_aportado: r.ahorros + r.actividades + r.rifa + r.intereses + r.abonos_prestamos,
    al_dia_mes: { al_dia: r.al_dia_mes_count, total: r.socios_activos },
    actividad_activa: activa
      ? { id: activa.id, nombre: activa.nombre, pagadas: activa.pagadas, total: activa.total }
      : null,
    prestamos_sin_abono_reciente: r.prestamos_sin_abono_reciente,
  });
});

// ---------------- Saldo por socio ----------------
app.get("/api/socios", (req, res) => {
  const soloPersona = req.query.tipo !== "todos";
  const filtro = soloPersona ? "WHERE tipo = 'persona'" : "";
  res.json(
    query(`
      SELECT id, nombre, tipo, estado, cuota_sostenimiento,
             ahorro, actividades, rifa_chance, intereses_pagados,
             abonado_a_prestamos, prestamos_recibidos, multas_pagadas,
             total_aportado, saldo_prestamos
        FROM vw_saldo_por_socio
        ${filtro}
        ORDER BY total_aportado DESC
    `),
  );
});

app.get("/api/socios/:id", (req, res) => {
  const id = Number(req.params.id);
  const socio = queryOne(
    `SELECT * FROM vw_saldo_por_socio WHERE id = ?`,
    [id],
  );
  if (!socio) return res.status(404).json({ error: "Socio no encontrado" });
  const historial = query(
    `SELECT t.id, t.fecha_pago, t.concepto, t.tipo, t.valor,
            p.nombre AS periodo
       FROM transacciones t
       LEFT JOIN periodos p ON p.id = t.periodo_id
       WHERE t.socio_id = ?
       ORDER BY t.fecha_pago, t.id`,
    [id],
  );
  res.json({ socio, historial });
});

// ---------------- Matrices socio × mes ----------------
app.get("/api/matriz-ahorro", (_req, res) => {
  const filas = query(`
    SELECT socio_id, nombre, periodo, orden_periodo, valor
      FROM vw_matriz_ahorro
      ORDER BY nombre, orden_periodo
  `);
  res.json(pivot(filas));
});

app.get("/api/matriz-actividades", (_req, res) => {
  const filas = query(`
    SELECT socio_id, nombre, periodo, orden_periodo, valor
      FROM vw_matriz_actividades
      ORDER BY nombre, orden_periodo
  `);
  res.json(pivot(filas));
});

function pivot(filas) {
  const meses = [];
  const porSocio = new Map();
  for (const f of filas) {
    if (!meses.find((m) => m.nombre === f.periodo)) {
      meses.push({ nombre: f.periodo, orden: f.orden_periodo });
    }
    if (!porSocio.has(f.socio_id)) {
      porSocio.set(f.socio_id, {
        socio_id: f.socio_id,
        nombre: f.nombre,
        celdas: {},
        total: 0,
      });
    }
    const row = porSocio.get(f.socio_id);
    row.celdas[f.periodo] = f.valor;
    row.total += f.valor;
  }
  meses.sort((a, b) => a.orden - b.orden);
  return { meses, socios: [...porSocio.values()] };
}

// ---------------- Liquidación, mora, rifas y simulador ----------------
// Todo el cálculo vive en natillera-app/src/lib/natillera/motorLiquidacion.js
// (el mismo que usa el modo Supabase). Aquí solo se cargan los datos.
//
// Mora: $1.000/día desde MORA_DESDE (default 2026-08-01). APAGADA por
// defecto (en el cierre 2025-26 no se cobra); se activa con MORA_HABILITADA=true.
const CONFIG_MORA = {
  habilitada: process.env.MORA_HABILITADA === "true",
  desde: process.env.MORA_DESDE || motor.MORA_DESDE,
};

function tieneColumna(tabla, columna) {
  return query(`PRAGMA table_info(${tabla})`).some((c) => c.name === columna);
}

function entradaMotor(hoy) {
  const conReferidos = tieneColumna("socios", "referido_por");
  return {
    hoy: hoy || motor.hoyISO(),
    mora: CONFIG_MORA,
    base: query(`
      SELECT id, nombre, cuota_sostenimiento,
             ahorro, actividades, rifa_chance, intereses_pagados, total_aportes,
             deducc_prestamo, deducc_multas
        FROM vw_liquidacion_anual
    `),
    socios: query(
      `SELECT id, nombre, cuota_sostenimiento, tipo, estado${conReferidos ? ", referido_por" : ""} FROM socios`,
    ),
    periodos: query(`SELECT id, nombre, orden, fecha_corte_ahorro FROM periodos ORDER BY orden`),
    pagosAhorro: query(
      `SELECT socio_id, periodo_id, fecha_pago FROM transacciones
        WHERE concepto = 'AHORRO' AND periodo_id IS NOT NULL`,
    ),
    prestamos: query(
      `SELECT p.id, p.socio_id, s.nombre AS socio, p.fecha_desembolso, p.monto_prestado,
              p.tasa_interes, p.estado
         FROM prestamos p JOIN socios s ON s.id = p.socio_id
        WHERE p.estado = 'activo'`,
    ),
    abonos: query(
      `SELECT id, prestamo_id, fecha_abono, intereses_pagados, capital_pagado FROM abonos_prestamos`,
    ),
    boletas: query(
      `SELECT b.id, b.socio_id, b.actividad_id, a.nombre AS actividad, a.tipo, b.numero,
              a.valor_boleta, a.fecha_evento, a.estado, b.pagada
         FROM actividad_boletas b JOIN actividades a ON a.id = b.actividad_id
        WHERE b.pagada = 0 AND b.socio_id IS NOT NULL`,
    ).map((b) => ({ ...b, pagada: !!b.pagada })),
  };
}

// Cada socio recibe lo que aportó (ahorro + actividades + rifa + intereses
// pagados) menos sus deudas: saldo de préstamos, multas, mora de ahorro,
// mora de intereses y boletas de rifa sin pagar.
app.get("/api/liquidacion", (_req, res) => {
  res.json(motor.liquidacionConDeducciones(entradaMotor()));
});

// Moras y rifas atrasadas por socio, con su detalle.
app.get("/api/pendientes", (req, res) => {
  res.json(motor.pendientesPorSocio(entradaMotor(), req.query.fecha_corte));
});

app.get("/api/mora-ahorros", (req, res) => {
  const e = entradaMotor(req.query.hoy);
  const filas = motor.calcularMoraAhorros({
    periodos: e.periodos,
    socios: e.socios.filter((s) => s.tipo === "persona" && s.estado === "activo"),
    pagos: e.pagosAhorro,
    hoy: e.hoy,
    mora: e.mora,
  });
  res.json(motor.reporteMora(filas, { hoy: e.hoy, mora: e.mora, clave: "socios", detalle: req.query.detalle === "true" }));
});

app.get("/api/mora-intereses", (req, res) => {
  const e = entradaMotor(req.query.hoy);
  const filas = motor.calcularMoraPrestamos({ prestamos: e.prestamos, abonos: e.abonos, hoy: e.hoy, mora: e.mora });
  res.json(motor.reporteMora(filas, { hoy: e.hoy, mora: e.mora, clave: "prestamos", detalle: req.query.detalle === "true" }));
});

// Simulador de liquidación (NO persiste nada). Parámetros en
// SimuladorParams (natillera-app/src/lib/dashboard/api.ts), incluida la
// proyección al cierre: { proyeccion: { hasta: "2027-11-30", recuperacion: 1 } }.
app.post("/api/liquidacion/simular", (req, res) => {
  try {
    res.json(motor.simularLiquidacion(entradaMotor(), req.body ?? {}));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---------------- Matriz de préstamos ----------------
app.get("/api/matriz-prestamos", (_req, res) => {
  const filas = query(`
    SELECT socio_id, nombre, periodo, orden_periodo, abono, intereses, total
      FROM vw_matriz_prestamos
      ORDER BY nombre, orden_periodo
  `);
  const meses = [];
  const porSocio = new Map();
  for (const f of filas) {
    if (!meses.find((m) => m.nombre === f.periodo)) {
      meses.push({ nombre: f.periodo, orden: f.orden_periodo });
    }
    if (!porSocio.has(f.socio_id)) {
      porSocio.set(f.socio_id, {
        socio_id: f.socio_id,
        nombre: f.nombre,
        celdas: {},
        totalAbono: 0,
        totalIntereses: 0,
        total: 0,
      });
    }
    const row = porSocio.get(f.socio_id);
    row.celdas[f.periodo] = {
      abono: f.abono,
      intereses: f.intereses,
      total: f.total,
    };
    row.totalAbono += f.abono;
    row.totalIntereses += f.intereses;
    row.total += f.total;
  }
  meses.sort((a, b) => a.orden - b.orden);
  // Solo socios con al menos un movimiento de préstamo
  const socios = [...porSocio.values()].filter((s) => s.total > 0);
  res.json({ meses, socios });
});

// ---------------- Conciliación bancaria ----------------
app.get("/api/bancos", (_req, res) => {
  const resumen = query(`
    SELECT banco,
           COUNT(*) AS n_movs,
           COALESCE(SUM(CASE WHEN monto > 0 THEN monto ELSE 0 END), 0) AS ingresos,
           COALESCE(SUM(CASE WHEN monto < 0 THEN -monto ELSE 0 END), 0) AS egresos,
           COALESCE(SUM(CASE WHEN monto > 0 AND detalle_origen != 'PERSONAL'
                             THEN monto ELSE 0 END), 0) AS ingresos_natillera
      FROM movimientos_banco
      GROUP BY banco
      ORDER BY banco
  `);
  res.json(resumen);
});

// ---------------- Ahorros por periodo ----------------
app.get("/api/ahorros-por-periodo", (_req, res) => {
  res.json(
    query(`
      SELECT p.id, p.nombre, p.orden, p.fecha_corte_ahorro,
             COALESCE(SUM(t.valor), 0) AS ahorro,
             COUNT(t.id) AS n_pagos
        FROM periodos p
        LEFT JOIN transacciones t ON t.periodo_id = p.id AND t.concepto = 'AHORRO'
        GROUP BY p.id
        ORDER BY p.orden
    `),
  );
});

// ---------------- Deudores (préstamos activos) ----------------
app.get("/api/deudores", (_req, res) => {
  res.json(
    query(`
      SELECT s.id, s.nombre,
             p.id AS prestamo_id,
             p.monto_prestado,
             p.monto_prestado - COALESCE((
               SELECT SUM(capital_pagado) FROM abonos_prestamos WHERE prestamo_id = p.id
             ), 0) AS saldo,
             COALESCE((SELECT SUM(intereses_pagados)
                       FROM abonos_prestamos WHERE prestamo_id = p.id), 0) AS intereses_pagados,
             p.fecha_desembolso
        FROM prestamos p
        JOIN socios s ON s.id = p.socio_id
        WHERE p.estado = 'activo' AND p.monto_prestado > 0
        ORDER BY saldo DESC
    `),
  );
});

// ---------------- Morosos ----------------
app.get("/api/morosos", (req, res) => {
  const dias = Number(req.query.dias) || 60;
  res.json(
    query(
      `SELECT s.id, s.nombre, s.cuota_sostenimiento, MAX(t.fecha_pago) AS ultimo_aporte
         FROM socios s
         LEFT JOIN transacciones t ON t.socio_id = s.id AND t.concepto = 'AHORRO'
         WHERE s.tipo = 'persona' AND s.estado = 'activo'
         GROUP BY s.id
         HAVING ultimo_aporte IS NULL OR ultimo_aporte < date('now', '-' || ? || ' days')
         ORDER BY ultimo_aporte ASC NULLS FIRST`,
      [dias],
    ),
  );
});

// ---------------- Catálogo de periodos (para selects) ----------------
app.get("/api/periodos", (_req, res) => {
  res.json(
    query(`
      SELECT id, nombre, orden, fecha_corte_ahorro, fecha_corte_actividad, estado
        FROM periodos
        ORDER BY orden
    `),
  );
});

// ---------------- Extracto bancario detallado ----------------
// Filtros: banco, conciliado (true/false), origen (NATILLERA/PERSONAL/...),
// desde, hasta, q (búsqueda libre en descripción/nombre), limit, offset.
app.get("/api/extractos", (req, res) => {
  const where = [];
  const params = [];
  if (req.query.banco) {
    where.push("mb.banco = ?");
    params.push(String(req.query.banco));
  }
  if (req.query.origen) {
    where.push("mb.detalle_origen = ?");
    params.push(String(req.query.origen));
  }
  if (req.query.conciliado === "true") {
    where.push("mb.transaccion_id IS NOT NULL");
  } else if (req.query.conciliado === "false") {
    where.push("mb.transaccion_id IS NULL");
  }
  if (req.query.desde) {
    where.push("mb.fecha >= ?");
    params.push(String(req.query.desde));
  }
  if (req.query.hasta) {
    where.push("mb.fecha <= ?");
    params.push(String(req.query.hasta));
  }
  if (req.query.q) {
    where.push("(mb.descripcion LIKE ? OR s.nombre LIKE ?)");
    const like = `%${req.query.q}%`;
    params.push(like, like);
  }
  if (req.query.socio_id) {
    where.push("mb.socio_id = ?");
    params.push(Number(req.query.socio_id));
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const offset = Number(req.query.offset) || 0;

  const total = queryOne(
    `SELECT COUNT(*) AS n
       FROM movimientos_banco mb
       LEFT JOIN socios s ON s.id = mb.socio_id
       ${whereSql}`,
    params,
  ).n;

  const filas = query(
    `SELECT mb.id, mb.banco, mb.fecha, mb.descripcion, mb.monto, mb.saldo_cuenta,
            mb.detalle_origen, mb.dependencia, mb.socio_id, s.nombre AS socio_nombre,
            mb.transaccion_id
       FROM movimientos_banco mb
       LEFT JOIN socios s ON s.id = mb.socio_id
       ${whereSql}
       ORDER BY mb.fecha DESC, mb.id DESC
       LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  res.json({ total, limit, offset, filas });
});

// ---------------- Vincular movimiento bancario con transacción ----------------
app.post("/api/extractos/:id/vincular", (req, res) => {
  const id = Number(req.params.id);
  const { transaccion_id } = req.body ?? {};
  if (transaccion_id !== null && !Number.isInteger(transaccion_id)) {
    return res.status(400).json({ error: "transaccion_id debe ser entero o null" });
  }
  const info = db
    .prepare(`UPDATE movimientos_banco SET transaccion_id = ? WHERE id = ?`)
    .run(transaccion_id, id);
  if (info.changes === 0) {
    return res.status(404).json({ error: "Movimiento no encontrado" });
  }
  res.json({ ok: true });
});

// ---------------- Marcar origen de un movimiento (NATILLERA/PERSONAL) ----------------
app.post("/api/extractos/:id/origen", (req, res) => {
  const id = Number(req.params.id);
  const { detalle_origen } = req.body ?? {};
  const validos = ["NATILLERA", "PERSONAL", "N/A", null];
  if (!validos.includes(detalle_origen)) {
    return res.status(400).json({
      error: `detalle_origen debe ser uno de: ${validos.filter(Boolean).join(", ")} o null`,
    });
  }
  const info = db
    .prepare(`UPDATE movimientos_banco SET detalle_origen = ? WHERE id = ?`)
    .run(detalle_origen, id);
  if (info.changes === 0) return res.status(404).json({ error: "Movimiento no encontrado" });
  res.json({ ok: true });
});

// ---------------- Asignar socio a un movimiento bancario ----------------
app.post("/api/extractos/:id/socio", (req, res) => {
  const id = Number(req.params.id);
  const { socio_id } = req.body ?? {};
  if (socio_id !== null && !(Number.isInteger(socio_id) && socio_id >= 0)) {
    return res.status(400).json({ error: "socio_id debe ser entero o null" });
  }
  if (socio_id !== null) {
    const existe = queryOne(`SELECT id FROM socios WHERE id = ?`, [socio_id]);
    if (!existe) return res.status(400).json({ error: "El socio no existe" });
  }
  const info = db
    .prepare(`UPDATE movimientos_banco SET socio_id = ?, asociado_manual = 1, asociado_manual_fecha = datetime('now') WHERE id = ?`)
    .run(socio_id, id);
  if (info.changes === 0) return res.status(404).json({ error: "Movimiento no encontrado" });
  res.json({ ok: true });
});

// ---------------- Sugerencias de socio por número de cuenta (aprendizaje) ----------------
// Devuelve mapa { dependencia -> { socio_id, socio_nombre, frecuencia } }
// basado en movimientos históricos donde esa misma cuenta ya se asignó.
app.get("/api/extractos/sugerencias/dependencia", (_req, res) => {
  const filas = query(
    `WITH ranked AS (
       SELECT mb.dependencia,
              mb.socio_id,
              COUNT(*) AS frecuencia,
              ROW_NUMBER() OVER (
                PARTITION BY mb.dependencia
                ORDER BY COUNT(*) DESC, MAX(mb.id) DESC
              ) AS rn
         FROM movimientos_banco mb
        WHERE mb.dependencia IS NOT NULL
          AND mb.dependencia <> ''
          AND mb.socio_id IS NOT NULL
        GROUP BY mb.dependencia, mb.socio_id
     )
     SELECT r.dependencia,
            r.socio_id,
            s.nombre AS socio_nombre,
            r.frecuencia
       FROM ranked r
       JOIN socios s ON s.id = r.socio_id
      WHERE r.rn = 1`,
  );
  res.json({ sugerencias: filas });
});

// ---------------- Registrar pago manual ----------------
// Crea una fila en `transacciones` + entrada en `movimientos` (log auditoría).
// Opcionalmente, vincula un movimiento bancario existente (extracto_id).
const CONCEPTOS_VALIDOS = new Set([
  "AHORRO",
  "ACTIVIDADES",
  "RIFA_CHANCE",
  "PRESTAMO",
  "ABONO_PRESTAMO",
  "INTERESES_PRESTAMO",
  "MULTA",
]);
const TIPO_POR_CONCEPTO = {
  AHORRO: "ingreso",
  ACTIVIDADES: "ingreso",
  RIFA_CHANCE: "ingreso",
  PRESTAMO: "egreso",
  ABONO_PRESTAMO: "ingreso",
  INTERESES_PRESTAMO: "ingreso",
  MULTA: "ingreso",
};

app.post("/api/transacciones", (req, res) => {
  const { socio_id, concepto, valor, fecha_pago, periodo_id, notas, extracto_id } =
    req.body ?? {};

  if (!Number.isInteger(socio_id))
    return res.status(400).json({ error: "socio_id debe ser entero" });
  if (!CONCEPTOS_VALIDOS.has(concepto))
    return res.status(400).json({
      error: `concepto inválido — usa: ${[...CONCEPTOS_VALIDOS].join(", ")}`,
    });
  const montoLimpio = Math.abs(Math.round(Number(valor) || 0));
  if (montoLimpio <= 0)
    return res.status(400).json({ error: "valor debe ser mayor que 0" });
  if (fecha_pago && !/^\d{4}-\d{2}-\d{2}$/.test(fecha_pago))
    return res.status(400).json({ error: "fecha_pago debe ser YYYY-MM-DD" });
  if (periodo_id != null && !Number.isInteger(periodo_id))
    return res.status(400).json({ error: "periodo_id debe ser entero o null" });

  const socio = queryOne(`SELECT id FROM socios WHERE id = ?`, [socio_id]);
  if (!socio) return res.status(400).json({ error: "socio_id no existe" });
  if (periodo_id != null) {
    const p = queryOne(`SELECT id FROM periodos WHERE id = ?`, [periodo_id]);
    if (!p) return res.status(400).json({ error: "periodo_id no existe" });
  }

  const tipo = TIPO_POR_CONCEPTO[concepto];
  // fila_origen negativo = registro manual (Excel es positivo).
  const filaOrigen = -Date.now();

  db.exec("BEGIN");
  try {
    const insTx = db.prepare(`
      INSERT INTO transacciones (
        socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const info = insTx.run(
      socio_id,
      periodo_id ?? null,
      concepto,
      tipo,
      montoLimpio,
      fecha_pago || null,
      notas || null,
      filaOrigen,
    );
    const txId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      socio_id,
      txId,
      tipo,
      concepto,
      montoLimpio,
      fecha_pago || null,
      JSON.stringify({ origen: "manual", ip: req.ip }),
    );

    // Si viene con extracto_id, vinculamos el movimiento bancario.
    if (extracto_id != null) {
      const upd = db
        .prepare(`UPDATE movimientos_banco SET transaccion_id = ? WHERE id = ?`)
        .run(txId, extracto_id);
      if (upd.changes === 0) {
        db.exec("ROLLBACK");
        return res.status(400).json({ error: "extracto_id no existe" });
      }
    }

    db.exec("COMMIT");
    res.json({ id: txId, socio_id, concepto, tipo, valor: montoLimpio });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---------------- Registrar desglose de un pago bancario ----------------
// Un movimiento bancario puede corresponder a varios conceptos.
// Ejemplo: $205 recibidos → 100 AHORRO + 50 ABONO_PRESTAMO + 20 INTERESES + 30 ACTIVIDADES + 5 RIFA.
// Todas las líneas se crean en una sola transacción SQL; si algo falla,
// no queda nada persistido. El extracto se vincula a la primera línea.
app.post("/api/transacciones/desglose", (req, res) => {
  const { socio_id, extracto_id, fecha_pago, periodo_id, notas, lineas } =
    req.body ?? {};

  if (!Number.isInteger(socio_id))
    return res.status(400).json({ error: "socio_id debe ser entero" });
  if (!Array.isArray(lineas) || lineas.length === 0)
    return res.status(400).json({ error: "lineas debe ser un array con al menos un ítem" });
  if (extracto_id != null && !Number.isInteger(extracto_id))
    return res.status(400).json({ error: "extracto_id debe ser entero o null" });
  if (periodo_id != null && !Number.isInteger(periodo_id))
    return res.status(400).json({ error: "periodo_id debe ser entero o null" });
  if (fecha_pago && !/^\d{4}-\d{2}-\d{2}$/.test(fecha_pago))
    return res.status(400).json({ error: "fecha_pago debe ser YYYY-MM-DD" });

  const socio = queryOne(`SELECT id FROM socios WHERE id = ?`, [socio_id]);
  if (!socio) return res.status(400).json({ error: "socio_id no existe" });
  if (periodo_id != null) {
    const p = queryOne(`SELECT id FROM periodos WHERE id = ?`, [periodo_id]);
    if (!p) return res.status(400).json({ error: "periodo_id no existe" });
  }
  if (extracto_id != null) {
    const e = queryOne(`SELECT id FROM movimientos_banco WHERE id = ?`, [extracto_id]);
    if (!e) return res.status(400).json({ error: "extracto_id no existe" });
  }

  // Validar cada línea
  const preparadas = [];
  for (const [i, l] of lineas.entries()) {
    if (!CONCEPTOS_VALIDOS.has(l?.concepto))
      return res.status(400).json({
        error: `Línea ${i + 1}: concepto inválido "${l?.concepto}"`,
      });
    const valor = Math.abs(Math.round(Number(l.valor) || 0));
    if (valor <= 0)
      return res.status(400).json({ error: `Línea ${i + 1}: valor debe ser > 0` });
    preparadas.push({
      concepto: l.concepto,
      tipo: TIPO_POR_CONCEPTO[l.concepto],
      valor,
      notas: l.notas ?? null,
    });
  }

  db.exec("BEGIN");
  try {
    const insTx = db.prepare(`
      INSERT INTO transacciones (
        socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insMov = db.prepare(`
      INSERT INTO movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const ids = [];
    // fila_origen negativo (Date.now() con offset por línea para que sean únicos)
    const baseFila = -Date.now();
    for (const [i, l] of preparadas.entries()) {
      const info = insTx.run(
        socio_id,
        periodo_id ?? null,
        l.concepto,
        l.tipo,
        l.valor,
        fecha_pago || null,
        l.notas || notas || null,
        baseFila - i,
      );
      const txId = Number(info.lastInsertRowid);
      ids.push(txId);
      insMov.run(
        socio_id,
        txId,
        l.tipo,
        l.concepto,
        l.valor,
        fecha_pago || null,
        JSON.stringify({
          origen: "manual",
          desglose: true,
          extracto_id: extracto_id ?? null,
        }),
      );
    }

    // Vincular el extracto a la primera transacción del desglose.
    if (extracto_id != null && ids.length > 0) {
      db.prepare(
        `UPDATE movimientos_banco SET transaccion_id = ? WHERE id = ?`,
      ).run(ids[0], extracto_id);
    }

    db.exec("COMMIT");
    res.json({
      ids,
      extracto_id: extracto_id ?? null,
      total: preparadas.reduce((a, l) => a + l.valor, 0),
    });
  } catch (err) {
    db.exec("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---------------- Eliminar transacción manual ----------------
// Solo permite eliminar transacciones creadas manualmente (fila_origen < 0).
// Las importadas del Excel quedan protegidas (idempotencia con el archivo).
app.delete("/api/transacciones/:id", (req, res) => {
  const id = Number(req.params.id);
  const tx = queryOne(
    `SELECT id, fila_origen FROM transacciones WHERE id = ?`,
    [id],
  );
  if (!tx) return res.status(404).json({ error: "No existe" });
  if (tx.fila_origen >= 0) {
    return res.status(400).json({
      error:
        "No se puede borrar una transacción importada del Excel. Re-migra el archivo si quieres cambiarla.",
    });
  }
  db.exec("BEGIN");
  try {
    db.prepare(`UPDATE movimientos_banco SET transaccion_id = NULL WHERE transaccion_id = ?`).run(id);
    // El trigger de inmutabilidad de `movimientos` bloquea el DELETE.
    // Como es un log de auditoría, dejamos la fila y solo borramos la
    // transacción — la fila del log queda como registro histórico de que
    // hubo ese movimiento (con FK ahora NULL por ON DELETE SET NULL).
    db.prepare(`DELETE FROM transacciones WHERE id = ?`).run(id);
    db.exec("COMMIT");
    res.json({ ok: true });
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---------------- Búsqueda de transacciones para vincular ----------------
app.get("/api/transacciones", (req, res) => {
  const where = [];
  const params = [];
  if (req.query.socio_id) {
    where.push("t.socio_id = ?");
    params.push(Number(req.query.socio_id));
  }
  if (req.query.concepto) {
    where.push("t.concepto = ?");
    params.push(String(req.query.concepto));
  }
  if (req.query.desde) {
    where.push("t.fecha_pago >= ?");
    params.push(String(req.query.desde));
  }
  if (req.query.hasta) {
    where.push("t.fecha_pago <= ?");
    params.push(String(req.query.hasta));
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  res.json(
    query(
      `SELECT t.id, t.socio_id, s.nombre AS socio, t.concepto, t.tipo, t.valor,
              t.fecha_pago, p.nombre AS periodo,
              CASE WHEN t.fila_origen < 0 THEN 'manual' ELSE 'excel' END AS origen
         FROM transacciones t
         JOIN socios s ON s.id = t.socio_id
         LEFT JOIN periodos p ON p.id = t.periodo_id
         ${whereSql}
         ORDER BY t.fecha_pago DESC, t.id DESC
         LIMIT ?`,
      [...params, limit],
    ),
  );
});

// ---------------- Crear movimiento bancario manual ----------------
// Sirve para agregar movimientos recientes sin re-migrar el Excel.
// Detecta duplicados por (banco, fecha, monto, descripcion) y devuelve
// { creado: true } o { creado: false, id_existente }.
const BANCOS_VALIDOS = new Set(["Bancolombia", "Nequi"]);
const ORIGEN_VALIDO = new Set(["NATILLERA", "PERSONAL", "N/A"]);

function crearMovimientoBanco(datos, opts = {}) {
  const banco = String(datos.banco || "").trim();
  if (!BANCOS_VALIDOS.has(banco))
    throw new Error(`banco inválido — usa: ${[...BANCOS_VALIDOS].join(", ")}`);
  if (!datos.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha))
    throw new Error("fecha debe ser YYYY-MM-DD");
  if (typeof datos.monto !== "number" && Number.isNaN(Number(datos.monto)))
    throw new Error("monto debe ser numérico (positivo o negativo)");
  const monto = Math.round(Number(datos.monto));
  const descripcion = String(datos.descripcion ?? "").trim() || null;
  const saldo = datos.saldo_cuenta != null ? Math.round(Number(datos.saldo_cuenta)) : null;
  const detalle = datos.detalle_origen ?? null;
  if (detalle != null && !ORIGEN_VALIDO.has(detalle))
    throw new Error(`detalle_origen inválido — usa: ${[...ORIGEN_VALIDO].join(", ")} o null`);
  const socioId = datos.socio_id != null ? Number(datos.socio_id) : null;
  const dependenciaRaw = datos.dependencia != null ? String(datos.dependencia).trim() : "";
  const dependencia = dependenciaRaw && dependenciaRaw.toLowerCase() !== "null"
    ? dependenciaRaw
    : null;

  if (!opts.omitirDedupe) {
    const dup = db
      .prepare(
        `SELECT id FROM movimientos_banco
          WHERE banco = ? AND fecha = ? AND monto = ?
            AND COALESCE(descripcion,'') = COALESCE(?, '')
          LIMIT 1`,
      )
      .get(banco, datos.fecha, monto, descripcion);
    if (dup) return { creado: false, id_existente: dup.id };
  }

  const info = db
    .prepare(
      `INSERT INTO movimientos_banco (
        banco, fecha, descripcion, monto, saldo_cuenta,
        detalle_origen, socio_id, dependencia, fila_origen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      banco,
      datos.fecha,
      descripcion,
      monto,
      saldo,
      detalle,
      socioId,
      dependencia,
      -Date.now() - Math.floor(Math.random() * 1000),
    );
  return { creado: true, id: Number(info.lastInsertRowid) };
}

app.post("/api/extractos", (req, res) => {
  try {
    const r = crearMovimientoBanco(req.body ?? {});
    res.json(r);
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

// Contar movimientos por rango de fecha (vista previa antes de borrar).
app.get("/api/extractos/contar", (req, res) => {
  const desde = String(req.query.desde || "").trim();
  const hasta = String(req.query.hasta || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return res.status(400).json({ error: "desde y hasta deben ser YYYY-MM-DD" });
  }
  const banco = req.query.banco ? String(req.query.banco) : null;
  const where = ["fecha BETWEEN ? AND ?"];
  const params = [desde, hasta];
  if (banco && BANCOS_VALIDOS.has(banco)) {
    where.push("banco = ?");
    params.push(banco);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const total = queryOne(`SELECT COUNT(*) AS n FROM movimientos_banco ${whereSql}`, params).n;
  const con_tx = queryOne(
    `SELECT COUNT(*) AS n FROM movimientos_banco ${whereSql} AND transaccion_id IS NOT NULL`,
    params,
  ).n;
  res.json({ total, con_transaccion: con_tx });
});

// Borrar movimientos por rango de fecha. Idempotente, retorna cuántos borró.
app.delete("/api/extractos", (req, res) => {
  const desde = String(req.query.desde || "").trim();
  const hasta = String(req.query.hasta || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return res.status(400).json({ error: "desde y hasta deben ser YYYY-MM-DD" });
  }
  const banco = req.query.banco ? String(req.query.banco) : null;
  const where = ["fecha BETWEEN ? AND ?"];
  const params = [desde, hasta];
  if (banco && BANCOS_VALIDOS.has(banco)) {
    where.push("banco = ?");
    params.push(banco);
  }
  const info = db
    .prepare(`DELETE FROM movimientos_banco WHERE ${where.join(" AND ")}`)
    .run(...params);
  res.json({ borrados: Number(info.changes) });
});

// ---------------- Importar movimientos bancarios en batch ----------------
// Body: { banco, movimientos: [{fecha, descripcion, monto, saldo?, detalle?}] }
// Reporta cuántos entraron nuevos y cuántos se omitieron por duplicado.
app.post("/api/extractos/importar", (req, res) => {
  const { banco, movimientos } = req.body ?? {};
  if (!BANCOS_VALIDOS.has(banco))
    return res.status(400).json({
      error: `banco inválido — usa: ${[...BANCOS_VALIDOS].join(", ")}`,
    });
  if (!Array.isArray(movimientos) || movimientos.length === 0)
    return res.status(400).json({ error: "movimientos debe ser un array no vacío" });

  const resultado = { insertados: 0, duplicados: 0, errores: [] };
  db.exec("BEGIN");
  try {
    for (const [i, m] of movimientos.entries()) {
      try {
        const r = crearMovimientoBanco({
          banco,
          fecha: m.fecha,
          descripcion: m.descripcion,
          monto: m.monto,
          saldo_cuenta: m.saldo_cuenta ?? m.saldo ?? null,
          detalle_origen: m.detalle_origen ?? m.detalle ?? null,
          socio_id: m.socio_id ?? null,
          dependencia: m.dependencia ?? m.cuenta ?? null,
        });
        if (r.creado) resultado.insertados++;
        else resultado.duplicados++;
      } catch (err) {
        resultado.errores.push({ fila: i + 1, motivo: err.message || String(err) });
      }
    }
    db.exec("COMMIT");
    res.json(resultado);
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ---------------- Actividades (rifas, bazares) ----------------

function parsePremios(raw) {
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

function mapActividadResumen(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    tipo: r.tipo,
    descripcion: r.descripcion ?? null,
    fecha_evento: r.fecha_evento ?? null,
    valor_boleta: r.valor_boleta ?? 0,
    total_boletas: r.total_boletas ?? null,
    premios: parsePremios(r.premios),
    estado: r.estado,
    notas: r.notas ?? null,
    boletas_asignadas: Number(r.boletas_asignadas ?? 0),
    boletas_pagadas: Number(r.boletas_pagadas ?? 0),
    boletas_pendientes: Number(r.boletas_pendientes ?? 0),
    participantes: Number(r.participantes ?? 0),
    recaudado: Number(r.recaudado ?? 0),
    por_cobrar: Number(r.por_cobrar ?? 0),
  };
}

app.get("/api/actividades", (_req, res) => {
  const filas = query(`
    SELECT * FROM vw_actividades_resumen
    ORDER BY fecha_evento DESC NULLS LAST, id DESC
  `);
  res.json(filas.map(mapActividadResumen));
});

app.get("/api/actividades/:id", (req, res) => {
  const id = Number(req.params.id);
  const act = queryOne(`SELECT * FROM vw_actividades_resumen WHERE id = ?`, [id]);
  if (!act) return res.status(404).json({ error: "actividad no encontrada" });
  const boletas = query(
    `SELECT b.*, s.nombre AS socio_nombre
       FROM actividad_boletas b
  LEFT JOIN socios s ON s.id = b.socio_id
      WHERE b.actividad_id = ?
   ORDER BY b.numero ASC`,
    [id],
  );
  res.json({
    actividad: mapActividadResumen(act),
    boletas: boletas.map((b) => ({
      id: b.id,
      actividad_id: b.actividad_id,
      numero: b.numero,
      socio_id: b.socio_id,
      socio_nombre: b.socio_nombre ?? null,
      nombre_externo: b.nombre_externo ?? null,
      pagada: !!b.pagada,
      fecha_pago: b.fecha_pago ?? null,
      transaccion_id: b.transaccion_id,
      es_ganadora: !!b.es_ganadora,
      premio_tipo: b.premio_tipo ?? null,
      notas: b.notas ?? null,
    })),
  });
});

app.post("/api/actividades/boletas/:id/pagada", (req, res) => {
  const id = Number(req.params.id);
  const pagada = !!req.body?.pagada;
  const fecha = pagada ? new Date().toISOString().slice(0, 10) : null;
  const r = db
    .prepare(`UPDATE actividad_boletas SET pagada = ?, fecha_pago = ? WHERE id = ?`)
    .run(pagada ? 1 : 0, fecha, id);
  if (r.changes === 0) return res.status(404).json({ error: "boleta no encontrada" });
  res.json({ ok: true });
});

app.post("/api/actividades/boletas/:id/ganadora", (req, res) => {
  const id = Number(req.params.id);
  const premio = req.body?.premio ?? null; // "mayor" | "segundo" | null
  if (premio !== null && premio !== "mayor" && premio !== "segundo") {
    return res.status(400).json({ error: "premio inválido" });
  }
  const r = db
    .prepare(
      `UPDATE actividad_boletas SET es_ganadora = ?, premio_tipo = ? WHERE id = ?`,
    )
    .run(premio ? 1 : 0, premio, id);
  if (r.changes === 0) return res.status(404).json({ error: "boleta no encontrada" });
  res.json({ ok: true });
});

// Editar los metadatos de una actividad (nombre, descripción, premios, etc.).
app.post("/api/actividades/:id", (req, res) => {
  const id = Number(req.params.id);
  const permitidos = ["nombre","tipo","descripcion","fecha_evento","valor_boleta","estado","notas","premios"];
  const sets = [];
  const vals = [];
  for (const k of permitidos) {
    if (req.body?.[k] === undefined) continue;
    let v = req.body[k];
    if (k === "tipo" && !["rifa","bazar","otra"].includes(v)) {
      return res.status(400).json({ error: "tipo inválido" });
    }
    if (k === "estado" && !["activa","cerrada","cancelada"].includes(v)) {
      return res.status(400).json({ error: "estado inválido" });
    }
    if (k === "valor_boleta") {
      v = Number(v);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ error: "valor_boleta inválido" });
    }
    if (k === "premios") v = JSON.stringify(v ?? {});
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  if (sets.length === 0) return res.json({ ok: true });
  const r = db.prepare(`UPDATE actividades SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
  if (r.changes === 0) return res.status(404).json({ error: "actividad no encontrada" });
  res.json({ ok: true });
});

app.get("/", (_req, res) => {
  res.type("text/plain").send(
    "Natillera API\n\n" +
      "GET:\n" +
      "  /api/health\n" +
      "  /api/resumen\n" +
      "  /api/socios[?tipo=todos]\n" +
      "  /api/socios/:id\n" +
      "  /api/matriz-ahorro\n" +
      "  /api/matriz-actividades\n" +
      "  /api/matriz-prestamos\n" +
      "  /api/liquidacion\n" +
      "  /api/bancos\n" +
      "  /api/ahorros-por-periodo\n" +
      "  /api/deudores\n" +
      "  /api/mora-intereses[?detalle=true&hoy=YYYY-MM-DD]\n" +
      "  /api/mora-ahorros[?detalle=true&hoy=YYYY-MM-DD]\n" +
      "  /api/morosos[?dias=60]\n" +
      "  /api/periodos\n" +
      "  /api/extractos[?banco&origen&conciliado&desde&hasta&q&socio_id&limit&offset]\n" +
      "  /api/transacciones[?socio_id&concepto&desde&hasta&limit]\n\n" +
      "POST:\n" +
      "  /api/transacciones            {socio_id,concepto,valor,fecha_pago,periodo_id,notas,extracto_id?}\n" +
      "  /api/transacciones/desglose   {socio_id,fecha_pago,periodo_id,extracto_id?,lineas:[{concepto,valor,notas?}]}\n" +
      "  /api/extractos                {banco,fecha,descripcion,monto,saldo_cuenta?,detalle_origen?}\n" +
      "  /api/extractos/importar       {banco,movimientos:[{fecha,descripcion,monto,saldo?,detalle?}]}\n" +
      "  /api/extractos/:id/vincular   {transaccion_id}\n" +
      "  /api/extractos/:id/origen     {detalle_origen:'NATILLERA'|'PERSONAL'|'N/A'|null}\n\n" +
      "DELETE:\n" +
      "  /api/transacciones/:id  (solo manuales)\n",
  );
});

// Manejo de errores general
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || String(err) });
});

const server = app.listen(PORT, "127.0.0.1", () => {
  console.log(`🚀 Natillera API en http://localhost:${PORT}`);
  console.log(`💾 BD: ${DB_PATH}`);
});

process.on("SIGINT", () => {
  console.log("\n👋 Cerrando…");
  server.close(() => {
    try {
      db.close();
    } catch {}
    process.exit(0);
  });
});
