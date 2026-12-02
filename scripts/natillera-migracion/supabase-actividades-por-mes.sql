-- ============================================================
-- Natillera — Cada pago de actividad en la actividad y el mes que es
--
-- Regla: el mes lo pone la actividad (su fecha), no el día en que se pagó.
-- Correspondencia indicada por la administración:
--   · Actividad enero      → es de febrero
--   · Actividad mayo       → es de junio
--   · Actividad julio      → es de agosto
--   · Actividad septiembre → es de agosto
--   · Rifa 30 de octubre   → actividad de octubre
--
--   a. Danissa TAT: su aporte de $40.000 del 31-ene ya está en Actividad
--      febrero (tx 1545, unido al banco #194); el del Excel (tx 179, en
--      Actividad enero) es el mismo pago repetido y se quita.
--   b. Boletas de mayo → junio y de julio → agosto.
--   c. Septiembre: las boletas sin pago que repiten las de agosto se borran;
--      las demás pasan a agosto.
--   d. Jose Alfredo Zumara (tx 1412) y Juliana TAT (tx 1446): boleta en
--      Actividad agosto.
--   e. Rifa 30 de octubre: los pagos de Actividades del 20 al 31-oct se unen
--      a las boletas que el socio ya tiene asignadas en esa rifa.
--   f. Cada pago con boleta queda en el periodo (mes) de su actividad, para
--      que la matriz de actividades muestre cada aporte en su mes.
--   g. Boletas renumeradas 001…n por fecha de pago (actividades sin ganador)
--      y se borran las "Actividad <mes>" que quedan sin boletas.
--
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.act_per, pg_temp.resultado_actividades;
CREATE TEMP TABLE resultado_actividades (paso text, detalle text);

-- Mes de la actividad → periodo (DICIEMBRE es dic-2025; ENERO…NOVIEMBRE, 2026).
CREATE TEMP TABLE act_per AS
SELECT a.id AS actividad_id, a.nombre, a.tipo, p.id AS periodo_id, p.nombre AS periodo,
       (a.tipo = 'bazar' AND a.nombre ILIKE 'Actividad %') AS mensual
  FROM public.actividades a
  JOIN public.periodos p
    ON p.nombre = (ARRAY['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO',
                         'SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'])[extract(month FROM a.fecha_evento)::int]
   AND extract(year FROM a.fecha_evento)::int = CASE WHEN p.orden = 1 THEN 2025 ELSE 2026 END;

-- a. Pago repetido de Danissa (Excel tx 179 = app tx 1545 unido al banco).
DO $$
DECLARE v_x record; v_a record;
BEGIN
  SELECT * INTO v_x FROM public.transacciones WHERE id = 179 FOR UPDATE;
  SELECT * INTO v_a FROM public.transacciones WHERE id = 1545;
  IF v_x.id IS NULL THEN
    INSERT INTO resultado_actividades VALUES ('a. Danissa (tx 179)', 'ya no existe: nada que hacer');
  ELSIF v_a.id IS NULL OR v_a.socio_id <> v_x.socio_id OR v_a.concepto <> v_x.concepto OR v_a.valor <> v_x.valor
     OR EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = v_x.id)
     OR NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = v_a.id) THEN
    INSERT INTO resultado_actividades VALUES ('a. Danissa (tx 179)', 'cambió desde la revisión: no se tocó');
  ELSE
    DELETE FROM public.actividad_boletas WHERE transaccion_id = v_x.id AND NOT es_ganadora;
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (v_x.socio_id, v_x.id, CASE WHEN v_x.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
            'ANULACION', v_x.valor, current_date,
            jsonb_build_object('motivo', 'duplicado_excel', 'duplicado_de', v_a.id,
                               'anula_concepto', v_x.concepto, 'anula_tipo', v_x.tipo,
                               'fecha_pago', v_x.fecha_pago, 'fecha_anulacion', now()));
    DELETE FROM public.transacciones WHERE id = v_x.id;
    INSERT INTO resultado_actividades VALUES ('a. Danissa (tx 179)', 'pago repetido del Excel quitado (queda tx 1545 en febrero)');
  END IF;
END $$;

-- b-c. Mover boletas según la correspondencia (solo sin ganador ni premio).
DO $$
DECLARE
  par   text[];
  v_o   bigint;
  v_d   bigint;
  v_n   int;
  v_del int;
BEGIN
  FOREACH par SLICE 1 IN ARRAY ARRAY[
    ['Actividad enero 2026', 'Actividad febrero 2026'],
    ['Actividad mayo 2026', 'Actividad junio 2026'],
    ['Actividad julio 2026', 'Actividad agosto 2026'],
    ['Actividad septiembre 2026', 'Actividad agosto 2026']]
  LOOP
    SELECT id INTO v_o FROM public.actividades WHERE nombre = par[1];
    SELECT id INTO v_d FROM public.actividades WHERE nombre = par[2];
    IF v_o IS NULL OR v_d IS NULL THEN
      INSERT INTO resultado_actividades VALUES ('b. ' || par[1] || ' → ' || par[2], 'no existe: nada que hacer');
      CONTINUE;
    END IF;
    -- Boletas sin pago que repiten una del destino (mismo socio y fecha): se borran.
    DELETE FROM public.actividad_boletas b
     WHERE b.actividad_id = v_o AND b.transaccion_id IS NULL AND NOT b.es_ganadora
       AND EXISTS (SELECT 1 FROM public.actividad_boletas o
                    WHERE o.actividad_id = v_d AND o.socio_id = b.socio_id
                      AND o.fecha_pago = b.fecha_pago AND o.transaccion_id IS NOT NULL);
    GET DIAGNOSTICS v_del = ROW_COUNT;
    UPDATE public.actividad_boletas
       SET actividad_id = v_d, numero = 'T' || id   -- número provisional; se renumera en g
     WHERE actividad_id = v_o AND NOT es_ganadora AND premio_transaccion_id IS NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    INSERT INTO resultado_actividades VALUES ('b. ' || par[1] || ' → ' || par[2],
      v_n || ' boletas movidas' || CASE WHEN v_del > 0 THEN ', ' || v_del || ' repetidas borradas' ELSE '' END);
  END LOOP;
END $$;

-- d. tx 1412 y 1446 → Actividad agosto 2026 (si siguen sin boleta).
WITH nuevas AS (
  INSERT INTO public.actividad_boletas (actividad_id, numero, socio_id, pagada, fecha_pago, transaccion_id, notas)
  SELECT a.id, 'T' || t.id, t.socio_id::int, true, t.fecha_pago, t.id::int,
         'Aportó $' || replace(to_char(t.valor, 'FM999,999,999'), ',', '.')
    FROM public.transacciones t
    JOIN public.actividades a ON a.nombre = 'Actividad agosto 2026'
   WHERE t.id IN (1412, 1446) AND t.concepto = 'ACTIVIDADES'
     AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.transaccion_id = t.id)
  RETURNING id
)
INSERT INTO resultado_actividades SELECT 'd. Boletas nuevas en Actividad agosto (tx 1412, 1446)', count(*)::text FROM nuevas;

-- e. Rifa 30 de octubre: cada pago marca las boletas asignadas del socio.
DO $$
DECLARE
  v_rifa  record;
  v_t     record;
  v_n     int;
  v_hecho int;
BEGIN
  SELECT * INTO v_rifa FROM public.actividades WHERE nombre = 'Rifa 30 de octubre';
  IF v_rifa.id IS NULL OR COALESCE(v_rifa.valor_boleta, 0) <= 0 THEN
    INSERT INTO resultado_actividades VALUES ('e. Rifa 30 de octubre', 'no se encontró: nada que hacer');
    RETURN;
  END IF;
  FOR v_t IN
    SELECT t.id, t.socio_id, t.valor, t.fecha_pago, s.nombre
      FROM public.transacciones t JOIN public.socios s ON s.id = t.socio_id
     WHERE t.concepto = 'ACTIVIDADES' AND t.fecha_pago BETWEEN date '2026-10-20' AND date '2026-10-31'
       AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.transaccion_id = t.id)
     ORDER BY t.fecha_pago, t.id
  LOOP
    v_n := GREATEST(1, floor(v_t.valor / v_rifa.valor_boleta)::int);
    UPDATE public.actividad_boletas
       SET pagada = true, fecha_pago = v_t.fecha_pago, transaccion_id = v_t.id
     WHERE id IN (SELECT id FROM public.actividad_boletas
                   WHERE actividad_id = v_rifa.id AND socio_id = v_t.socio_id AND NOT pagada
                   ORDER BY numero LIMIT v_n);
    GET DIAGNOSTICS v_hecho = ROW_COUNT;
    INSERT INTO resultado_actividades VALUES ('e. Rifa 30 oct · ' || v_t.nombre,
      v_hecho || ' de ' || v_n || ' boletas (tx ' || v_t.id || ', $' || v_t.valor || ')'
      || CASE WHEN v_hecho < v_n THEN ' ← FALTAN boletas asignadas' ELSE '' END);
  END LOOP;
END $$;

-- f. Cada pago con boleta, en el periodo de su actividad (si todas sus
--    boletas están en actividades del mismo mes).
WITH per_tx AS (
  SELECT b.transaccion_id, min(ap.periodo_id) AS periodo_id
    FROM public.actividad_boletas b
    JOIN act_per ap ON ap.actividad_id = b.actividad_id
   WHERE b.transaccion_id IS NOT NULL
   GROUP BY b.transaccion_id
  HAVING count(DISTINCT ap.periodo_id) = 1
), hecho AS (
  UPDATE public.transacciones t
     SET periodo_id = x.periodo_id
    FROM per_tx x
   WHERE t.id = x.transaccion_id
     AND t.concepto IN ('ACTIVIDADES', 'RIFA_CHANCE')
     AND t.periodo_id IS DISTINCT FROM x.periodo_id
  RETURNING t.id
)
INSERT INTO resultado_actividades SELECT 'f. Pagos pasados al mes de su actividad', count(*)::text FROM hecho;

-- g. Renumerar 001…n por fecha de pago (solo "Actividad <mes>" sin ganador).
UPDATE public.actividad_boletas b SET numero = 'T' || b.id
  FROM act_per ap
 WHERE ap.actividad_id = b.actividad_id AND ap.mensual
   AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas g WHERE g.actividad_id = b.actividad_id AND g.es_ganadora);
UPDATE public.actividad_boletas b SET numero = x.nuevo
  FROM (SELECT b2.id, lpad(row_number() OVER (PARTITION BY b2.actividad_id
                                              ORDER BY b2.fecha_pago NULLS LAST, b2.id)::text, 3, '0') AS nuevo
          FROM public.actividad_boletas b2
          JOIN act_per ap ON ap.actividad_id = b2.actividad_id AND ap.mensual
         WHERE b2.numero LIKE 'T%') x
 WHERE b.id = x.id;

-- Nota de resumen al día en las actividades mensuales.
UPDATE public.actividades a
   SET notas = format('Total recaudado: $%s en %s aportes de %s socios. Ganadores por asignar.',
                      replace(to_char(x.total, 'FM999,999,999'), ',', '.'), x.n, x.socios)
  FROM (SELECT b.actividad_id, count(*) AS n, count(DISTINCT b.socio_id) AS socios, COALESCE(sum(t.valor), 0) AS total
          FROM public.actividad_boletas b LEFT JOIN public.transacciones t ON t.id = b.transaccion_id
         GROUP BY b.actividad_id) x
  JOIN act_per ap ON ap.actividad_id = x.actividad_id AND ap.mensual
 WHERE a.id = x.actividad_id AND a.notas LIKE 'Total recaudado:%';

-- "Actividad <mes>" sin boletas.
WITH borradas AS (
  DELETE FROM public.actividades a
   USING act_per ap
   WHERE ap.actividad_id = a.id AND ap.mensual
     AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.actividad_id = a.id)
  RETURNING a.nombre
)
INSERT INTO resultado_actividades
SELECT 'g. Actividades vacías borradas', COALESCE(string_agg(nombre, ', '), 'ninguna') FROM borradas;

COMMIT;

-- Reporte. Cada actividad debe cuadrar con su columna de la matriz
-- ("cuadra" = sí) y no deben quedar pagos de Actividades sin boleta.
SELECT paso AS que, detalle FROM resultado_actividades
UNION ALL
SELECT 'h. ' || r.nombre,
       r.boletas || ' boletas · $' || r.recaudado || ' · matriz ' || r.periodo || ' $' || r.matriz
       || ' · cuadra: ' || CASE WHEN r.recaudado = r.matriz THEN 'sí' ELSE 'NO' END
  FROM (SELECT a.nombre, p.nombre AS periodo,
               (SELECT count(*) FROM public.actividad_boletas b WHERE b.actividad_id = a.id) AS boletas,
               -- Cada pago una sola vez (un pago puede cubrir varias boletas).
               (SELECT COALESCE(sum(t.valor), 0) FROM public.transacciones t
                 WHERE t.id IN (SELECT b.transaccion_id FROM public.actividad_boletas b WHERE b.actividad_id = a.id)) AS recaudado,
               (SELECT COALESCE(sum(x.valor), 0) FROM public.transacciones x
                 WHERE x.concepto = 'ACTIVIDADES' AND x.periodo_id = p.id) AS matriz
          FROM public.actividades a
          JOIN act_per ap ON ap.actividad_id = a.id AND (ap.mensual OR a.nombre = 'Rifa 30 de octubre')
          JOIN public.periodos p ON p.id = ap.periodo_id) r
UNION ALL
SELECT 'h. Pagos de Actividades sin boleta', count(*) || COALESCE(' (tx ' || string_agg(t.id::text, ', ') || ')', '')
  FROM public.transacciones t
 WHERE t.concepto = 'ACTIVIDADES'
   AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.transaccion_id = t.id);
