-- ============================================================
-- Natillera — Administración y gastos bancarios en la liquidación
--
-- A cada socio ACTIVO se le descuenta en la liquidación:
--   · Administración: valor fijo (clave cuota_administracion de
--     configuracion_natillera, $100.000). Para cambiarlo:
--       UPDATE configuracion_natillera SET valor = <nuevo> WHERE clave = 'cuota_administracion';
--   · Gastos bancarios: lo que cobró el banco (movimientos con categoría
--     gasto_bancario: 4x1000, cuota de manejo…) dividido por igual entre
--     todos los socios activos.
-- Los retirados no pagan ninguno de los dos.
--
-- Columnas nuevas al final de vw_liquidacion_anual: deducc_administracion,
-- deducc_gastos_bancarios, gastos_bancarios_total, socios_activos; el neto
-- las resta. Incluye todo lo anterior (utilidades de rifa polla y multas,
-- intereses pendientes): requiere haber corrido supabase-intereses-pendientes.sql.
-- Se puede correr más de una vez.
-- ============================================================

BEGIN;

INSERT INTO public.configuracion_natillera (clave, valor, descripcion)
VALUES ('cuota_administracion', 100000, 'Administración que se descuenta a cada socio activo en la liquidación')
ON CONFLICT (clave) DO NOTHING;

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
               WHERE t.concepto = 'MULTA' AND NOT t.bloqueado), 0)::numeric AS multas_pagadas,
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
                    WHERE ip.socio_id = s.id AND ip.estado = 'pendiente'), 0::numeric) AS deducc_intereses_pendientes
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
         p.multas_pagadas AS multas_pagadas_total,
         -- Administración y gastos del banco: solo a los socios activos; los
         -- gastos se dividen por igual entre ellos.
         CASE WHEN b.estado = 'activo' THEN p.cuota_administracion ELSE 0 END AS deducc_administracion,
         CASE WHEN b.estado = 'activo' AND p.socios_activos > 0
              THEN round(greatest(p.gastos_bancarios, 0) / p.socios_activos) ELSE 0 END AS deducc_gastos_bancarios,
         p.gastos_bancarios AS gastos_bancarios_total,
         p.socios_activos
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
         - (prestamo_propio + prestamo_referidos) - deducc_multas - deducc_intereses_pendientes
         - deducc_administracion - deducc_gastos_bancarios AS neto_a_recibir,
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
       socios_activos
  FROM con_utilidad;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: administración y gastos repartidos entre los socios activos.
SELECT max(socios_activos) AS socios_activos,
       sum(deducc_administracion) AS administracion_total,
       max(gastos_bancarios_total) AS gastos_bancarios,
       sum(deducc_gastos_bancarios) AS gastos_repartidos
  FROM public.vw_liquidacion_anual;
