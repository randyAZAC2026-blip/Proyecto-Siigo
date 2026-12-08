-- ============================================================
-- Natillera — Utilidad de intereses y rubros a los que un socio no tiene
--             derecho en la liquidación
--
-- 1) Los intereses de préstamos que pagan los socios (y referidos) son
--    utilidad de todos: se suman y se reparten según el ahorro de cada
--    socio, igual que la rifa polla y las multas. Ya no le suma a cada uno
--    lo que él pagó de intereses.
--
-- 2) Rubros a los que un socio no tiene derecho:
-- Columna socios.liquida_sin (lista): 'rifa' (utilidad rifa polla),
-- 'multas' (utilidad multas), 'actividades', 'intereses' (utilidad de
-- intereses). Lo que esté en la lista no suma en su liquidación y queda para
-- la casa (columna para_la_casa); no se reparte entre los demás.
-- Martha Lucía - Juliana TAT (83) y Ronald TAT (11) se liquidan solo con el
-- ahorro: se les quitan los cuatro.
-- Desde la app: Liquidación → clic en el socio → recibo → quitar o volver a
-- poner cada rubro.
--
-- En vw_liquidacion_anual, actividades e intereses_pagados pasan a ser lo que
-- cuenta en la liquidación (intereses_pagados = su utilidad de intereses);
-- lo que el socio pagó queda en actividades_pagadas e
-- intereses_pagados_total.
--
-- Requiere haber corrido supabase-ocultar-corregir-prestamos.sql.
-- Se puede correr más de una vez.
-- ============================================================

BEGIN;

ALTER TABLE public.socios ADD COLUMN IF NOT EXISTS liquida_sin text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.socios DROP CONSTRAINT IF EXISTS socios_liquida_sin_valido;
ALTER TABLE public.socios ADD CONSTRAINT socios_liquida_sin_valido
  CHECK (liquida_sin <@ ARRAY['rifa', 'multas', 'actividades', 'intereses']::text[]);

UPDATE public.socios SET liquida_sin = ARRAY['rifa', 'multas', 'actividades', 'intereses']
 WHERE id IN (83, 11) AND liquida_sin = '{}';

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
), base AS (
  SELECT s.id,
         s.nombre,
         s.cuota_sostenimiento,
         s.estado,
         s.liquida_sin,
         COALESCE(sum(CASE WHEN t.concepto = 'AHORRO' THEN t.valor END), 0::numeric) AS ahorro,
         COALESCE(sum(CASE WHEN t.concepto = 'ACTIVIDADES' THEN t.valor END), 0::numeric) AS actividades,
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
         CASE WHEN p.ahorro_total > 0
              THEN round(greatest(p.recaudado - p.premios, 0) * b.ahorro / p.ahorro_total)
              ELSE 0 END AS utilidad_rifa_bruta,
         p.recaudado AS rifa_polla_recaudado,
         p.premios AS rifa_polla_premios,
         CASE WHEN p.ahorro_total > 0
              THEN round(p.multas_pagadas * b.ahorro / p.ahorro_total)
              ELSE 0 END AS utilidad_multas_bruta,
         p.multas_pagadas AS multas_pagadas_total,
         CASE WHEN p.ahorro_total > 0
              THEN round(p.intereses_total * b.ahorro / p.ahorro_total)
              ELSE 0 END AS utilidad_intereses_bruta,
         p.intereses_total,
         -- Administración y gastos del banco: solo a los socios activos; los
         -- gastos se dividen por igual entre ellos.
         CASE WHEN b.estado = 'activo' THEN p.cuota_administracion ELSE 0 END AS deducc_administracion,
         CASE WHEN b.estado = 'activo' AND p.socios_activos > 0
              THEN round(greatest(p.gastos_bancarios, 0) / p.socios_activos) ELSE 0 END AS deducc_gastos_bancarios,
         p.gastos_bancarios AS gastos_bancarios_total,
         p.socios_activos
    FROM base b CROSS JOIN polla p
), cuenta AS (
  -- Rubros a los que el socio no tiene derecho (socios.liquida_sin): no
  -- suman en su liquidación y quedan para la casa.
  SELECT c.*,
         CASE WHEN 'actividades' = ANY (c.liquida_sin) THEN 0 ELSE c.actividades END AS act_cuenta,
         CASE WHEN 'intereses' = ANY (c.liquida_sin) THEN 0 ELSE c.utilidad_intereses_bruta END AS int_cuenta,
         CASE WHEN 'rifa' = ANY (c.liquida_sin) THEN 0 ELSE c.utilidad_rifa_bruta END AS utilidad_rifa_polla,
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
       ahorro + act_cuenta + int_cuenta + utilidad_rifa_polla + utilidad_multas AS total_aportes,
       prestamo_propio + prestamo_referidos AS deducc_prestamo,
       deducc_multas,
       0 AS deducc_mora_intereses,
       0 AS deducc_mora_ahorro,
       ahorro + act_cuenta + int_cuenta + utilidad_rifa_polla + utilidad_multas
         - (prestamo_propio + prestamo_referidos) - deducc_multas - deducc_intereses_pendientes
         - deducc_administracion - deducc_gastos_bancarios - deducc_actividades_pendientes AS neto_a_recibir,
       prestamo_referidos AS deducc_prestamo_referidos,
       utilidad_rifa_polla,
       participacion_ahorro,
       rifa_polla_recaudado,
       rifa_polla_premios,
       utilidad_multas,
       multas_pagadas_total,
       deducc_intereses_pendientes,
       deducc_administracion,
       deducc_gastos_bancarios,
       gastos_bancarios_total,
       socios_activos,
       deducc_actividades_pendientes,
       liquida_sin,
       (actividades - act_cuenta) + (utilidad_intereses_bruta - int_cuenta)
         + (utilidad_rifa_bruta - utilidad_rifa_polla) + (utilidad_multas_bruta - utilidad_multas) AS para_la_casa,
       actividades AS actividades_pagadas,
       intereses_pagados AS intereses_pagados_total,
       utilidad_rifa_bruta,
       utilidad_multas_bruta,
       int_cuenta AS utilidad_intereses,
       utilidad_intereses_bruta,
       intereses_total
  FROM cuenta;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: socios con rubros quitados.
SELECT nombre, liquida_sin, ahorro, total_aportes, para_la_casa, neto_a_recibir
  FROM public.vw_liquidacion_anual WHERE cardinality(liquida_sin) > 0;
