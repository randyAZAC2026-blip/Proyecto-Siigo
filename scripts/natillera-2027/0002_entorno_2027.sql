-- ============================================================
-- Natillera 2027 — ENTORNO (fase 1)
--
-- Crea el esquema natillera2027, aparte de todo lo de 2026 (public queda
-- igual y la app de hoy sigue funcionando). Fase 1:
--   · ciclos y reglas del ciclo 2027 (lo aprobado en el reglamento)
--   · meses del ciclo (enero a noviembre, vencen el día 5)
--   · inscripciones: el socio entra con su cuota fija y queda debiendo su
--     ahorro del año (compromiso); se generan sus cuotas de ahorro y rifa
--   · pagos (por transferencia) que se aplican a la cuota más antigua
--   · movimientos del banco con huella única y cuentas de origen
--     (arrancan con el aprendizaje de 2026 si ya se corrió
--     supabase-aprendizaje-cuentas.sql)
--   · vista del estado de cada socio: comprometido, pagado, vencido, mora y
--     alerta de retiro (3 cuotas de ahorro vencidas seguidas)
--
-- Los socios (personas, cédula y PIN) siguen siendo los de public.socios:
-- no se duplican. Seguridad (RLS): la administración ve y escribe todo; cada
-- socio solo ve lo suyo (por perfiles_natillera.socio_id).
--
-- DESPUÉS DE CORRERLO: en Supabase → Project Settings → Data API →
-- "Exposed schemas", agregar natillera2027 (si no, la app no lo ve).
-- Se puede correr más de una vez (no borra datos).
-- ============================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS natillera2027;
GRANT USAGE ON SCHEMA natillera2027 TO authenticated;

-- ---------- Quién es quién ----------
CREATE OR REPLACE FUNCTION natillera2027.es_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.natillera_puede_escribir() $$;

CREATE OR REPLACE FUNCTION natillera2027.mi_socio_id()
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT socio_id FROM public.perfiles_natillera WHERE user_id = auth.uid() LIMIT 1 $$;

-- ---------- Ciclo y reglas ----------
CREATE TABLE IF NOT EXISTS natillera2027.ciclos (
  id            serial PRIMARY KEY,
  anio          int  NOT NULL UNIQUE,
  estado        text NOT NULL DEFAULT 'preparacion' CHECK (estado IN ('preparacion', 'abierto', 'cerrado')),
  fecha_inicio  date NOT NULL,
  fecha_cierre  date NOT NULL
);

CREATE TABLE IF NOT EXISTS natillera2027.reglas_ciclo (
  ciclo_id                   int PRIMARY KEY REFERENCES natillera2027.ciclos(id),
  cuota_ahorro_minima        bigint  NOT NULL,
  cuota_ahorro_multiplo      bigint  NOT NULL,
  rifa_mensual               bigint  NOT NULL,
  dia_vencimiento            int     NOT NULL CHECK (dia_vencimiento BETWEEN 1 AND 28),
  multa_por_dia              bigint  NOT NULL,
  cuotas_vencidas_retiro     int     NOT NULL,
  tasa_prestamo_socios       numeric NOT NULL,
  tasa_prestamo_referidos    numeric NOT NULL,
  tope_prestamo_veces_ahorro numeric NOT NULL,
  cuota_administracion       bigint  NOT NULL,
  intereses_para             text    NOT NULL CHECK (intereses_para IN ('prestamistas')),
  multas_para                text    NOT NULL CHECK (multas_para IN ('socios')),
  solo_banco                 boolean NOT NULL DEFAULT true,
  actualizado_en             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS natillera2027.meses (
  id        serial PRIMARY KEY,
  ciclo_id  int  NOT NULL REFERENCES natillera2027.ciclos(id),
  mes       date NOT NULL,                 -- primer día del mes
  nombre    text NOT NULL,
  vence     date NOT NULL,                 -- fecha límite de pago
  cerrado   boolean NOT NULL DEFAULT false,
  UNIQUE (ciclo_id, mes)
);

-- ---------- Inscripciones (compromiso de ahorro) ----------
CREATE TABLE IF NOT EXISTS natillera2027.inscripciones (
  id            bigserial PRIMARY KEY,
  ciclo_id      int    NOT NULL REFERENCES natillera2027.ciclos(id),
  socio_id      bigint NOT NULL REFERENCES public.socios(id),
  cuota_fija    bigint NOT NULL CHECK (cuota_fija > 0),
  mes_ingreso   date   NOT NULL,           -- desde aquí le cuentan cuotas y utilidades
  estado        text   NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'retirada')),
  retirada_en   date,
  motivo_retiro text,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ciclo_id, socio_id)
);

CREATE TABLE IF NOT EXISTS natillera2027.cuotas (
  id              bigserial PRIMARY KEY,
  inscripcion_id  bigint NOT NULL REFERENCES natillera2027.inscripciones(id) ON DELETE CASCADE,
  mes_id          int    NOT NULL REFERENCES natillera2027.meses(id),
  tipo            text   NOT NULL CHECK (tipo IN ('ahorro', 'rifa')),
  valor           bigint NOT NULL,
  pagado          bigint NOT NULL DEFAULT 0,
  completada_en   date,                    -- día en que quedó pagada completa
  UNIQUE (inscripcion_id, mes_id, tipo)
);

-- ---------- Banco ----------
CREATE TABLE IF NOT EXISTS natillera2027.movimientos_banco (
  id           bigserial PRIMARY KEY,
  ciclo_id     int    NOT NULL REFERENCES natillera2027.ciclos(id),
  fecha        date   NOT NULL,
  monto        bigint NOT NULL,
  descripcion  text,
  dependencia  text,                       -- cuenta de origen
  saldo        bigint,
  huella       text   NOT NULL UNIQUE,     -- evita cargar el mismo movimiento dos veces
  socio_id     bigint REFERENCES public.socios(id),
  creado_en    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS natillera2027.cuentas_origen (
  dependencia    text   NOT NULL,
  socio_id       bigint NOT NULL REFERENCES public.socios(id),
  veces          int    NOT NULL DEFAULT 0,
  principal      boolean NOT NULL DEFAULT false,
  monto_tipico   bigint,
  conceptos      jsonb  NOT NULL DEFAULT '{}'::jsonb,
  desde_2026     boolean NOT NULL DEFAULT false,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dependencia, socio_id)
);

-- ---------- Pagos ----------
CREATE TABLE IF NOT EXISTS natillera2027.pagos (
  id                   bigserial PRIMARY KEY,
  ciclo_id             int    NOT NULL REFERENCES natillera2027.ciclos(id),
  socio_id             bigint NOT NULL REFERENCES public.socios(id),
  fecha                date   NOT NULL,
  valor                bigint NOT NULL CHECK (valor > 0),
  concepto             text   NOT NULL CHECK (concepto IN ('ahorro', 'rifa')),
  movimiento_banco_id  bigint REFERENCES natillera2027.movimientos_banco(id),
  notas                text,
  anulado              boolean NOT NULL DEFAULT false,
  registrado_por       uuid DEFAULT auth.uid(),
  creado_en            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS natillera2027.pago_cuotas (
  pago_id   bigint NOT NULL REFERENCES natillera2027.pagos(id) ON DELETE CASCADE,
  cuota_id  bigint NOT NULL REFERENCES natillera2027.cuotas(id) ON DELETE CASCADE,
  valor     bigint NOT NULL CHECK (valor > 0),
  PRIMARY KEY (pago_id, cuota_id)
);

-- ---------- Funciones ----------

-- Inscribe al socio: valida la cuota (mínimo y múltiplo) y genera sus cuotas
-- de ahorro y rifa desde su mes de ingreso hasta el cierre.
CREATE OR REPLACE FUNCTION natillera2027.inscribir(p_socio_id bigint, p_cuota_fija bigint, p_mes_ingreso date DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SET search_path TO 'natillera2027', 'public'
AS $f$
DECLARE
  v_ciclo ciclos%ROWTYPE;
  v_r     reglas_ciclo%ROWTYPE;
  v_mes   date;
  v_id    bigint;
BEGIN
  IF NOT es_admin() THEN RAISE EXCEPTION 'Solo la administración inscribe socios' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_ciclo FROM ciclos WHERE anio = 2027;
  SELECT * INTO v_r FROM reglas_ciclo WHERE ciclo_id = v_ciclo.id;
  IF p_cuota_fija < v_r.cuota_ahorro_minima OR p_cuota_fija % v_r.cuota_ahorro_multiplo <> 0 THEN
    RAISE EXCEPTION 'La cuota debe ser mínimo $% y en múltiplos de $%',
      replace(to_char(v_r.cuota_ahorro_minima, 'FM999G999G999'), ',', '.'),
      replace(to_char(v_r.cuota_ahorro_multiplo, 'FM999G999G999'), ',', '.');
  END IF;
  v_mes := date_trunc('month', COALESCE(p_mes_ingreso, greatest(current_date, v_ciclo.fecha_inicio)))::date;

  INSERT INTO inscripciones (ciclo_id, socio_id, cuota_fija, mes_ingreso)
  VALUES (v_ciclo.id, p_socio_id, p_cuota_fija, v_mes)
  ON CONFLICT (ciclo_id, socio_id) DO UPDATE SET cuota_fija = EXCLUDED.cuota_fija, mes_ingreso = EXCLUDED.mes_ingreso
  RETURNING id INTO v_id;

  -- Cuotas de ahorro y rifa (solo agrega las que falten; no toca las pagadas).
  INSERT INTO cuotas (inscripcion_id, mes_id, tipo, valor)
  SELECT v_id, m.id, t.tipo, CASE t.tipo WHEN 'ahorro' THEN p_cuota_fija ELSE v_r.rifa_mensual END
    FROM meses m CROSS JOIN (VALUES ('ahorro'), ('rifa')) AS t(tipo)
   WHERE m.ciclo_id = v_ciclo.id AND m.mes >= v_mes
  ON CONFLICT (inscripcion_id, mes_id, tipo) DO UPDATE SET valor = EXCLUDED.valor
    WHERE cuotas.pagado = 0;
  -- Si cambió el mes de ingreso, quita las cuotas sin pagar de antes.
  DELETE FROM cuotas c USING meses m
   WHERE c.mes_id = m.id AND c.inscripcion_id = v_id AND m.mes < v_mes AND c.pagado = 0;
  RETURN v_id;
END
$f$;

-- Registra un pago y lo aplica a las cuotas más antiguas de ese tipo.
CREATE OR REPLACE FUNCTION natillera2027.registrar_pago(
  p_socio_id bigint, p_fecha date, p_valor bigint, p_concepto text,
  p_movimiento_banco_id bigint DEFAULT NULL, p_notas text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SET search_path TO 'natillera2027', 'public'
AS $f$
DECLARE
  v_ciclo int;
  v_pago  bigint;
  v_resto bigint := p_valor;
  v_c     record;
  v_parte bigint;
BEGIN
  IF NOT es_admin() THEN RAISE EXCEPTION 'Solo la administración registra pagos' USING ERRCODE = '42501'; END IF;
  SELECT id INTO v_ciclo FROM ciclos WHERE anio = 2027;
  INSERT INTO pagos (ciclo_id, socio_id, fecha, valor, concepto, movimiento_banco_id, notas)
  VALUES (v_ciclo, p_socio_id, p_fecha, p_valor, p_concepto, p_movimiento_banco_id, p_notas)
  RETURNING id INTO v_pago;

  FOR v_c IN
    SELECT c.* FROM cuotas c
      JOIN inscripciones i ON i.id = c.inscripcion_id
      JOIN meses m ON m.id = c.mes_id
     WHERE i.socio_id = p_socio_id AND i.ciclo_id = v_ciclo AND c.tipo = p_concepto AND c.pagado < c.valor
     ORDER BY m.mes
     FOR UPDATE OF c
  LOOP
    EXIT WHEN v_resto <= 0;
    v_parte := least(v_resto, v_c.valor - v_c.pagado);
    INSERT INTO pago_cuotas (pago_id, cuota_id, valor) VALUES (v_pago, v_c.id, v_parte);
    UPDATE cuotas SET pagado = pagado + v_parte,
                      completada_en = CASE WHEN pagado + v_parte >= valor THEN p_fecha ELSE completada_en END
     WHERE id = v_c.id;
    v_resto := v_resto - v_parte;
  END LOOP;
  -- Lo que sobre queda como pago a favor (adelantado), sin cuota.
  RETURN v_pago;
END
$f$;

-- ---------- Estado de cada socio ----------
CREATE OR REPLACE VIEW natillera2027.vw_estado_socio WITH (security_invoker = true) AS
WITH r AS (
  SELECT c.id AS ciclo_id, rc.multa_por_dia, rc.cuotas_vencidas_retiro FROM natillera2027.ciclos c JOIN natillera2027.reglas_ciclo rc ON rc.ciclo_id = c.id WHERE c.anio = 2027
), cu AS (
  SELECT i.id AS inscripcion_id, i.socio_id, c.tipo, c.valor, c.pagado, m.mes, m.vence, c.completada_en,
         (m.vence < current_date AND c.pagado < c.valor) AS vencida,
         -- Días de mora: desde el vencimiento hasta que se completó (o hasta hoy).
         greatest(0, COALESCE(c.completada_en, current_date) - m.vence) AS dias_mora
    FROM natillera2027.inscripciones i JOIN natillera2027.cuotas c ON c.inscripcion_id = i.id JOIN natillera2027.meses m ON m.id = c.mes_id
), racha AS (
  -- Cuotas de ahorro vencidas seguidas al final (las más recientes).
  SELECT inscripcion_id, count(*) AS seguidas
    FROM (SELECT inscripcion_id, vencida,
                 row_number() OVER (PARTITION BY inscripcion_id ORDER BY mes DESC) -
                 row_number() OVER (PARTITION BY inscripcion_id, vencida ORDER BY mes DESC) AS grp
            FROM cu WHERE tipo = 'ahorro' AND vence < current_date) x
   WHERE vencida AND grp = 0
   GROUP BY inscripcion_id
)
SELECT i.id AS inscripcion_id, i.socio_id, s.nombre, i.cuota_fija, i.mes_ingreso, i.estado,
       COALESCE(sum(cu.valor) FILTER (WHERE cu.tipo = 'ahorro'), 0)  AS ahorro_comprometido,
       COALESCE(sum(cu.pagado) FILTER (WHERE cu.tipo = 'ahorro'), 0) AS ahorro_pagado,
       COALESCE(sum(cu.valor - cu.pagado) FILTER (WHERE cu.tipo = 'ahorro' AND cu.vencida), 0) AS ahorro_vencido,
       COALESCE(sum(cu.valor - cu.pagado) FILTER (WHERE cu.tipo = 'rifa' AND cu.vencida), 0)   AS rifa_vencida,
       COALESCE(sum(cu.pagado) FILTER (WHERE cu.tipo = 'rifa'), 0) AS rifa_pagada,
       -- Mora solo sobre el ahorro (la rifa no causa mora). La de intereses de préstamo llega con préstamos.
       COALESCE(sum(cu.dias_mora) FILTER (WHERE cu.tipo = 'ahorro' AND cu.vence < current_date), 0) * (SELECT multa_por_dia FROM r) AS mora_causada,
       COALESCE((SELECT seguidas FROM racha WHERE racha.inscripcion_id = i.id), 0) AS cuotas_vencidas_seguidas,
       COALESCE((SELECT seguidas FROM racha WHERE racha.inscripcion_id = i.id), 0) >= (SELECT cuotas_vencidas_retiro FROM r) AS alerta_retiro
  FROM natillera2027.inscripciones i
  JOIN public.socios s ON s.id = i.socio_id
  LEFT JOIN cu ON cu.inscripcion_id = i.id
 WHERE i.ciclo_id = (SELECT ciclo_id FROM r)
 GROUP BY i.id, s.nombre;

-- ---------- Seguridad ----------
ALTER TABLE natillera2027.ciclos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.reglas_ciclo      ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.meses             ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.inscripciones     ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.cuotas            ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.movimientos_banco ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.cuentas_origen    ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.pagos             ENABLE ROW LEVEL SECURITY;
ALTER TABLE natillera2027.pago_cuotas       ENABLE ROW LEVEL SECURITY;

DO $p$
DECLARE t text;
BEGIN
  -- Lectura general (ciclo, reglas, meses): todo usuario de la natillera.
  FOREACH t IN ARRAY ARRAY['ciclos', 'reglas_ciclo', 'meses'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS leer ON natillera2027.%I', t);
    EXECUTE format('CREATE POLICY leer ON natillera2027.%I FOR SELECT TO authenticated USING (public.natillera_es_usuario() OR natillera2027.mi_socio_id() IS NOT NULL)', t);
  END LOOP;
  -- Escritura: solo la administración, en todas.
  FOREACH t IN ARRAY ARRAY['ciclos', 'reglas_ciclo', 'meses', 'inscripciones', 'cuotas', 'movimientos_banco', 'cuentas_origen', 'pagos', 'pago_cuotas'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS admin_todo ON natillera2027.%I', t);
    EXECUTE format('CREATE POLICY admin_todo ON natillera2027.%I FOR ALL TO authenticated USING (natillera2027.es_admin()) WITH CHECK (natillera2027.es_admin())', t);
  END LOOP;
  -- Banco y cuentas de origen: solo la administración (ya cubierto arriba).
END
$p$;

-- Cada socio solo ve lo suyo.
DROP POLICY IF EXISTS socio_lee ON natillera2027.inscripciones;
CREATE POLICY socio_lee ON natillera2027.inscripciones FOR SELECT TO authenticated
  USING (socio_id = natillera2027.mi_socio_id());
DROP POLICY IF EXISTS socio_lee ON natillera2027.cuotas;
CREATE POLICY socio_lee ON natillera2027.cuotas FOR SELECT TO authenticated
  USING (inscripcion_id IN (SELECT id FROM natillera2027.inscripciones WHERE socio_id = natillera2027.mi_socio_id()));
DROP POLICY IF EXISTS socio_lee ON natillera2027.pagos;
CREATE POLICY socio_lee ON natillera2027.pagos FOR SELECT TO authenticated
  USING (socio_id = natillera2027.mi_socio_id());
DROP POLICY IF EXISTS socio_lee ON natillera2027.pago_cuotas;
CREATE POLICY socio_lee ON natillera2027.pago_cuotas FOR SELECT TO authenticated
  USING (pago_id IN (SELECT id FROM natillera2027.pagos WHERE socio_id = natillera2027.mi_socio_id()));

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA natillera2027 TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA natillera2027 TO authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA natillera2027 FROM PUBLIC, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA natillera2027 TO authenticated;

-- ---------- Datos del ciclo 2027 ----------
INSERT INTO natillera2027.ciclos (anio, estado, fecha_inicio, fecha_cierre)
VALUES (2027, 'preparacion', DATE '2027-01-01', DATE '2027-11-30')
ON CONFLICT (anio) DO NOTHING;

INSERT INTO natillera2027.reglas_ciclo
  (ciclo_id, cuota_ahorro_minima, cuota_ahorro_multiplo, rifa_mensual, dia_vencimiento, multa_por_dia,
   cuotas_vencidas_retiro, tasa_prestamo_socios, tasa_prestamo_referidos, tope_prestamo_veces_ahorro,
   cuota_administracion, intereses_para, multas_para)
SELECT id, 50000, 50000, 10000, 5, 1000, 3, 0.05, 0.10, 4, 100000, 'prestamistas', 'socios'
  FROM natillera2027.ciclos WHERE anio = 2027
ON CONFLICT (ciclo_id) DO NOTHING;

INSERT INTO natillera2027.meses (ciclo_id, mes, nombre, vence)
SELECT c.id, m::date,
       (ARRAY['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE'])[extract(month FROM m)::int],
       (m + interval '4 days')::date        -- día 5 del mismo mes
  FROM natillera2027.ciclos c, generate_series(DATE '2027-01-01', DATE '2027-11-01', interval '1 month') AS m
 WHERE c.anio = 2027
ON CONFLICT (ciclo_id, mes) DO NOTHING;

-- Cuentas de origen: arrancan con lo aprendido en 2026 (si la tabla existe).
DO $c$
BEGIN
  IF to_regclass('public.aprendizaje_cuentas_origen') IS NOT NULL THEN
    INSERT INTO natillera2027.cuentas_origen (dependencia, socio_id, veces, principal, monto_tipico, conceptos, desde_2026)
    SELECT dependencia, socio_id, veces, principal, monto_tipico, conceptos, true
      FROM public.aprendizaje_cuentas_origen WHERE ciclo = 2026
    ON CONFLICT (dependencia, socio_id) DO NOTHING;
  END IF;
END
$c$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación
SELECT c.anio, c.estado, (SELECT count(*) FROM natillera2027.meses) AS meses,
       (SELECT count(*) FROM natillera2027.cuentas_origen) AS cuentas_origen
  FROM natillera2027.ciclos c;
