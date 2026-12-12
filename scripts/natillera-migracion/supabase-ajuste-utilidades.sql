-- ============================================================
-- Natillera — Ajustar a mano las utilidades en el recibo de liquidación
--
-- Columna socios.ajuste_utilidades (jsonb): en el recibo de cada socio, el
-- lápiz al lado de utilidad rifa polla, actividades o intereses guarda el
-- valor que le toca, p. ej. {"rifa": 100000, "motivo_rifa": "..."}.
--   · Con ajuste, la liquidación usa ese valor en vez del calculado.
--   · La diferencia con lo calculado va a "para el contador" (si se le baja)
--     o sale de la natillera (si se le sube).
--   · Sin ajuste, todo sigue igual. Quitar el ajuste vuelve al calculado.
-- La vista vw_liquidacion_anual queda igual a la de
-- supabase-multas-para-la-casa.sql, más el ajuste. Se puede correr más de una vez.
-- ============================================================

BEGIN;

ALTER TABLE public.socios ADD COLUMN IF NOT EXISTS ajuste_utilidades jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE VIEW public.vw_liquidacion_anual WITH (security_invoker = true) AS
WITH saldos AS (
  SELECT p.socio_id,
         p.responsable_socio_id,
         p.monto_prestado::numeric - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a
                                               WHERE a.prestamo_id = p.id), 0::numeric) AS saldo
    FROM public.prestamos p
   WHERE p.estado = 'activo' AND NOT p.oculto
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
               WHERE t.concepto = 'MULTA' AND NOT t.bloqueado), 0)::numeric AS multas_pagadas,
    -- Intereses de préstamos pagados por todos (socios y referidos).
    COALESCE((SELECT sum(t.valor) FROM public.transacciones t
               WHERE t.concepto = 'INTERESES_PRESTAMO' AND NOT t.bloqueado), 0)::numeric AS intereses_total,
    -- Gastos del banco (movimientos con categoría gasto_bancario), en positivo.
    COALESCE((SELECT -sum(mb.monto) FROM public.movimientos_banco mb
               WHERE mb.categoria = 'gasto_bancario'), 0)::numeric AS gastos_bancarios,
    (SELECT count(*) FROM public.socios s WHERE s.tipo = 'persona' AND s.estado = 'activo')::numeric AS socios_activos,
    COALESCE((SELECT c.valor FROM public.configuracion_natillera c
               WHERE c.clave = 'cuota_administracion'), 0)::numeric AS cuota_administracion
), act AS (
  -- Cada actividad (no la rifa polla): lo vendido, los premios pagados y las
  -- boletas vendidas (con pago).
  SELECT ac.id,
         COALESCE((SELECT sum(t.valor) FROM public.transacciones t
                    WHERE t.concepto = 'ACTIVIDADES' AND NOT t.bloqueado
                      AND t.id IN (SELECT b.transaccion_id FROM public.actividad_boletas b WHERE b.actividad_id = ac.id)), 0)::numeric AS recaudado,
         COALESCE((SELECT sum(t.valor) FROM public.transacciones t
                    WHERE t.concepto = 'PREMIO'
                      AND t.id IN (SELECT b.premio_transaccion_id FROM public.actividad_boletas b WHERE b.actividad_id = ac.id)), 0)::numeric AS premios,
         (SELECT count(*) FROM public.actividad_boletas b
            JOIN public.transacciones t ON t.id = b.transaccion_id
           WHERE b.actividad_id = ac.id AND t.concepto = 'ACTIVIDADES' AND NOT t.bloqueado)::numeric AS vendidas
    FROM public.actividades ac
   WHERE ac.tipo <> 'rifa_polla'
), util_act AS (
  -- Utilidad por boleta = (vendido − premios) / boletas vendidas; a cada socio
  -- le toca esa utilidad por cada boleta que vendió.
  SELECT b.socio_id, round(sum((a.recaudado - a.premios) / a.vendidas)) AS utilidad
    FROM public.actividad_boletas b
    JOIN public.transacciones t ON t.id = b.transaccion_id AND t.concepto = 'ACTIVIDADES' AND NOT t.bloqueado
    JOIN act a ON a.id = b.actividad_id
   WHERE a.vendidas > 0
   GROUP BY b.socio_id
), mes_tx AS (
  -- Rifa polla, premios, multas e intereses con su mes: el del pago; los
  -- premios, el mes de la rifa; si no tiene, el mes de su fecha.
  SELECT t.concepto, t.valor, COALESCE(ev.tipo = 'rifa_polla', false) AS es_polla,
         COALESCE(pp.orden,
                  (SELECT min(p2.orden) FROM public.periodos p2
                    WHERE p2.fecha_corte_ahorro >= COALESCE(ev.fecha_evento, t.fecha_pago)),
                  (SELECT max(p3.orden) FROM public.periodos p3)) AS orden
    FROM public.transacciones t
    LEFT JOIN public.periodos pp ON pp.id = t.periodo_id
    LEFT JOIN LATERAL (SELECT ac.fecha_evento, ac.tipo
                         FROM public.actividad_boletas b JOIN public.actividades ac ON ac.id = b.actividad_id
                        WHERE b.premio_transaccion_id = t.id LIMIT 1) ev ON t.concepto = 'PREMIO'
   WHERE NOT t.bloqueado AND t.concepto IN ('RIFA_CHANCE', 'PREMIO', 'MULTA', 'INTERESES_PRESTAMO')
), pozo AS (
  -- Lo que se reparte de cada mes.
  SELECT orden,
         sum(CASE WHEN concepto = 'RIFA_CHANCE' THEN valor WHEN concepto = 'PREMIO' AND es_polla THEN -valor ELSE 0 END)::numeric AS rifa,
         sum(CASE WHEN concepto = 'MULTA' THEN valor ELSE 0 END)::numeric AS multas,
         sum(CASE WHEN concepto = 'INTERESES_PRESTAMO' THEN valor ELSE 0 END)::numeric AS intereses
    FROM mes_tx GROUP BY orden
), ahorro_socio AS (
  -- Ahorro de cada socio y desde qué mes le tocan utilidades (0 = desde el inicio).
  SELECT s.id, COALESCE(dp.orden, 0) AS desde,
         COALESCE(sum(t.valor), 0)::numeric AS ahorro
    FROM public.socios s
    LEFT JOIN public.periodos dp ON dp.id = s.liquida_desde_periodo_id
    LEFT JOIN public.transacciones t ON t.socio_id = s.id AND t.concepto = 'AHORRO' AND NOT t.bloqueado
   WHERE s.tipo = 'persona'
   GROUP BY s.id, dp.orden
), elegibles AS (
  SELECT pz.*, (SELECT sum(a.ahorro) FROM ahorro_socio a WHERE a.desde <= pz.orden) AS ahorro_elegible
    FROM pozo pz
), reparto AS (
  -- Cada mes se reparte entre los socios que ya estaban, según su ahorro.
  SELECT a.id,
         round(sum(e.rifa * a.ahorro / e.ahorro_elegible)) AS rifa,
         round(sum(e.multas * a.ahorro / e.ahorro_elegible)) AS multas,
         round(sum(e.intereses * a.ahorro / e.ahorro_elegible)) AS intereses
    FROM ahorro_socio a
    JOIN elegibles e ON e.orden >= a.desde AND e.ahorro_elegible > 0
   GROUP BY a.id
), base AS (
  SELECT s.id,
         s.nombre,
         s.cuota_sostenimiento,
         s.estado,
         s.liquida_sin,
         s.liquida_desde_periodo_id,
         s.ajuste_utilidades,
         COALESCE(sum(CASE WHEN t.concepto = 'AHORRO' THEN t.valor END), 0::numeric) AS ahorro,
         COALESCE(sum(CASE WHEN t.concepto = 'ACTIVIDADES' THEN t.valor END), 0::numeric) AS actividades,
         COALESCE((SELECT u.utilidad FROM util_act u WHERE u.socio_id = s.id), 0::numeric) AS utilidad_actividades_bruta,
         COALESCE(sum(CASE WHEN t.concepto = 'RIFA_CHANCE' THEN t.valor END), 0::numeric) AS rifa_chance,
         COALESCE(sum(CASE WHEN t.concepto = 'INTERESES_PRESTAMO' THEN t.valor END), 0::numeric) AS intereses_pagados,
         COALESCE((SELECT sum(x.saldo) FROM saldos x WHERE x.socio_id = s.id), 0::numeric) AS prestamo_propio,
         COALESCE((SELECT sum(x.saldo) FROM saldos x
                    WHERE x.responsable_socio_id = s.id AND x.socio_id <> s.id), 0::numeric) AS prestamo_referidos,
         COALESCE((SELECT sum(m.valor) FROM public.multas m
                    WHERE m.socio_id = s.id AND m.estado = 'pendiente'), 0::numeric) AS deducc_multas,
         COALESCE((SELECT sum(ip.valor) FROM public.intereses_pendientes ip
                    WHERE ip.socio_id = s.id AND ip.estado = 'pendiente'), 0::numeric) AS deducc_intereses_pendientes,
         COALESCE((SELECT sum(ca.valor) FROM public.cargos_actividades ca
                    WHERE ca.socio_id = s.id AND ca.estado = 'pendiente'), 0::numeric) AS deducc_actividades_pendientes
    FROM public.socios s
    LEFT JOIN public.transacciones t ON t.socio_id = s.id AND NOT t.bloqueado
   WHERE s.tipo = 'persona'
   GROUP BY s.id
), con_utilidad AS (
  SELECT b.*,
         CASE WHEN p.ahorro_total > 0 THEN b.ahorro / p.ahorro_total ELSE 0 END AS participacion_ahorro,
         COALESCE(r.rifa, 0) AS utilidad_rifa_bruta,
         p.recaudado AS rifa_polla_recaudado,
         p.premios AS rifa_polla_premios,
         COALESCE(r.multas, 0) AS utilidad_multas_bruta,
         p.multas_pagadas AS multas_pagadas_total,
         COALESCE(r.intereses, 0) AS utilidad_intereses_bruta,
         p.intereses_total,
         -- Administración y gastos del banco: solo a los socios activos; los
         -- gastos se dividen por igual entre ellos.
         CASE WHEN b.estado = 'activo' THEN p.cuota_administracion ELSE 0 END AS deducc_administracion,
         CASE WHEN b.estado = 'activo' AND p.socios_activos > 0
              THEN round(greatest(p.gastos_bancarios, 0) / p.socios_activos) ELSE 0 END AS deducc_gastos_bancarios,
         p.gastos_bancarios AS gastos_bancarios_total,
         p.socios_activos
    FROM base b CROSS JOIN polla p
    LEFT JOIN reparto r ON r.id = b.id
), cuenta AS (
  -- Rubros a los que el socio no tiene derecho (socios.liquida_sin): no
  -- suman en su liquidación y quedan para la casa.
  SELECT c.*,
         -- Rubro quitado: 0. Ajustado a mano en el recibo: ese valor. Si no, lo calculado.
         CASE WHEN 'actividades' = ANY (c.liquida_sin) THEN 0
              WHEN c.ajuste_utilidades ? 'actividades' THEN (c.ajuste_utilidades ->> 'actividades')::numeric
              ELSE c.utilidad_actividades_bruta END AS act_cuenta,
         CASE WHEN 'intereses' = ANY (c.liquida_sin) THEN 0
              WHEN c.ajuste_utilidades ? 'intereses' THEN (c.ajuste_utilidades ->> 'intereses')::numeric
              ELSE c.utilidad_intereses_bruta END AS int_cuenta,
         CASE WHEN 'rifa' = ANY (c.liquida_sin) THEN 0
              WHEN c.ajuste_utilidades ? 'rifa' THEN (c.ajuste_utilidades ->> 'rifa')::numeric
              ELSE c.utilidad_rifa_bruta END AS utilidad_rifa_polla,
         CASE WHEN 'multas' = ANY (c.liquida_sin) THEN 0 ELSE c.utilidad_multas_bruta END AS utilidad_multas
    FROM con_utilidad c
)
SELECT id,
       nombre,
       cuota_sostenimiento,
       ahorro,
       act_cuenta AS actividades,
       rifa_chance,
       int_cuenta AS intereses_pagados,
       ahorro + act_cuenta + int_cuenta + utilidad_rifa_polla AS total_aportes,
       prestamo_propio + prestamo_referidos AS deducc_prestamo,
       deducc_multas,
       0 AS deducc_mora_intereses,
       0 AS deducc_mora_ahorro,
       ahorro + act_cuenta + int_cuenta + utilidad_rifa_polla
         - (prestamo_propio + prestamo_referidos) - deducc_multas - deducc_intereses_pendientes
         - deducc_administracion - deducc_gastos_bancarios - deducc_actividades_pendientes AS neto_a_recibir,
       prestamo_referidos AS deducc_prestamo_referidos,
       utilidad_rifa_polla,
       participacion_ahorro,
       rifa_polla_recaudado,
       rifa_polla_premios,
       NULL::numeric AS utilidad_multas,  -- las multas son de la casa: no se reparten
       multas_pagadas_total,
       deducc_intereses_pendientes,
       deducc_administracion,
       deducc_gastos_bancarios,
       gastos_bancarios_total,
       socios_activos,
       deducc_actividades_pendientes,
       liquida_sin,
       (utilidad_actividades_bruta - act_cuenta) + (utilidad_intereses_bruta - int_cuenta)
         + (utilidad_rifa_bruta - utilidad_rifa_polla) AS para_la_casa,
       actividades AS actividades_pagadas,
       intereses_pagados AS intereses_pagados_total,
       utilidad_rifa_bruta,
       NULL::numeric AS utilidad_multas_bruta,
       int_cuenta AS utilidad_intereses,
       utilidad_intereses_bruta,
       intereses_total,
       act_cuenta AS utilidad_actividades,
       utilidad_actividades_bruta,
       (SELECT sum(recaudado) FROM act) AS actividades_recaudado_total,
       (SELECT sum(premios) FROM act) AS actividades_premios_total,
       liquida_desde_periodo_id,
       ajuste_utilidades
  FROM cuenta;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: nadie tiene ajustes todavía; los totales no cambian.
SELECT count(*) FILTER (WHERE ajuste_utilidades <> '{}'::jsonb) AS socios_con_ajuste,
       sum(neto_a_recibir) AS neto_total
  FROM public.vw_liquidacion_anual;
