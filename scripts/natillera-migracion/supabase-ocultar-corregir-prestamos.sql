-- ============================================================
-- Natillera — Ocultar préstamos y corregir el monto de un préstamo
--
-- 1) Columna prestamos.oculto: un préstamo oculto no se ve ni se cuenta en
--    Préstamos, Control de pagos, Estado de cuenta, saldos de socios ni
--    Liquidación (Banco y Panel no cambian: esa plata sí salió del banco).
--    Se esconden todos los de Randy Hernandez (94) y Ana Karina Hernandez
--    (1000): siguen en la base, solo dejan de verse. Para volver a
--    mostrarlos: Préstamos → "Préstamos escondidos" → "Mostrar préstamos", o
--      UPDATE prestamos SET oculto = false WHERE socio_id IN (94, 1000);
-- 2) natillera_corregir_monto_prestamo(prestamo, monto, motivo): corrige el
--    valor de un préstamo que no está unido al banco; recalcula saldo y
--    estado, ajusta su transacción y deja constancia (CORRECCION_PRESTAMO).
--
-- Incluye supabase-deuda-actividades.sql (y todo lo anterior de la
-- liquidación): basta con correr este archivo. Se puede correr más de una vez.
-- ============================================================

BEGIN;

ALTER TABLE public.prestamos ADD COLUMN IF NOT EXISTS oculto boolean NOT NULL DEFAULT false;

UPDATE public.prestamos SET oculto = true WHERE socio_id IN (94, 1000) AND NOT oculto;

CREATE OR REPLACE VIEW public.vw_saldo_por_socio WITH (security_invoker = true) AS
 SELECT s.id,
    s.nombre,
    s.tipo,
    s.estado,
    s.cuota_sostenimiento,
    COALESCE(sum(CASE WHEN t.concepto = 'AHORRO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS ahorro,
    COALESCE(sum(CASE WHEN t.concepto = 'ACTIVIDADES'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS actividades,
    COALESCE(sum(CASE WHEN t.concepto = 'RIFA_CHANCE'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS rifa_chance,
    COALESCE(sum(CASE WHEN t.concepto = 'INTERESES_PRESTAMO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS intereses_pagados,
    COALESCE(sum(CASE WHEN t.concepto = 'ABONO_PRESTAMO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS abonado_a_prestamos,
    COALESCE(sum(CASE WHEN t.concepto = 'PRESTAMO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS prestamos_recibidos,
    COALESCE(sum(CASE WHEN t.concepto = 'MULTA'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS multas_pagadas,
    COALESCE(sum(CASE WHEN t.tipo = 'ingreso'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS total_aportado,
    COALESCE(( SELECT sum(p.monto_prestado::numeric - (( SELECT COALESCE(sum(a.capital_pagado), 0::numeric) AS "coalesce"
                   FROM abonos_prestamos a
                  WHERE a.prestamo_id = p.id))) AS sum
           FROM prestamos p
          WHERE p.socio_id = s.id AND p.estado = 'activo'::text AND NOT p.oculto), 0::numeric) AS saldo_prestamos,
    COALESCE(( SELECT sum(p.monto_prestado::numeric - (( SELECT COALESCE(sum(a.capital_pagado), 0::numeric) AS "coalesce"
                   FROM abonos_prestamos a
                  WHERE a.prestamo_id = p.id))) AS sum
           FROM prestamos p
          WHERE p.responsable_socio_id = s.id AND p.socio_id <> s.id AND p.estado = 'activo'::text AND NOT p.oculto), 0::numeric) AS saldo_referidos
   FROM socios s
     LEFT JOIN transacciones t ON t.socio_id = s.id AND NOT t.bloqueado
  GROUP BY s.id;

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
       deducc_actividades_pendientes
  FROM con_utilidad;

CREATE OR REPLACE FUNCTION public.natillera_corregir_monto_prestamo(
  p_prestamo_id bigint,
  p_monto bigint,
  p_motivo text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_p       public.prestamos%ROWTYPE;
  v_capital bigint;
  v_banco   int;
  v_saldo   bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para corregir préstamos' USING ERRCODE = '42501';
  END IF;
  IF p_monto IS NULL OR p_monto <= 0 THEN
    RAISE EXCEPTION 'El monto del préstamo debe ser mayor que cero';
  END IF;
  SELECT * INTO v_p FROM public.prestamos WHERE id = p_prestamo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El préstamo #% no existe', p_prestamo_id;
  END IF;
  IF p_monto = v_p.monto_prestado THEN
    RAISE EXCEPTION 'El préstamo #% ya es de ese valor', p_prestamo_id;
  END IF;

  -- Unido al banco: la salida del banco fija el valor; se corrige desde Banco.
  SELECT count(*) INTO v_banco FROM public.conciliaciones WHERE transaccion_id = v_p.transaccion_id;
  IF v_banco > 0 THEN
    RAISE EXCEPTION 'El préstamo #% está unido a una salida del banco: corrígelo desde Banco (Deshacer el desglose y volverlo a hacer).', p_prestamo_id;
  END IF;

  SELECT COALESCE(sum(capital_pagado), 0) INTO v_capital FROM public.abonos_prestamos WHERE prestamo_id = v_p.id;
  IF p_monto < v_capital THEN
    RAISE EXCEPTION 'Ya abonó % a capital: el préstamo no puede quedar por menos.',
      replace(to_char(v_capital, 'FM999G999G999'), ',', '.');
  END IF;
  v_saldo := p_monto - v_capital;

  UPDATE public.prestamos
     SET monto_prestado = p_monto,
         saldo_pendiente = v_saldo,
         estado = CASE WHEN v_saldo = 0 THEN 'pagado' ELSE 'activo' END
   WHERE id = v_p.id;
  IF v_p.transaccion_id IS NOT NULL THEN
    UPDATE public.transacciones SET valor = p_monto WHERE id = v_p.transaccion_id AND concepto = 'PRESTAMO';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (v_p.socio_id, v_p.transaccion_id, 'egreso', 'CORRECCION_PRESTAMO', 0, current_date,
          jsonb_build_object('motivo', COALESCE(NULLIF(btrim(p_motivo), ''), 'valor equivocado'),
                             'prestamo_id', v_p.id, 'monto_antes', v_p.monto_prestado, 'monto_despues', p_monto,
                             'saldo_antes', v_p.saldo_pendiente, 'saldo_despues', v_saldo,
                             'usuario', auth.uid(), 'fecha_correccion', now()));

  RETURN jsonb_build_object('ok', true, 'prestamo_id', v_p.id, 'monto_antes', v_p.monto_prestado,
                            'monto_despues', p_monto, 'saldo', v_saldo);
END;
$function$;

REVOKE ALL ON FUNCTION public.natillera_corregir_monto_prestamo(bigint, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_corregir_monto_prestamo(bigint, bigint, text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: préstamos ocultos por socio.
SELECT s.nombre, count(*) AS prestamos_ocultos, sum(p.saldo_pendiente) AS saldo_oculto
  FROM public.prestamos p JOIN public.socios s ON s.id = p.socio_id
 WHERE p.oculto
 GROUP BY s.nombre;
