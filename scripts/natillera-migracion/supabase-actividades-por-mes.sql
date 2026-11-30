-- ============================================================
-- Natillera — Cada pago de actividad en el mes de SU actividad
--
-- Regla: el mes lo pone la actividad (su fecha), no el día en que se pagó.
-- Un socio que paga el 1-sep las boletas de agosto queda en "Actividad
-- agosto" y en la columna AGOSTO de la matriz.
--
--   a. Pagos del Excel: su mes es la columna del Excel (periodo). Las boletas
--      que se armaron por mes de pago pasan a la actividad de su columna.
--   b. Pagos registrados en la app: su periodo pasa a ser el de la actividad
--      (rifa polla o actividad) a la que se unió la boleta.
--   c. Jose Alfredo Zumara (tx 1412) y Juliana TAT (tx 1446): boleta en
--      "Actividad agosto 2026".
--   d. Boletas sin pago de "Actividad septiembre" que repiten las de agosto.
--   e. Rifa 30 de octubre: los pagos de Actividades del 20 al 31-oct se unen a
--      las boletas que el socio ya tiene asignadas en esa rifa.
--   f. Boletas renumeradas 001…n por fecha de pago (actividades sin ganador).
--   g. Se borran las "Actividad <mes>" que quedan sin boletas.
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

-- a. Excel: la boleta va a la "Actividad <mes>" de la columna del pago.
WITH mover AS (
  SELECT b.id, destino.actividad_id AS destino
    FROM public.actividad_boletas b
    JOIN act_per origen ON origen.actividad_id = b.actividad_id AND origen.mensual
    JOIN public.transacciones t ON t.id = b.transaccion_id
    JOIN act_per destino ON destino.periodo_id = t.periodo_id AND destino.mensual
   WHERE t.fila_origen > 0 AND t.concepto = 'ACTIVIDADES'
     AND destino.actividad_id <> b.actividad_id
     AND NOT b.es_ganadora AND b.premio_transaccion_id IS NULL
), hecho AS (
  UPDATE public.actividad_boletas b
     SET actividad_id = m.destino, numero = 'T' || b.id   -- número provisional; se renumera en f
    FROM mover m WHERE b.id = m.id
  RETURNING b.id
)
INSERT INTO resultado_actividades SELECT 'a. Boletas del Excel movidas a su mes', count(*)::text FROM hecho;

INSERT INTO resultado_actividades
SELECT 'a. Pago del Excel sin actividad de su mes', 'tx ' || t.id || ' (' || p.nombre || ')'
  FROM public.actividad_boletas b
  JOIN act_per origen ON origen.actividad_id = b.actividad_id AND origen.mensual
  JOIN public.transacciones t ON t.id = b.transaccion_id
  JOIN public.periodos p ON p.id = t.periodo_id
 WHERE t.fila_origen > 0 AND t.concepto = 'ACTIVIDADES'
   AND NOT EXISTS (SELECT 1 FROM act_per d WHERE d.periodo_id = t.periodo_id AND d.mensual);

-- c. tx 1412 y 1446 → Actividad agosto 2026 (si siguen sin boleta).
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
INSERT INTO resultado_actividades SELECT 'c. Boletas nuevas en Actividad agosto (tx 1412, 1446)', count(*)::text FROM nuevas;

-- b. App: el periodo del pago es el de su actividad (solo si todas sus boletas
--    están en actividades del mismo mes).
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
     AND t.fila_origen < 0
     AND t.concepto IN ('ACTIVIDADES', 'RIFA_CHANCE')
     AND t.periodo_id IS DISTINCT FROM x.periodo_id
  RETURNING t.id
)
INSERT INTO resultado_actividades
SELECT 'b. Pagos de la app pasados al mes de su actividad', count(*) || ' (tx ' || COALESCE(string_agg(id::text, ', ' ORDER BY id), '-') || ')'
  FROM hecho;

-- d. Boletas sin pago de Actividad septiembre que repiten las de agosto.
WITH borradas AS (
  DELETE FROM public.actividad_boletas b
   USING public.actividades a
   WHERE a.id = b.actividad_id AND a.nombre = 'Actividad septiembre 2026'
     AND b.transaccion_id IS NULL AND NOT b.es_ganadora
     AND EXISTS (SELECT 1 FROM public.actividad_boletas o
                   JOIN public.actividades oa ON oa.id = o.actividad_id AND oa.nombre = 'Actividad agosto 2026'
                  WHERE o.socio_id = b.socio_id AND o.fecha_pago = b.fecha_pago AND o.transaccion_id IS NOT NULL)
  RETURNING b.id
)
INSERT INTO resultado_actividades SELECT 'd. Boletas repetidas borradas (Actividad septiembre)', count(*)::text FROM borradas;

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

-- f. Renumerar 001…n por fecha de pago (solo "Actividad <mes>" sin ganador).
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

-- g. "Actividad <mes>" sin boletas.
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

-- h. Reporte. Cada actividad mensual debe cuadrar con su columna de la matriz
--    ("cuadra" = sí) y no deben quedar pagos de Actividades sin boleta.
SELECT paso AS que, detalle FROM resultado_actividades
UNION ALL
SELECT 'h. ' || a.nombre,
       count(b.id) || ' boletas · $' || COALESCE(sum(t.valor), 0)
       || ' · matriz ' || p.nombre || ' $' || COALESCE((SELECT sum(x.valor) FROM public.transacciones x
                                                         WHERE x.concepto = 'ACTIVIDADES' AND x.periodo_id = p.id), 0)
       || ' · cuadra: ' || CASE WHEN COALESCE(sum(t.valor), 0) = COALESCE((SELECT sum(x.valor) FROM public.transacciones x
                                                         WHERE x.concepto = 'ACTIVIDADES' AND x.periodo_id = p.id), 0)
                                THEN 'sí' ELSE 'NO' END
  FROM public.actividades a
  JOIN act_per ap ON ap.actividad_id = a.id AND ap.mensual
  JOIN public.periodos p ON p.id = ap.periodo_id
  LEFT JOIN public.actividad_boletas b ON b.actividad_id = a.id
  LEFT JOIN public.transacciones t ON t.id = b.transaccion_id
 GROUP BY a.id, a.nombre, p.id, p.nombre, a.fecha_evento
UNION ALL
SELECT 'h. Rifa 30 de octubre', count(*) FILTER (WHERE b.pagada) || ' de ' || count(*) || ' boletas pagadas'
  FROM public.actividad_boletas b JOIN public.actividades a ON a.id = b.actividad_id AND a.nombre = 'Rifa 30 de octubre'
UNION ALL
SELECT 'h. Pagos de Actividades sin boleta', count(*) || COALESCE(' (tx ' || string_agg(t.id::text, ', ') || ')', '')
  FROM public.transacciones t
 WHERE t.concepto = 'ACTIVIDADES'
   AND NOT EXISTS (SELECT 1 FROM public.actividad_boletas b WHERE b.transaccion_id = t.id);
