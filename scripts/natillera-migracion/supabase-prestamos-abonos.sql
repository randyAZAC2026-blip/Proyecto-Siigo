-- ============================================================
-- Natillera — Abonos a préstamos: el más antiguo primero
--
-- 1. natillera_aplicar_pago_prestamo: regla única para abonos e intereses.
--    · Abono: va al préstamo más antiguo con saldo (desembolsado en o antes
--      de la fecha del pago); si pasa de su saldo, lo que sobra sigue al
--      siguiente. Solo da error si pasa de TODO lo que debe el socio.
--    · Intereses: al préstamo más antiguo con saldo (o al del mismo pago).
--    · Se puede indicar el préstamo a mano (prestamo_id).
-- 2. Banco (natillera_conciliar_extracto) y los pagos sin banco
--    (natillera_pago_prestamo) usan esa regla.
-- 3. Tasa: 5% mensual para socios, 10% para referidos (configuración).
-- 4. Reasigna, en orden de fecha y con la misma regla, los abonos a capital de
--    los socios con varios préstamos (había abonos en préstamos que aún no
--    existían y préstamos con saldo negativo). Nilson Garavito no se toca.
-- 5. Recalcula saldo y estado (activo/pagado) de cada préstamo desde sus
--    abonos (menos los de Nilson).
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

BEGIN;

-- 1 · Regla única para aplicar un abono o unos intereses ----------
CREATE OR REPLACE FUNCTION public.natillera_aplicar_pago_prestamo(
  p_socio_id bigint, p_concepto text, p_valor bigint, p_fecha date, p_tx_id bigint, p_prestamo_id bigint DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_nombre text;
  v_prest  public.prestamos%ROWTYPE;
  v_total  bigint;
  v_resto  bigint := p_valor;
  v_parte  bigint;
  v_ultimo bigint;
  v_fecha  date := COALESCE(p_fecha, current_date);
BEGIN
  SELECT nombre INTO v_nombre FROM public.socios WHERE id = p_socio_id;
  IF p_prestamo_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.prestamos WHERE id = p_prestamo_id AND socio_id = p_socio_id) THEN
    RAISE EXCEPTION 'El préstamo #% no es de %', p_prestamo_id, v_nombre;
  END IF;

  IF p_concepto = 'INTERESES_PRESTAMO' THEN
    SELECT * INTO v_prest FROM public.prestamos
     WHERE socio_id = p_socio_id
       AND (id = p_prestamo_id OR (p_prestamo_id IS NULL AND estado = 'activo'))
     ORDER BY (id = p_prestamo_id) DESC NULLS LAST,
              (saldo_pendiente > 0) DESC,
              (fecha_desembolso <= v_fecha) DESC,
              fecha_desembolso, id
     LIMIT 1 FOR UPDATE;
    IF v_prest.id IS NULL THEN
      RAISE EXCEPTION '% no tiene un préstamo activo al cual aplicar los intereses: regístralo en Préstamos o cambia el concepto', v_nombre;
    END IF;
    INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
    VALUES (v_prest.id, p_tx_id, p_socio_id, p_valor, p_valor, 0, v_fecha);
    RETURN v_prest.id;
  END IF;

  IF p_concepto <> 'ABONO_PRESTAMO' THEN
    RAISE EXCEPTION 'Solo abonos o intereses de préstamo';
  END IF;

  -- Abono: el préstamo elegido primero; luego el más antiguo con saldo.
  SELECT COALESCE(sum(saldo_pendiente), 0) INTO v_total
    FROM public.prestamos
   WHERE socio_id = p_socio_id AND estado = 'activo' AND saldo_pendiente > 0
     AND (fecha_desembolso <= v_fecha OR id = p_prestamo_id);
  IF v_total = 0 THEN
    RAISE EXCEPTION '% no tiene un préstamo activo al cual aplicar el abono: regístralo en Préstamos o cambia el concepto', v_nombre;
  END IF;
  IF p_valor > v_total THEN
    RAISE EXCEPTION 'El abono ($%) es mayor que lo que debe % en préstamos ($%)',
      replace(to_char(p_valor, 'FM999G999G999'), ',', '.'), v_nombre,
      replace(to_char(v_total, 'FM999G999G999'), ',', '.');
  END IF;

  FOR v_prest IN
    SELECT * FROM public.prestamos
     WHERE socio_id = p_socio_id AND estado = 'activo' AND saldo_pendiente > 0
       AND (fecha_desembolso <= v_fecha OR id = p_prestamo_id)
     ORDER BY (id = p_prestamo_id) DESC NULLS LAST, fecha_desembolso, id
     FOR UPDATE
  LOOP
    v_parte := least(v_resto, v_prest.saldo_pendiente);
    INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
    VALUES (v_prest.id, p_tx_id, p_socio_id, v_parte, 0, v_parte, v_fecha);
    UPDATE public.prestamos
       SET saldo_pendiente = saldo_pendiente - v_parte,
           estado = CASE WHEN saldo_pendiente - v_parte <= 0 THEN 'pagado' ELSE estado END
     WHERE id = v_prest.id;
    v_ultimo := v_prest.id;
    v_resto := v_resto - v_parte;
    EXIT WHEN v_resto = 0;
  END LOOP;
  RETURN v_ultimo;
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_aplicar_pago_prestamo(bigint, text, bigint, date, bigint, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_aplicar_pago_prestamo(bigint, text, bigint, date, bigint, bigint) TO authenticated;

-- 2a · Banco ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.natillera_conciliar_extracto(p_extracto_id bigint, p_lineas jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_b          public.movimientos_banco%ROWTYPE;
  v_l          jsonb;
  v_i          int := 0;
  v_tipo       text;
  v_tipo_l     text;
  v_valor      bigint;
  v_ya         bigint;
  v_neto       bigint := 0;
  v_mismo      int := 0;
  v_usado      bigint;
  v_t          record;
  v_tx_id      bigint;
  v_socio      bigint;
  v_concepto   text;
  v_fecha      date;
  v_base       bigint;
  v_creadas    jsonb := '[]'::jsonb;
  v_vinc       int := 0;
  v_socios     bigint[];
  v_estado     text;
  v_prest_nuevo bigint;
  v_prest_socio bigint;
  v_pref       bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para conciliar' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_lineas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lineas) = 0 THEN
    RAISE EXCEPTION 'Debe haber al menos una línea';
  END IF;

  SELECT * INTO v_b FROM public.movimientos_banco WHERE id = p_extracto_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movimiento bancario % no encontrado', p_extracto_id;
  END IF;
  IF v_b.monto = 0 THEN
    RAISE EXCEPTION 'El movimiento tiene monto cero';
  END IF;
  v_tipo := CASE WHEN v_b.monto > 0 THEN 'ingreso' ELSE 'egreso' END;

  SELECT COALESCE(valor_conciliado, 0) INTO v_ya FROM public.vw_extracto_estado WHERE id = p_extracto_id;
  v_base := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;

  FOR v_l IN
    SELECT e FROM jsonb_array_elements(p_lineas) WITH ORDINALITY AS x(e, ord)
     ORDER BY (upper(COALESCE(e->>'concepto', '')) = 'PRESTAMO') DESC, ord
  LOOP
    v_i := v_i + 1;
    IF NOT pg_input_is_valid(COALESCE(v_l->>'valor', ''), 'bigint') OR (v_l->>'valor')::bigint <= 0 THEN
      RAISE EXCEPTION 'Línea %: el valor debe ser un entero mayor a cero', v_i;
    END IF;
    v_valor := (v_l->>'valor')::bigint;

    IF v_l ? 'transaccion_id' THEN
      SELECT id, tipo, valor INTO v_t FROM public.transacciones
       WHERE id = (v_l->>'transaccion_id')::bigint FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Línea %: la transacción % no existe', v_i, v_l->>'transaccion_id';
      END IF;
      IF EXISTS (SELECT 1 FROM public.conciliaciones WHERE extracto_id = p_extracto_id AND transaccion_id = v_t.id) THEN
        RAISE EXCEPTION 'Línea %: la transacción % ya está unida a este movimiento', v_i, v_t.id;
      END IF;
      SELECT COALESCE(sum(valor), 0) INTO v_usado FROM public.conciliaciones WHERE transaccion_id = v_t.id;
      IF v_usado + v_valor > v_t.valor THEN
        RAISE EXCEPTION 'Línea %: la transacción % vale % y ya tiene % conciliado', v_i, v_t.id, v_t.valor, v_usado;
      END IF;
      v_tipo_l := v_t.tipo;
      INSERT INTO public.conciliaciones (extracto_id, transaccion_id, valor) VALUES (p_extracto_id, v_t.id, v_valor);
      v_vinc := v_vinc + 1;
    ELSE
      v_concepto := upper(NULLIF(btrim(v_l->>'concepto'), ''));
      IF v_concepto IS NULL THEN
        RAISE EXCEPTION 'Línea %: falta el concepto', v_i;
      END IF;
      -- Préstamos entregados y premios pagados salen de la natillera.
      v_tipo_l := CASE WHEN v_concepto IN ('PRESTAMO', 'PREMIO') THEN 'egreso' ELSE 'ingreso' END;
      v_socio := COALESCE(NULLIF(v_l->>'socio_id', '')::bigint, v_b.socio_id);
      IF v_socio IS NULL THEN
        RAISE EXCEPTION 'Línea %: falta el socio', v_i;
      END IF;
      v_fecha := COALESCE(NULLIF(v_l->>'fecha_pago', '')::date, v_b.fecha);

      INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
      VALUES (v_socio, NULLIF(v_l->>'periodo_id', '')::bigint, v_concepto, v_tipo_l, v_valor, v_fecha,
              NULLIF(btrim(v_l->>'notas'), ''), v_base - v_i)
      RETURNING id INTO v_tx_id;

      IF v_concepto = 'PRESTAMO' THEN
        INSERT INTO public.prestamos (socio_id, transaccion_id, monto_prestado, saldo_pendiente, fecha_desembolso, estado)
        VALUES (v_socio, v_tx_id, v_valor, v_valor, v_fecha, 'activo')
        RETURNING id INTO v_prest_nuevo;
        v_prest_socio := v_socio;
      ELSIF v_concepto IN ('INTERESES_PRESTAMO', 'ABONO_PRESTAMO') THEN
        -- Préstamo elegido a mano; si no, los intereses van al préstamo de este
        -- mismo pago (nuevo o recién abonado) y el abono, al más antiguo.
        v_pref := NULLIF(v_l->>'prestamo_id', '')::bigint;
        IF v_pref IS NULL AND v_concepto = 'INTERESES_PRESTAMO' AND v_prest_socio = v_socio THEN
          v_pref := v_prest_nuevo;
        END IF;
        v_prest_nuevo := public.natillera_aplicar_pago_prestamo(v_socio, v_concepto, v_valor, v_fecha, v_tx_id, v_pref);
        v_prest_socio := v_socio;
      END IF;

      INSERT INTO public.conciliaciones (extracto_id, transaccion_id, valor) VALUES (p_extracto_id, v_tx_id, v_valor);
      v_creadas := v_creadas || jsonb_build_object(
        'id', v_tx_id, 'socio_id', v_socio, 'concepto', v_concepto, 'tipo', v_tipo_l, 'valor', v_valor);
    END IF;

    IF v_tipo_l = v_tipo THEN
      v_neto := v_neto + v_valor;
      v_mismo := v_mismo + 1;
    ELSE
      v_neto := v_neto - v_valor;
    END IF;
  END LOOP;

  IF v_mismo = 0 THEN
    RAISE EXCEPTION 'Debe haber al menos un concepto que % (el movimiento es un %)',
      CASE WHEN v_tipo = 'ingreso' THEN 'entre' ELSE 'salga' END, v_tipo;
  END IF;
  IF v_neto <= 0 THEN
    RAISE EXCEPTION 'El neto del desglose (%) debe ser mayor a cero', v_neto;
  END IF;
  IF v_ya + v_neto > abs(v_b.monto) THEN
    RAISE EXCEPTION 'El neto conciliado (%) supera el valor del movimiento (%)', v_ya + v_neto, abs(v_b.monto);
  END IF;

  IF v_b.socio_id IS NULL THEN
    SELECT array_agg(DISTINCT t.socio_id) INTO v_socios
      FROM public.conciliaciones c JOIN public.transacciones t ON t.id = c.transaccion_id
     WHERE c.extracto_id = p_extracto_id;
    IF cardinality(v_socios) = 1 THEN
      UPDATE public.movimientos_banco
         SET socio_id = v_socios[1], asociado_manual = true, asociado_manual_fecha = now()
       WHERE id = p_extracto_id;
    END IF;
  END IF;

  SELECT estado INTO v_estado FROM public.vw_extracto_estado WHERE id = p_extracto_id;

  RETURN jsonb_build_object(
    'ok', true,
    'extracto_id', p_extracto_id,
    'creadas', v_creadas,
    'vinculadas', v_vinc,
    'valor_conciliado', v_ya + v_neto,
    'valor_pendiente', abs(v_b.monto) - (v_ya + v_neto),
    'estado', v_estado
  );
END;
$function$;

-- 2b · Pagos de préstamo sin banco (Control de pagos) ---------------
DROP FUNCTION IF EXISTS public.natillera_pago_prestamo(bigint, text, bigint, date, bigint, text);
CREATE OR REPLACE FUNCTION public.natillera_pago_prestamo(
  p_socio_id bigint, p_concepto text, p_valor bigint, p_fecha date, p_periodo_id bigint, p_notas text,
  p_prestamo_id bigint DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tx    bigint;
  v_prest bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para registrar pagos' USING ERRCODE = '42501';
  END IF;
  IF p_concepto NOT IN ('ABONO_PRESTAMO', 'INTERESES_PRESTAMO') THEN
    RAISE EXCEPTION 'Solo abonos o intereses de préstamo';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'El valor debe ser mayor que cero';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.socios WHERE id = p_socio_id) THEN
    RAISE EXCEPTION 'El socio no existe';
  END IF;

  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (p_socio_id, p_periodo_id, p_concepto, 'ingreso', p_valor, COALESCE(p_fecha, current_date),
          NULLIF(btrim(p_notas), ''), -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint)
  RETURNING id INTO v_tx;

  v_prest := public.natillera_aplicar_pago_prestamo(p_socio_id, p_concepto, p_valor, COALESCE(p_fecha, current_date), v_tx, p_prestamo_id);

  RETURN jsonb_build_object('id', v_tx, 'socio_id', p_socio_id, 'concepto', p_concepto,
                            'tipo', 'ingreso', 'valor', p_valor, 'prestamo_id', v_prest);
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_pago_prestamo(bigint, text, bigint, date, bigint, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_pago_prestamo(bigint, text, bigint, date, bigint, text, bigint) TO authenticated;

-- 3 · Tasa: 5% socios, 10% referidos (según configuración) -----------
UPDATE public.prestamos p
   SET tasa_interes = (SELECT valor::numeric FROM public.configuracion_natillera
                        WHERE clave = CASE WHEN s.tipo = 'referido' THEN 'tasa_prestamo_referidos' ELSE 'tasa_prestamo_socios' END)
  FROM public.socios s
 WHERE s.id = p.socio_id
   AND p.tasa_interes IS DISTINCT FROM (SELECT valor::numeric FROM public.configuracion_natillera
                        WHERE clave = CASE WHEN s.tipo = 'referido' THEN 'tasa_prestamo_referidos' ELSE 'tasa_prestamo_socios' END);

-- 4 · Reasignar abonos a capital: más antiguo primero, en orden de fecha ----
CREATE TEMP TABLE _cap (prestamo_id bigint PRIMARY KEY, fecha date, monto bigint, asignado bigint) ON COMMIT DROP;
CREATE TEMP TABLE _sobrante (socio_id bigint, abono_id bigint, valor bigint) ON COMMIT DROP;
CREATE TEMP TABLE _antes ON COMMIT DROP AS
  SELECT p.id AS prestamo_id, p.socio_id, p.monto_prestado - COALESCE(sum(a.capital_pagado), 0) AS saldo
    FROM public.prestamos p LEFT JOIN public.abonos_prestamos a ON a.prestamo_id = p.id
   GROUP BY p.id;

DO $$
DECLARE
  v_s     bigint;
  r       record;
  c       record;
  v_resto bigint;
  v_parte bigint;
  v_prim  boolean;
  v_dest  bigint;
BEGIN
  FOR v_s IN
    SELECT socio_id FROM public.prestamos GROUP BY socio_id HAVING count(*) > 1 AND socio_id <> 14
  LOOP
    DELETE FROM _cap;
    INSERT INTO _cap SELECT id, fecha_desembolso, monto_prestado, 0 FROM public.prestamos WHERE socio_id = v_s;

    FOR r IN
      SELECT a.* FROM public.abonos_prestamos a
       WHERE a.prestamo_id IN (SELECT prestamo_id FROM _cap) AND a.capital_pagado > 0
       ORDER BY a.fecha_abono, a.id
    LOOP
      v_resto := r.capital_pagado;
      v_prim := true;
      FOR c IN SELECT * FROM _cap WHERE fecha <= r.fecha_abono AND asignado < monto ORDER BY fecha, prestamo_id LOOP
        v_parte := least(v_resto, c.monto - c.asignado);
        IF v_prim THEN
          UPDATE public.abonos_prestamos SET prestamo_id = c.prestamo_id, capital_pagado = v_parte, monto_abono = v_parte WHERE id = r.id;
          v_prim := false;
        ELSE
          INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
          VALUES (c.prestamo_id, r.transaccion_id, r.socio_id, v_parte, 0, v_parte, r.fecha_abono);
        END IF;
        UPDATE _cap SET asignado = asignado + v_parte WHERE prestamo_id = c.prestamo_id;
        v_resto := v_resto - v_parte;
        EXIT WHEN v_resto = 0;
      END LOOP;

      IF v_resto > 0 THEN
        -- Pagó más de lo que debía en ese momento: el sobrante queda en el
        -- último préstamo vigente (o en el primero, si aún no había ninguno).
        SELECT prestamo_id INTO v_dest FROM _cap WHERE fecha <= r.fecha_abono ORDER BY fecha DESC, prestamo_id DESC LIMIT 1;
        IF v_dest IS NULL THEN
          SELECT prestamo_id INTO v_dest FROM _cap ORDER BY fecha, prestamo_id LIMIT 1;
        END IF;
        IF v_prim THEN
          UPDATE public.abonos_prestamos SET prestamo_id = v_dest, capital_pagado = v_resto, monto_abono = v_resto WHERE id = r.id;
        ELSE
          INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono, intereses_pagados, capital_pagado, fecha_abono)
          VALUES (v_dest, r.transaccion_id, r.socio_id, v_resto, 0, v_resto, r.fecha_abono);
        END IF;
        UPDATE _cap SET asignado = asignado + v_resto WHERE prestamo_id = v_dest;
        INSERT INTO _sobrante VALUES (v_s, r.id, v_resto);
      END IF;
    END LOOP;

    -- Intereses registrados en un préstamo que aún no existía: al más antiguo
    -- vigente en esa fecha que siga con saldo (o al último vigente).
    UPDATE public.abonos_prestamos a
       SET prestamo_id = COALESCE(
             (SELECT prestamo_id FROM _cap WHERE fecha <= a.fecha_abono AND asignado < monto ORDER BY fecha, prestamo_id LIMIT 1),
             (SELECT prestamo_id FROM _cap WHERE fecha <= a.fecha_abono ORDER BY fecha DESC, prestamo_id DESC LIMIT 1),
             a.prestamo_id)
     WHERE a.prestamo_id IN (SELECT prestamo_id FROM _cap)
       AND a.intereses_pagados > 0
       AND a.fecha_abono < (SELECT fecha FROM _cap WHERE prestamo_id = a.prestamo_id);
  END LOOP;
END $$;

-- 5 · Saldo y estado desde los abonos (Nilson no se toca) ----------
UPDATE public.prestamos p
   SET saldo_pendiente = greatest(0, p.monto_prestado - x.cap),  -- si pagó de más, queda en 0
       estado = CASE WHEN p.monto_prestado - x.cap <= 0 THEN 'pagado' ELSE 'activo' END
  FROM (SELECT p2.id, COALESCE(sum(a.capital_pagado), 0) AS cap
          FROM public.prestamos p2 LEFT JOIN public.abonos_prestamos a ON a.prestamo_id = p2.id
         GROUP BY p2.id) x
 WHERE x.id = p.id AND p.socio_id <> 14
   AND (p.saldo_pendiente IS DISTINCT FROM greatest(0, p.monto_prestado - x.cap)
        OR p.estado IS DISTINCT FROM CASE WHEN p.monto_prestado - x.cap <= 0 THEN 'pagado' ELSE 'activo' END);

-- Constancia por socio cuyo saldo de préstamos cambió.
INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
SELECT d.socio_id, NULL, 'ingreso', 'CORRECCION_PRESTAMO', 0, current_date,
       jsonb_build_object('motivo', 'reasignar_abonos_mas_antiguo_primero', 'prestamos', d.detalle, 'fecha_correccion', now())
  FROM (SELECT b.socio_id,
               jsonb_agg(jsonb_build_object('prestamo', b.prestamo_id, 'saldo_antes', b.saldo, 'saldo_despues', p.saldo_pendiente)) AS detalle
          FROM _antes b JOIN public.prestamos p ON p.id = b.prestamo_id
         WHERE b.saldo IS DISTINCT FROM p.monto_prestado - (SELECT COALESCE(sum(capital_pagado), 0) FROM public.abonos_prestamos WHERE prestamo_id = p.id)
         GROUP BY b.socio_id) d;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: préstamos de Mateo (#60 pagado, #140 con $750.000).
SELECT p.id, p.monto_prestado, p.saldo_pendiente, p.estado, p.fecha_desembolso, p.tasa_interes
  FROM public.prestamos p WHERE p.socio_id = 21 ORDER BY p.id;
