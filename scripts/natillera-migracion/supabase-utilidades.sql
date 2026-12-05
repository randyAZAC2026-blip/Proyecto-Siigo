-- ============================================================
-- Natillera — Utilidades en la liquidación: rifa polla y multas pagadas
--
-- (Reemplaza a supabase-utilidad-rifa-polla.sql, que ya no existe; se puede correr
-- aunque ese ya se haya corrido.)
--
-- Multas: lo que los socios pagaron por multas (MULTA) es utilidad de la
-- natillera y se reparte igual que la rifa polla, proporcional al ahorro:
--   utilidad multas del socio = multas pagadas (de todos) × ahorro del socio
--                                                          ÷ ahorro de todos
-- Columnas nuevas al final: utilidad_multas, multas_pagadas_total.
-- total_aportes y neto_a_recibir suman también la utilidad de multas.
--
-- Regla: lo recaudado en la rifa polla (RIFA_CHANCE), después de pagar los
-- premios, es utilidad de la natillera y se reparte proporcional al ahorro:
--   utilidad del socio = (recaudado − premios pagados) × ahorro del socio
--                                                      ÷ ahorro de todos
-- El ahorro bloqueado no cuenta (ni para el socio ni para el total).
--
-- Cambia vw_liquidacion_anual:
--   · total_aportes ya NO suma la rifa que pagó el socio; suma su
--     participación en la utilidad de la rifa polla.
--   · Columnas nuevas al final: utilidad_rifa_polla, participacion_ahorro
--     (fracción 0..1), rifa_polla_recaudado, rifa_polla_premios.
--   · rifa_chance sigue mostrando lo que el socio pagó (informativo).
--
-- Se puede correr más de una vez.
-- ============================================================

BEGIN;

CREATE OR REPLACE VIEW public.vw_liquidacion_anual WITH (security_invoker = true) AS
WITH saldos AS (
  SELECT p.socio_id,
         p.responsable_socio_id,
         p.monto_prestado::numeric - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a
                                               WHERE a.prestamo_id = p.id), 0::numeric) AS saldo
    FROM public.prestamos p
   WHERE p.estado = 'activo'
), polla AS (
  SELECT
    COALESCE((SELECT sum(t.valor) FROM public.transacciones t
               WHERE t.concepto = 'RIFA_CHANCE' AND NOT t.bloqueado), 0)::numeric AS recaudado,
    COALESCE((SELECT sum(t.valor) FROM public.transacciones t
               WHERE t.concepto = 'PREMIO'
                 AND EXISTS (SELECT 1 FROM public.actividad_boletas b
                               JOIN public.actividades ac ON ac.id = b.actividad_id
                              WHERE b.premio_transaccion_id = t.id AND ac.tipo = 'rifa_polla')), 0)::numeric AS premios,
    COALESCE((SELECT sum(t.valor) FROM public.transacciones t
                JOIN public.socios s ON s.id = t.socio_id
               WHERE t.concepto = 'AHORRO' AND NOT t.bloqueado AND s.tipo = 'persona'), 0)::numeric AS ahorro_total,
    COALESCE((SELECT sum(t.valor) FROM public.transacciones t
               WHERE t.concepto = 'MULTA' AND NOT t.bloqueado), 0)::numeric AS multas_pagadas
), base AS (
  SELECT s.id,
         s.nombre,
         s.cuota_sostenimiento,
         COALESCE(sum(CASE WHEN t.concepto = 'AHORRO' THEN t.valor END), 0::numeric) AS ahorro,
         COALESCE(sum(CASE WHEN t.concepto = 'ACTIVIDADES' THEN t.valor END), 0::numeric) AS actividades,
         COALESCE(sum(CASE WHEN t.concepto = 'RIFA_CHANCE' THEN t.valor END), 0::numeric) AS rifa_chance,
         COALESCE(sum(CASE WHEN t.concepto = 'INTERESES_PRESTAMO' THEN t.valor END), 0::numeric) AS intereses_pagados,
         COALESCE((SELECT sum(x.saldo) FROM saldos x WHERE x.socio_id = s.id), 0::numeric) AS prestamo_propio,
         COALESCE((SELECT sum(x.saldo) FROM saldos x
                    WHERE x.responsable_socio_id = s.id AND x.socio_id <> s.id), 0::numeric) AS prestamo_referidos,
         COALESCE((SELECT sum(m.valor) FROM public.multas m
                    WHERE m.socio_id = s.id AND m.estado = 'pendiente'), 0::numeric) AS deducc_multas
    FROM public.socios s
    LEFT JOIN public.transacciones t ON t.socio_id = s.id AND NOT t.bloqueado
   WHERE s.tipo = 'persona'
   GROUP BY s.id
), con_utilidad AS (
  SELECT b.*,
         CASE WHEN p.ahorro_total > 0 THEN b.ahorro / p.ahorro_total ELSE 0 END AS participacion_ahorro,
         CASE WHEN p.ahorro_total > 0
              THEN round(greatest(p.recaudado - p.premios, 0) * b.ahorro / p.ahorro_total)
              ELSE 0 END AS utilidad_rifa_polla,
         p.recaudado AS rifa_polla_recaudado,
         p.premios AS rifa_polla_premios,
         CASE WHEN p.ahorro_total > 0
              THEN round(p.multas_pagadas * b.ahorro / p.ahorro_total)
              ELSE 0 END AS utilidad_multas,
         p.multas_pagadas AS multas_pagadas_total
    FROM base b CROSS JOIN polla p
)
SELECT id,
       nombre,
       cuota_sostenimiento,
       ahorro,
       actividades,
       rifa_chance,
       intereses_pagados,
       ahorro + actividades + intereses_pagados + utilidad_rifa_polla + utilidad_multas AS total_aportes,
       prestamo_propio + prestamo_referidos AS deducc_prestamo,
       deducc_multas,
       0 AS deducc_mora_intereses,
       0 AS deducc_mora_ahorro,
       ahorro + actividades + intereses_pagados + utilidad_rifa_polla + utilidad_multas
         - (prestamo_propio + prestamo_referidos) - deducc_multas AS neto_a_recibir,
       prestamo_referidos AS deducc_prestamo_referidos,
       utilidad_rifa_polla,
       participacion_ahorro,
       rifa_polla_recaudado,
       rifa_polla_premios,
       utilidad_multas,
       multas_pagadas_total
  FROM con_utilidad;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: lo repartido debe ser (casi) igual a cada utilidad (±pesos de redondeo).
SELECT max(rifa_polla_recaudado) - max(rifa_polla_premios) AS utilidad_rifa,
       sum(utilidad_rifa_polla) AS repartido_rifa,
       max(multas_pagadas_total) AS utilidad_multas,
       sum(utilidad_multas) AS repartido_multas
  FROM public.vw_liquidacion_anual;
