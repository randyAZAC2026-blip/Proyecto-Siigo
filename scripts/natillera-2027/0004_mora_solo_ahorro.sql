-- ============================================================
-- Natillera 2027 — La mora solo se cobra sobre el ahorro (y, cuando lleguen
-- los préstamos, sobre los intereses). La rifa NO causa mora.
--
-- Decisión: "Las moras solo por ahorro e intereses de prestamo".
-- Solo cambia cómo se calcula la columna mora_causada de vw_estado_socio.
-- No toca datos. Se puede correr varias veces.
-- ============================================================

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

NOTIFY pgrst, 'reload schema';
