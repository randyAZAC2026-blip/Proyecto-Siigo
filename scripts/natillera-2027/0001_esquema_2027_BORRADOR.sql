-- ============================================================
-- Natillera 2027 — ESQUEMA BORRADOR
--
-- ⚠️  NO CORRER. Está en construcción: es la estructura propuesta para el
--     ciclo 2027 (ver natillera-app/docs/ESTRUCTURA-2027.md). Vive en su propio
--     esquema (natillera2027) para no tocar nada de lo que funciona en 2026.
--     Faltan RLS, funciones, vistas y la migración de saldos de 2026.
-- ============================================================

CREATE SCHEMA IF NOT EXISTS natillera2027;

-- Ciclo (un año) y sus reglas, fijadas al abrirlo.
CREATE TABLE natillera2027.ciclos (
  id            serial PRIMARY KEY,
  anio          int  NOT NULL UNIQUE,
  estado        text NOT NULL DEFAULT 'preparacion' CHECK (estado IN ('preparacion', 'abierto', 'cerrado')),
  fecha_inicio  date NOT NULL,
  fecha_cierre  date
);

CREATE TABLE natillera2027.reglas_ciclo (
  ciclo_id                  int PRIMARY KEY REFERENCES natillera2027.ciclos(id),
  ahorro_fijo               boolean NOT NULL DEFAULT true,   -- cada socio paga cada mes la cuota fija que eligió al entrar
  cuota_ahorro_minima       bigint  NOT NULL DEFAULT 50000,      -- 2027: mínimo $50.000 al mes, en múltiplos de $50.000
  rifa_chance_mensual       bigint  NOT NULL DEFAULT 10000,  -- 2027: sube de $5.000 a $10.000
  dia_corte                 int     NOT NULL DEFAULT 5,
  tasa_prestamo_socios      numeric NOT NULL DEFAULT 0.05,
  tasa_prestamo_referidos   numeric NOT NULL DEFAULT 0.10,
  tope_prestamo_veces_ahorro numeric NOT NULL DEFAULT 4,       -- 2027: lo que debe en préstamos ≤ 4 × su ahorro pagado a la fecha
  cuota_administracion      bigint  NOT NULL DEFAULT 100000,   -- 2027: $100.000 por socio en el año
  multa_mora_dia            bigint  NOT NULL DEFAULT 1000,   -- 2027: $1.000 por día de atraso
  cuotas_vencidas_retiro    int     NOT NULL DEFAULT 3,      -- con 3 cuotas de ahorro vencidas seguidas, el socio queda retirado
  destino_multas            text    NOT NULL DEFAULT 'socios' CHECK (destino_multas IN ('socios')),  -- 2027: utilidad de los socios, según el ahorro
  -- 2027: no hay contador ni digitador; la administración va al fondo de fin de año.
  destino_administracion    text    NOT NULL DEFAULT 'fondo_fin_de_ano' CHECK (destino_administracion IN ('fondo_fin_de_ano')),
  reparto_utilidades        text    NOT NULL DEFAULT 'ahorro_mensual',  -- rifa polla y multas
  -- 2027: los intereses son de los socios que prestaron la plata, en proporción a lo que puso cada uno.
  destino_intereses         text    NOT NULL DEFAULT 'prestamistas' CHECK (destino_intereses IN ('prestamistas')),
  gastos_banco              text    NOT NULL DEFAULT 'iguales_entre_activos',
  solo_banco                boolean NOT NULL DEFAULT true  -- nada en efectivo: todo por la cuenta bancaria
);

-- Personas y cuentas internas.
CREATE TABLE natillera2027.socios (
  id             bigserial PRIMARY KEY,
  socio_2026_id  bigint,                      -- enlace al socio de 2026
  nombre         text NOT NULL,
  identificacion text,
  tipo           text NOT NULL CHECK (tipo IN ('socio', 'referido', 'cuenta_interna')),
  responsable_id bigint REFERENCES natillera2027.socios(id),  -- referidos
  estado         text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'retirado')),
  fecha_ingreso  date NOT NULL,               -- utilidades desde aquí
  derechos       text[] NOT NULL DEFAULT ARRAY['rifa', 'actividades', 'intereses']
);

-- Compromiso de ahorro: el socio entra "debiendo" su ahorro del año.
-- Al ingresar se generan sus cuotas fijas (una por mes, desde su mes de
-- ingreso hasta el cierre). Cada pago de ahorro abona a la cuota más antigua;
-- la cuota vencida sin pagar es deuda del socio y causa mora.
CREATE TABLE natillera2027.compromisos_ahorro (
  id          bigserial PRIMARY KEY,
  ciclo_id    int    NOT NULL REFERENCES natillera2027.ciclos(id),
  socio_id    bigint NOT NULL REFERENCES natillera2027.socios(id),
  cuota_fija  bigint NOT NULL CHECK (cuota_fija > 0),
  meses       int    NOT NULL,
  total       bigint GENERATED ALWAYS AS (cuota_fija * meses) STORED,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ciclo_id, socio_id)
);

CREATE TABLE natillera2027.cuotas_ahorro (
  id             bigserial PRIMARY KEY,
  compromiso_id  bigint NOT NULL REFERENCES natillera2027.compromisos_ahorro(id),
  mes            date   NOT NULL,          -- primer día del mes
  vence          date   NOT NULL,          -- día 5 del mes
  valor          bigint NOT NULL,
  pagado         bigint NOT NULL DEFAULT 0,
  estado         text   NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'parcial', 'pagada', 'vencida')),
  UNIQUE (compromiso_id, mes)
);

-- Cuentas del libro: dónde está cada peso.
CREATE TABLE natillera2027.cuentas (
  id        serial PRIMARY KEY,
  ciclo_id  int  NOT NULL REFERENCES natillera2027.ciclos(id),
  -- Sin efectivo: el único lugar donde está la plata es la cuenta bancaria.
  tipo      text NOT NULL CHECK (tipo IN ('banco', 'por_cobrar_prestamos', 'ahorro_socios',
                                          'utilidades', 'fondo_fin_de_ano', 'premios', 'gastos')),
  nombre    text NOT NULL,                    -- p. ej. "Bancolombia", "Fondo de fin de año"
  numero_cuenta text
);

-- Libro único: cada asiento cuadra (débitos = créditos).
CREATE TABLE natillera2027.asientos (
  id          bigserial PRIMARY KEY,
  ciclo_id    int  NOT NULL REFERENCES natillera2027.ciclos(id),
  fecha       date NOT NULL,
  tipo        text NOT NULL,                  -- aporte, desembolso, abono, interes, premio, pago_liquidacion, ...
  socio_id    bigint REFERENCES natillera2027.socios(id),
  descripcion text,
  soporte     text,                           -- comprobante
  -- Nada en efectivo: todo asiento que mueve la cuenta banco lleva su
  -- movimiento del extracto (regla por trigger, con solo_banco del ciclo).
  movimiento_banco_id bigint,
  anulado     boolean NOT NULL DEFAULT false,
  creado_por  uuid,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE natillera2027.asiento_lineas (
  id         bigserial PRIMARY KEY,
  asiento_id bigint NOT NULL REFERENCES natillera2027.asientos(id),
  cuenta_id  int    NOT NULL REFERENCES natillera2027.cuentas(id),
  debito     bigint NOT NULL DEFAULT 0 CHECK (debito >= 0),
  credito    bigint NOT NULL DEFAULT 0 CHECK (credito >= 0)
);

-- Préstamos: nacen de un desembolso real; abonos siempre a un préstamo.
CREATE TABLE natillera2027.prestamos (
  id                 bigserial PRIMARY KEY,
  ciclo_id           int    NOT NULL REFERENCES natillera2027.ciclos(id),
  socio_id           bigint NOT NULL REFERENCES natillera2027.socios(id),
  estado             text   NOT NULL DEFAULT 'solicitado'
                     CHECK (estado IN ('solicitado', 'aprobado', 'desembolsado', 'pagado', 'anulado')),
  monto              bigint NOT NULL CHECK (monto > 0),
  tasa_mensual       numeric NOT NULL,
  fecha_desembolso   date,
  asiento_desembolso bigint REFERENCES natillera2027.asientos(id),
  aprobado_por       uuid[]
);

-- Quién financia cada préstamo: uno o varios socios ponen parte de su ahorro.
-- Intereses y abonos a capital se reparten entre ellos según su porcentaje.
CREATE TABLE natillera2027.prestamo_prestamistas (
  prestamo_id  bigint NOT NULL REFERENCES natillera2027.prestamos(id),
  socio_id     bigint NOT NULL REFERENCES natillera2027.socios(id),
  aporte       bigint NOT NULL CHECK (aporte > 0),   -- lo que pone este socio
  -- porcentaje = aporte / monto del préstamo (la suma de aportes = monto)
  PRIMARY KEY (prestamo_id, socio_id)
);

CREATE TABLE natillera2027.causaciones_interes (
  id          bigserial PRIMARY KEY,
  prestamo_id bigint NOT NULL REFERENCES natillera2027.prestamos(id),
  mes         date   NOT NULL,                -- primer día del mes
  saldo_base  bigint NOT NULL,
  valor       bigint NOT NULL,
  UNIQUE (prestamo_id, mes)
);

CREATE TABLE natillera2027.abonos (
  id          bigserial PRIMARY KEY,
  prestamo_id bigint NOT NULL REFERENCES natillera2027.prestamos(id),
  asiento_id  bigint NOT NULL REFERENCES natillera2027.asientos(id),
  fecha       date   NOT NULL,
  capital     bigint NOT NULL DEFAULT 0,
  intereses   bigint NOT NULL DEFAULT 0
  -- regla (trigger): fecha >= fecha_desembolso del préstamo
);

-- Actividades y rifa polla.
CREATE TABLE natillera2027.eventos (
  id         serial PRIMARY KEY,
  ciclo_id   int  NOT NULL REFERENCES natillera2027.ciclos(id),
  tipo       text NOT NULL CHECK (tipo IN ('actividad', 'rifa_polla')),
  nombre     text NOT NULL,
  fecha      date NOT NULL,
  valor_boleta bigint NOT NULL
);

CREATE TABLE natillera2027.boletas (
  id         bigserial PRIMARY KEY,
  evento_id  int    NOT NULL REFERENCES natillera2027.eventos(id),
  socio_id   bigint NOT NULL REFERENCES natillera2027.socios(id),
  numero     text,
  pagada     boolean NOT NULL DEFAULT false,
  asiento_id bigint REFERENCES natillera2027.asientos(id),
  ganadora   boolean NOT NULL DEFAULT false
);

-- Multas automáticas (mora) con exoneración justificada.
CREATE TABLE natillera2027.multas (
  id          bigserial PRIMARY KEY,
  ciclo_id    int    NOT NULL REFERENCES natillera2027.ciclos(id),
  socio_id    bigint NOT NULL REFERENCES natillera2027.socios(id),
  mes         date   NOT NULL,
  valor       bigint NOT NULL,
  estado      text   NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagada', 'exonerada')),
  motivo_exoneracion text
);

-- Banco: huella única para no cargar dos veces.
CREATE TABLE natillera2027.movimientos_banco (
  id          bigserial PRIMARY KEY,
  ciclo_id    int    NOT NULL REFERENCES natillera2027.ciclos(id),
  fecha       date   NOT NULL,
  monto       bigint NOT NULL,
  descripcion text,
  saldo       bigint,
  huella      text   NOT NULL UNIQUE,
  asiento_id  bigint REFERENCES natillera2027.asientos(id)
);

-- Aprendizaje de cuentas de origen: qué socio consigna desde cada cuenta y qué
-- suele pagar. Arranca con lo aprendido en 2026 (public.aprendizaje_cuentas_origen,
-- supabase-aprendizaje-cuentas.sql) y se sigue alimentando con cada conciliación,
-- para sugerir socio y concepto cuando lleguen movimientos de cuentas conocidas.
CREATE TABLE natillera2027.cuentas_origen (
  dependencia    text   NOT NULL,
  socio_id       bigint NOT NULL REFERENCES natillera2027.socios(id),
  veces          int    NOT NULL DEFAULT 0,
  principal      boolean NOT NULL DEFAULT false,
  monto_tipico   bigint,
  conceptos      jsonb  NOT NULL DEFAULT '{}'::jsonb,
  desde_2026     boolean NOT NULL DEFAULT false,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dependencia, socio_id)
);

-- Cierre mensual.
CREATE TABLE natillera2027.cierres_mes (
  ciclo_id          int  NOT NULL REFERENCES natillera2027.ciclos(id),
  mes               date NOT NULL,
  extracto_cargado  boolean NOT NULL DEFAULT false,
  sin_pendientes    boolean NOT NULL DEFAULT false,
  banco_sin_asignar boolean NOT NULL DEFAULT false,  -- ningún movimiento del extracto sin unir
  intereses_causados boolean NOT NULL DEFAULT false,
  cerrado_por       uuid,
  cerrado_en        timestamptz,
  PRIMARY KEY (ciclo_id, mes)
);

-- Liquidación: foto inmutable al cerrar el ciclo, aceptación y pago real.
CREATE TABLE natillera2027.liquidaciones (
  id         serial PRIMARY KEY,
  ciclo_id   int  NOT NULL REFERENCES natillera2027.ciclos(id),
  tipo       text NOT NULL CHECK (tipo IN ('simulacion', 'definitiva')),
  creada_en  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE natillera2027.liquidacion_detalle (
  liquidacion_id int    NOT NULL REFERENCES natillera2027.liquidaciones(id),
  socio_id       bigint NOT NULL REFERENCES natillera2027.socios(id),
  ahorro         bigint NOT NULL,
  utilidad_rifa  bigint NOT NULL,
  utilidad_actividades bigint NOT NULL,
  utilidad_intereses   bigint NOT NULL,
  deducciones    bigint NOT NULL,
  administracion bigint NOT NULL,
  gastos_banco   bigint NOT NULL,
  neto           bigint NOT NULL,
  aceptada_en    timestamptz,
  pagada_asiento bigint REFERENCES natillera2027.asientos(id),
  PRIMARY KEY (liquidacion_id, socio_id)
);

-- Soportes que sube el socio (pendientes de validar por tesorería).
CREATE TABLE natillera2027.comprobantes_socio (
  id         bigserial PRIMARY KEY,
  socio_id   bigint NOT NULL REFERENCES natillera2027.socios(id),
  fecha      date   NOT NULL,
  valor      bigint NOT NULL,
  archivo    text,
  estado     text   NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'validado', 'rechazado')),
  asiento_id bigint REFERENCES natillera2027.asientos(id)
);

-- Auditoría de cambios.
CREATE TABLE natillera2027.auditoria (
  id        bigserial PRIMARY KEY,
  tabla     text NOT NULL,
  fila_id   text NOT NULL,
  accion    text NOT NULL,
  antes     jsonb,
  despues   jsonb,
  motivo    text,
  usuario   uuid,
  fecha     timestamptz NOT NULL DEFAULT now()
);
