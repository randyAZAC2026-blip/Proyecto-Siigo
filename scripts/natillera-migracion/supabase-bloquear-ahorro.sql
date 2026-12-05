-- ============================================================
-- Natillera — Bloquear ahorros (no suman en ninguna parte)
--
-- Un pago de ahorro bloqueado sigue existiendo (y unido al banco), pero no
-- suma en el ahorro del socio, el total aportado, la liquidación, el panel ni
-- Control de pagos. Se bloquea/desbloquea desde Control de pagos: un pago o
-- todo el ahorro de un socio (p. ej. los que se retiraron).
--
-- 1. Columna transacciones.bloqueado
-- 2. natillera_bloquear_ahorro(socio, ids | null, bloquear)
-- 3. Vistas que suman transacciones: ignoran las bloqueadas
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

-- 1 · Columna ------------------------------------------------
ALTER TABLE public.transacciones ADD COLUMN IF NOT EXISTS bloqueado boolean NOT NULL DEFAULT false;

-- 2 · Bloquear / desbloquear ---------------------------------
CREATE OR REPLACE FUNCTION public.natillera_bloquear_ahorro(p_socio_id bigint, p_ids bigint[], p_bloquear boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_ids   bigint[];
  v_valor bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para bloquear ahorros' USING ERRCODE = '42501';
  END IF;
  IF p_bloquear IS NULL THEN
    RAISE EXCEPTION 'Indica si se bloquea o se desbloquea';
  END IF;
  IF p_ids IS NOT NULL AND EXISTS (
       SELECT 1 FROM unnest(p_ids) i
        WHERE NOT EXISTS (SELECT 1 FROM public.transacciones t
                           WHERE t.id = i AND t.socio_id = p_socio_id AND t.concepto = 'AHORRO')) THEN
    RAISE EXCEPTION 'Solo se pueden bloquear pagos de ahorro de este socio';
  END IF;

  WITH cambio AS (
    UPDATE public.transacciones t
       SET bloqueado = p_bloquear
     WHERE t.socio_id = p_socio_id
       AND t.concepto = 'AHORRO'
       AND t.bloqueado IS DISTINCT FROM p_bloquear
       AND (p_ids IS NULL OR t.id = ANY (p_ids))
    RETURNING t.id, t.valor
  )
  SELECT COALESCE(array_agg(id ORDER BY id), '{}'), COALESCE(sum(valor), 0) INTO v_ids, v_valor FROM cambio;

  IF cardinality(v_ids) > 0 THEN
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (p_socio_id, CASE WHEN cardinality(v_ids) = 1 THEN v_ids[1] END, 'ingreso',
            CASE WHEN p_bloquear THEN 'BLOQUEO_AHORRO' ELSE 'DESBLOQUEO_AHORRO' END, 0, current_date,
            jsonb_build_object('motivo', 'control_pagos', 'transacciones', to_jsonb(v_ids),
                               'valor', v_valor, 'todo_el_socio', p_ids IS NULL, 'fecha_cambio', now()));
  END IF;

  RETURN jsonb_build_object('ok', true, 'cambiados', cardinality(v_ids), 'valor', v_valor);
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_bloquear_ahorro(bigint, bigint[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_bloquear_ahorro(bigint, bigint[], boolean) TO authenticated;

-- 3 · Vistas: las transacciones bloqueadas no suman ---------------

CREATE OR REPLACE VIEW public.vw_matriz_ahorro WITH (security_invoker = true) AS
 SELECT s.id AS socio_id,
    s.nombre,
    p.nombre AS periodo,
    p.orden AS orden_periodo,
    COALESCE(sum(t.valor), 0::numeric) AS valor
   FROM socios s
     CROSS JOIN periodos p
     LEFT JOIN transacciones t ON t.socio_id = s.id AND t.periodo_id = p.id AND t.concepto = 'AHORRO'::text AND NOT t.bloqueado
  WHERE s.tipo = 'persona'::text
  GROUP BY s.id, p.id;

CREATE OR REPLACE VIEW public.vw_panel_ahorro_periodo WITH (security_invoker = true) AS
 SELECT p.id,
    p.nombre,
    p.orden,
    p.fecha_corte_ahorro,
    COALESCE(sum(t.valor), 0::numeric)::bigint AS ahorro,
    count(DISTINCT t.socio_id)::integer AS socios_pagaron
   FROM periodos p
     LEFT JOIN transacciones t ON t.periodo_id = p.id AND t.concepto = 'AHORRO'::text AND NOT t.bloqueado
  GROUP BY p.id, p.nombre, p.orden, p.fecha_corte_ahorro;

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
          WHERE p.socio_id = s.id AND p.estado = 'activo'::text), 0::numeric) AS saldo_prestamos,
    COALESCE(( SELECT sum(p.monto_prestado::numeric - (( SELECT COALESCE(sum(a.capital_pagado), 0::numeric) AS "coalesce"
                   FROM abonos_prestamos a
                  WHERE a.prestamo_id = p.id))) AS sum
           FROM prestamos p
          WHERE p.responsable_socio_id = s.id AND p.socio_id <> s.id AND p.estado = 'activo'::text), 0::numeric) AS saldo_referidos
   FROM socios s
     LEFT JOIN transacciones t ON t.socio_id = s.id AND NOT t.bloqueado
  GROUP BY s.id;

CREATE OR REPLACE VIEW public.vw_liquidacion_anual WITH (security_invoker = true) AS
 WITH saldos AS (
         SELECT p.socio_id,
            p.responsable_socio_id,
            p.monto_prestado::numeric - COALESCE(( SELECT sum(a.capital_pagado) AS sum
                   FROM abonos_prestamos a
                  WHERE a.prestamo_id = p.id), 0::numeric) AS saldo
           FROM prestamos p
          WHERE p.estado = 'activo'::text
        ), base AS (
         SELECT s.id,
            s.nombre,
            s.cuota_sostenimiento,
            COALESCE(sum(CASE WHEN t.concepto = 'AHORRO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS ahorro,
            COALESCE(sum(CASE WHEN t.concepto = 'ACTIVIDADES'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS actividades,
            COALESCE(sum(CASE WHEN t.concepto = 'RIFA_CHANCE'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS rifa_chance,
            COALESCE(sum(CASE WHEN t.concepto = 'INTERESES_PRESTAMO'::text THEN t.valor ELSE NULL::bigint END), 0::numeric) AS intereses_pagados,
            COALESCE(sum(CASE WHEN t.concepto = ANY (ARRAY['AHORRO'::text, 'ACTIVIDADES'::text, 'RIFA_CHANCE'::text, 'INTERESES_PRESTAMO'::text]) THEN t.valor ELSE NULL::bigint END), 0::numeric) AS total_aportes,
            COALESCE(( SELECT sum(x.saldo) AS sum
                   FROM saldos x
                  WHERE x.socio_id = s.id), 0::numeric) AS prestamo_propio,
            COALESCE(( SELECT sum(x.saldo) AS sum
                   FROM saldos x
                  WHERE x.responsable_socio_id = s.id AND x.socio_id <> s.id), 0::numeric) AS prestamo_referidos,
            COALESCE(( SELECT sum(m.valor) AS sum
                   FROM multas m
                  WHERE m.socio_id = s.id AND m.estado = 'pendiente'::text), 0::numeric) AS deducc_multas
           FROM socios s
             LEFT JOIN transacciones t ON t.socio_id = s.id AND NOT t.bloqueado
          WHERE s.tipo = 'persona'::text
          GROUP BY s.id
        )
 SELECT id,
    nombre,
    cuota_sostenimiento,
    ahorro,
    actividades,
    rifa_chance,
    intereses_pagados,
    total_aportes,
    prestamo_propio + prestamo_referidos AS deducc_prestamo,
    deducc_multas,
    0 AS deducc_mora_intereses,
    0 AS deducc_mora_ahorro,
    total_aportes - (prestamo_propio + prestamo_referidos) - deducc_multas AS neto_a_recibir,
    prestamo_referidos AS deducc_prestamo_referidos
   FROM base;

CREATE OR REPLACE VIEW public.vw_panel_financiero WITH (security_invoker = true) AS
 WITH t AS (
         SELECT COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'AHORRO'::text), 0::numeric)::bigint AS ahorro,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'ACTIVIDADES'::text), 0::numeric)::bigint AS actividades,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'RIFA_CHANCE'::text), 0::numeric)::bigint AS rifa,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'INTERESES_PRESTAMO'::text), 0::numeric)::bigint AS intereses,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'MULTA'::text), 0::numeric)::bigint AS multas,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'PRESTAMO'::text), 0::numeric)::bigint AS prestamos_desembolsados,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'ABONO_PRESTAMO'::text), 0::numeric)::bigint AS abonos_prestamos,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.tipo = 'ingreso'::text), 0::numeric)::bigint AS ingresos,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.tipo = 'egreso'::text), 0::numeric)::bigint AS egresos,
            count(*)::integer AS n_transacciones,
            max(transacciones.fecha_pago) AS ultimo_pago,
            COALESCE(sum(transacciones.valor) FILTER (WHERE transacciones.concepto = 'PREMIO'::text), 0::numeric)::bigint AS premios
           FROM transacciones
          WHERE NOT transacciones.bloqueado
        ), s AS (
         SELECT count(*) FILTER (WHERE socios.tipo = 'persona'::text AND socios.estado = 'activo'::text)::integer AS socios_activos,
            count(*) FILTER (WHERE socios.tipo = 'cuenta_admin'::text)::integer AS cuentas_admin
           FROM socios
        ), b AS (
         SELECT movimientos_banco.saldo_cuenta AS saldo_banco,
            movimientos_banco.fecha AS fecha_saldo_banco
           FROM movimientos_banco
          WHERE movimientos_banco.banco = 'Bancolombia'::text AND movimientos_banco.saldo_cuenta IS NOT NULL AND movimientos_banco.fecha IS NOT NULL
          ORDER BY movimientos_banco.fecha DESC, movimientos_banco.id DESC
         LIMIT 1
        )
 SELECT s.socios_activos,
    s.cuentas_admin,
    t.ahorro,
    t.actividades,
    t.rifa,
    t.intereses,
    t.multas,
    t.prestamos_desembolsados,
    t.abonos_prestamos,
    t.ingresos,
    t.egresos,
    t.n_transacciones,
    t.ultimo_pago,
    t.prestamos_desembolsados - t.abonos_prestamos AS cartera,
    t.ingresos - t.egresos AS caja_libros,
    t.intereses + t.multas + t.rifa - t.premios AS rendimientos,
    b.saldo_banco,
    b.fecha_saldo_banco,
    t.premios
   FROM t
     CROSS JOIN s
     LEFT JOIN b ON true;

CREATE OR REPLACE VIEW public.vw_totales_globales WITH (security_invoker = true) AS
 SELECT concepto,
    tipo,
    count(*) AS n_transacciones,
    sum(valor) AS total,
    min(fecha_pago) AS primera_fecha,
    max(fecha_pago) AS ultima_fecha
   FROM transacciones
  WHERE NOT bloqueado
  GROUP BY concepto, tipo;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: debe decir "bloqueado" (columna creada) y 0 bloqueados al inicio.
SELECT 'bloqueado' AS columna, count(*) FILTER (WHERE bloqueado) AS pagos_bloqueados FROM public.transacciones;
