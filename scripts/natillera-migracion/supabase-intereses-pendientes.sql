-- ============================================================
-- Natillera — Intereses pendientes de pago (se descuentan en la liquidación)
--
-- Desde Control de pagos → Préstamos (columna IP) se registra el interés que
-- un socio quedó debiendo en un mes. Mientras esté "pendiente", la
-- liquidación se lo descuenta (columna nueva deducc_intereses_pendientes,
-- restada del neto). Cuando lo pague se marca "pagado" y deja de descontarse.
--
-- Incluye también todo lo de supabase-utilidades.sql (rifa polla y multas
-- pagadas como utilidad), así que basta con correr este archivo.
-- Se puede correr más de una vez.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.intereses_pendientes (
  id          bigserial PRIMARY KEY,
  socio_id    bigint NOT NULL REFERENCES public.socios(id) ON DELETE CASCADE,
  prestamo_id bigint REFERENCES public.prestamos(id) ON DELETE SET NULL,
  periodo_id  bigint NOT NULL REFERENCES public.periodos(id),
  valor       bigint NOT NULL CHECK (valor > 0),
  fecha       date   NOT NULL DEFAULT current_date,
  notas       text,
  estado      text   NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagado')),
  pagado_en   date,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  creado_por  uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS intereses_pendientes_socio_idx ON public.intereses_pendientes (socio_id, estado);

ALTER TABLE public.intereses_pendientes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS intereses_pendientes_select ON public.intereses_pendientes;
DROP POLICY IF EXISTS intereses_pendientes_insert ON public.intereses_pendientes;
DROP POLICY IF EXISTS intereses_pendientes_update ON public.intereses_pendientes;
DROP POLICY IF EXISTS intereses_pendientes_delete ON public.intereses_pendientes;
-- Lectura como transacciones (para que la liquidación del socio lo descuente);
-- escritura solo la administración.
CREATE POLICY intereses_pendientes_select ON public.intereses_pendientes
  FOR SELECT TO authenticated USING (public.natillera_es_usuario());
CREATE POLICY intereses_pendientes_insert ON public.intereses_pendientes
  FOR INSERT TO authenticated WITH CHECK (public.natillera_puede_escribir());
CREATE POLICY intereses_pendientes_update ON public.intereses_pendientes
  FOR UPDATE TO authenticated USING (public.natillera_puede_escribir()) WITH CHECK (public.natillera_puede_escribir());
CREATE POLICY intereses_pendientes_delete ON public.intereses_pendientes
  FOR DELETE TO authenticated USING (public.natillera_puede_escribir());

REVOKE ALL ON public.intereses_pendientes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.intereses_pendientes TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.intereses_pendientes_id_seq TO authenticated;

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
         - (prestamo_propio + prestamo_referidos) - deducc_multas - deducc_intereses_pendientes AS neto_a_recibir,
       prestamo_referidos AS deducc_prestamo_referidos,
       utilidad_rifa_polla,
       participacion_ahorro,
       rifa_polla_recaudado,
       rifa_polla_premios,
       utilidad_multas,
       multas_pagadas_total,
       deducc_intereses_pendientes
  FROM con_utilidad;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: tabla con RLS y 4 políticas; la liquidación con la columna nueva.
SELECT c.relrowsecurity AS rls_activo,
       (SELECT count(*) FROM pg_policies p WHERE p.tablename = 'intereses_pendientes') AS politicas,
       (SELECT count(*) FROM information_schema.columns
         WHERE table_name = 'vw_liquidacion_anual' AND column_name = 'deducc_intereses_pendientes') AS columna_liquidacion
  FROM pg_class c WHERE c.relname = 'intereses_pendientes';
