-- ============================================================
-- Natillera — Pago de premios de las actividades
--
-- Ejecutar en Supabase → SQL Editor → New query (todo el archivo).
-- Se puede correr más de una vez. No borra datos.
--
-- 1. Concepto PREMIO (salida de dinero, como PRESTAMO).
-- 2. La boleta ganadora guarda el pago de su premio.
-- 3. natillera_conciliar_extracto: PREMIO cuenta como salida.
-- 4. natillera_pagar_premio / natillera_anular_premio. El ganador decide:
--    recibir el premio (banco o efectivo) y/o abonarlo a ahorro, capital o
--    intereses de su préstamo.
-- 5. Vistas: premios pagados por actividad y en el panel.
-- 6. Tipo propio para la rifa polla (rubro aparte de las actividades).
-- ============================================================

BEGIN;

-- 1. Concepto PREMIO -----------------------------------------------------
ALTER TABLE public.transacciones DROP CONSTRAINT IF EXISTS transacciones_concepto_check;
ALTER TABLE public.transacciones ADD CONSTRAINT transacciones_concepto_check
  CHECK (concepto = ANY (ARRAY['AHORRO','ACTIVIDADES','RIFA_CHANCE','PRESTAMO','ABONO_PRESTAMO',
                               'INTERESES_PRESTAMO','MULTA','PREMIO']));

-- 2. Boleta → pago del premio ---------------------------------------------
-- "Pagado" = tiene premio_transaccion_id. Si el pago se borra (deshacer el
-- desglose en Banco o anular), la boleta vuelve sola a "por pagar".
ALTER TABLE public.actividad_boletas ADD COLUMN IF NOT EXISTS premio_valor bigint;
ALTER TABLE public.actividad_boletas ADD COLUMN IF NOT EXISTS premio_transaccion_id bigint;
-- Abonos que el ganador eligió con su premio (ahorro, capital, intereses).
ALTER TABLE public.actividad_boletas ADD COLUMN IF NOT EXISTS premio_aplicaciones bigint[] NOT NULL DEFAULT '{}';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'actividad_boletas_premio_transaccion_id_fkey') THEN
    ALTER TABLE public.actividad_boletas
      ADD CONSTRAINT actividad_boletas_premio_transaccion_id_fkey
      FOREIGN KEY (premio_transaccion_id) REFERENCES public.transacciones(id) ON DELETE SET NULL;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_act_bol_premio_tx
  ON public.actividad_boletas(premio_transaccion_id) WHERE premio_transaccion_id IS NOT NULL;

-- 3. Conciliar: PREMIO es salida -------------------------------------------
-- Copia de la función vigente con dos cambios: PREMIO cuenta como salida y,
-- para abonos e intereses, se prefiere el préstamo activo que tiene saldo.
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
  v_prest      record;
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
        IF v_prest_nuevo IS NOT NULL AND v_prest_socio = v_socio THEN
          SELECT * INTO v_prest FROM public.prestamos WHERE id = v_prest_nuevo FOR UPDATE;
        ELSE
          SELECT * INTO v_prest FROM public.prestamos
           WHERE socio_id = v_socio AND estado = 'activo'
           -- Primero el que tiene saldo: un préstamo en 0 que siga "activo" no debe bloquear el abono.
           ORDER BY (saldo_pendiente > 0) DESC, fecha_desembolso DESC NULLS LAST, id DESC LIMIT 1 FOR UPDATE;
        END IF;
        IF v_prest.id IS NULL THEN
          RAISE EXCEPTION 'Línea %: el socio no tiene un préstamo activo al cual aplicar %', v_i,
            CASE WHEN v_concepto = 'ABONO_PRESTAMO' THEN 'el abono' ELSE 'los intereses' END;
        END IF;
        IF v_concepto = 'ABONO_PRESTAMO' AND v_valor > v_prest.saldo_pendiente THEN
          RAISE EXCEPTION 'Línea %: el abono (%) es mayor que el saldo del préstamo (%)', v_i, v_valor, v_prest.saldo_pendiente;
        END IF;
        INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono,
                                             intereses_pagados, capital_pagado, fecha_abono)
        VALUES (v_prest.id, v_tx_id, v_socio, v_valor,
                CASE WHEN v_concepto = 'INTERESES_PRESTAMO' THEN v_valor ELSE 0 END,
                CASE WHEN v_concepto = 'ABONO_PRESTAMO' THEN v_valor ELSE 0 END,
                v_fecha);
        IF v_concepto = 'ABONO_PRESTAMO' THEN
          UPDATE public.prestamos
             SET saldo_pendiente = saldo_pendiente - v_valor,
                 estado = CASE WHEN saldo_pendiente - v_valor <= 0 THEN 'pagado' ELSE estado END
           WHERE id = v_prest.id;
        END IF;
        -- Las siguientes líneas del socio van al mismo préstamo, aunque este
        -- abono lo haya saldado (abono que salda + intereses en un solo pago).
        v_prest_nuevo := v_prest.id;
        v_prest_socio := v_socio;
        v_prest := NULL;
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

-- 4a. Pagar el premio de una boleta ganadora --------------------------------
-- El ganador decide: recibir el premio (salida del banco o efectivo) y/o
-- abonarlo a su ahorro, a capital de su préstamo o a intereses.
--   p_aplicar: [{"concepto": "AHORRO" | "ABONO_PRESTAMO" | "INTERESES_PRESTAMO", "valor": n}]
--   Se entrega = p_valor − lo abonado.
--   Con p_extracto_id: lo entregado queda unido a esa salida del banco (verde);
--   el desglose del movimiento es PREMIO menos lo abonado (cuadra por neto).
--   Sin él: lo entregado fue en efectivo (o no se entregó nada).
-- Versión anterior (sin abonos): se reemplaza.
DROP FUNCTION IF EXISTS public.natillera_pagar_premio(bigint, bigint, date, bigint);
CREATE OR REPLACE FUNCTION public.natillera_pagar_premio(
  p_boleta_id bigint, p_valor bigint, p_fecha date, p_extracto_id bigint DEFAULT NULL,
  p_aplicar jsonb DEFAULT '[]'::jsonb, p_periodo_id bigint DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_b        record;
  v_l        jsonb;
  v_notas    text;
  v_r        jsonb;
  v_tx_id    bigint;
  v_apl_ids  bigint[] := '{}';
  v_aplicado bigint := 0;
  v_concepto text;
  v_valor    bigint;
  v_vistos   text[] := '{}';
  v_lineas   jsonb;
  v_fecha    date := COALESCE(p_fecha, current_date);
  v_base     bigint := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;
  v_i        int := 0;
  v_id       bigint;
  v_prest    record;
  v_prest_usado bigint;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para pagar premios' USING ERRCODE = '42501';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'El valor del premio debe ser mayor a cero';
  END IF;
  IF jsonb_typeof(COALESCE(p_aplicar, '[]'::jsonb)) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Los abonos del premio deben ser una lista';
  END IF;

  SELECT b.*, a.nombre AS actividad INTO v_b
    FROM public.actividad_boletas b JOIN public.actividades a ON a.id = b.actividad_id
   WHERE b.id = p_boleta_id FOR UPDATE OF b;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La boleta % no existe', p_boleta_id;
  END IF;
  IF NOT v_b.es_ganadora THEN
    RAISE EXCEPTION 'La boleta % no está marcada como ganadora', v_b.numero;
  END IF;
  IF v_b.socio_id IS NULL THEN
    RAISE EXCEPTION 'El ganador (%) no es socio: el premio no se puede registrar a su nombre', v_b.nombre_externo;
  END IF;
  IF v_b.premio_transaccion_id IS NOT NULL THEN
    RAISE EXCEPTION 'El premio de la boleta % ya está pagado', v_b.numero;
  END IF;

  -- Validar los abonos que eligió el ganador.
  FOR v_l IN SELECT e FROM jsonb_array_elements(COALESCE(p_aplicar, '[]'::jsonb)) e LOOP
    v_concepto := upper(btrim(COALESCE(v_l->>'concepto', '')));
    IF v_concepto NOT IN ('AHORRO', 'ABONO_PRESTAMO', 'INTERESES_PRESTAMO') THEN
      RAISE EXCEPTION 'El premio solo se puede abonar a ahorro, capital o intereses de préstamo (llegó "%")', v_concepto;
    END IF;
    IF v_concepto = ANY (v_vistos) THEN
      RAISE EXCEPTION 'El abono a % está repetido', lower(replace(v_concepto, '_', ' '));
    END IF;
    v_vistos := v_vistos || v_concepto;
    IF NOT pg_input_is_valid(COALESCE(v_l->>'valor', ''), 'bigint') OR (v_l->>'valor')::bigint <= 0 THEN
      RAISE EXCEPTION 'El abono a % debe ser un entero mayor a cero', lower(replace(v_concepto, '_', ' '));
    END IF;
    v_aplicado := v_aplicado + (v_l->>'valor')::bigint;
  END LOOP;
  IF v_aplicado > p_valor THEN
    RAISE EXCEPTION 'Lo abonado (%) supera el premio (%)', v_aplicado, p_valor;
  END IF;

  v_notas := format('Premio %s · %s · boleta %s', COALESCE(v_b.premio_tipo, 'mayor'), v_b.actividad, v_b.numero);

  IF p_extracto_id IS NOT NULL THEN
    IF v_aplicado = p_valor THEN
      RAISE EXCEPTION 'Todo el premio se abona: no hay dinero que salga del banco';
    END IF;
    -- Un solo desglose: PREMIO (sale) menos lo abonado (entra) = lo que salió del banco.
    SELECT jsonb_build_array(jsonb_build_object('socio_id', v_b.socio_id, 'concepto', 'PREMIO', 'valor', p_valor,
                                                'fecha_pago', v_fecha, 'notas', v_notas))
           || COALESCE(jsonb_agg(jsonb_build_object('socio_id', v_b.socio_id, 'concepto', upper(e->>'concepto'),
                                                     'valor', (e->>'valor')::bigint, 'periodo_id', p_periodo_id,
                                                     'fecha_pago', v_fecha, 'notas', 'Abono del ' || v_notas)), '[]'::jsonb)
      INTO v_lineas
      FROM jsonb_array_elements(COALESCE(p_aplicar, '[]'::jsonb)) e;
    v_r := public.natillera_conciliar_extracto(p_extracto_id, v_lineas);
    SELECT (c->>'id')::bigint INTO v_tx_id FROM jsonb_array_elements(v_r->'creadas') c WHERE c->>'concepto' = 'PREMIO';
    SELECT COALESCE(array_agg((c->>'id')::bigint), '{}') INTO v_apl_ids
      FROM jsonb_array_elements(v_r->'creadas') c WHERE c->>'concepto' <> 'PREMIO';
  ELSE
    v_i := v_i + 1;
    INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
    VALUES (v_b.socio_id, NULL, 'PREMIO', 'egreso', p_valor, v_fecha, v_notas, v_base - v_i)
    RETURNING id INTO v_tx_id;

    -- Abonos: mismas reglas que natillera_conciliar_extracto (préstamo activo más reciente).
    FOR v_l IN SELECT e FROM jsonb_array_elements(COALESCE(p_aplicar, '[]'::jsonb)) e LOOP
      v_concepto := upper(btrim(v_l->>'concepto'));
      v_valor := (v_l->>'valor')::bigint;
      v_i := v_i + 1;
      INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
      VALUES (v_b.socio_id, p_periodo_id, v_concepto, 'ingreso', v_valor, v_fecha, 'Abono del ' || v_notas, v_base - v_i)
      RETURNING id INTO v_id;
      v_apl_ids := v_apl_ids || v_id;

      IF v_concepto IN ('ABONO_PRESTAMO', 'INTERESES_PRESTAMO') THEN
        IF v_prest_usado IS NOT NULL THEN
          -- El mismo préstamo del abono anterior, aunque haya quedado saldado.
          SELECT * INTO v_prest FROM public.prestamos WHERE id = v_prest_usado FOR UPDATE;
        ELSE
          SELECT * INTO v_prest FROM public.prestamos
           WHERE socio_id = v_b.socio_id AND estado = 'activo'
           -- Primero el que tiene saldo: un préstamo en 0 que siga "activo" no debe bloquear el abono.
           ORDER BY (saldo_pendiente > 0) DESC, fecha_desembolso DESC NULLS LAST, id DESC LIMIT 1 FOR UPDATE;
        END IF;
        IF v_prest.id IS NULL THEN
          RAISE EXCEPTION 'El ganador no tiene un préstamo activo al cual abonar %',
            CASE WHEN v_concepto = 'ABONO_PRESTAMO' THEN 'capital' ELSE 'intereses' END;
        END IF;
        IF v_concepto = 'ABONO_PRESTAMO' AND v_valor > v_prest.saldo_pendiente THEN
          RAISE EXCEPTION 'El abono a capital (%) es mayor que el saldo del préstamo (%)', v_valor, v_prest.saldo_pendiente;
        END IF;
        INSERT INTO public.abonos_prestamos (prestamo_id, transaccion_id, socio_id, monto_abono,
                                             intereses_pagados, capital_pagado, fecha_abono)
        VALUES (v_prest.id, v_id, v_b.socio_id, v_valor,
                CASE WHEN v_concepto = 'INTERESES_PRESTAMO' THEN v_valor ELSE 0 END,
                CASE WHEN v_concepto = 'ABONO_PRESTAMO' THEN v_valor ELSE 0 END,
                v_fecha);
        IF v_concepto = 'ABONO_PRESTAMO' THEN
          UPDATE public.prestamos
             SET saldo_pendiente = saldo_pendiente - v_valor,
                 estado = CASE WHEN saldo_pendiente - v_valor <= 0 THEN 'pagado' ELSE estado END
           WHERE id = v_prest.id;
        END IF;
        v_prest_usado := v_prest.id;
        v_prest := NULL;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.actividad_boletas
     SET premio_transaccion_id = v_tx_id, premio_valor = p_valor, premio_aplicaciones = v_apl_ids
   WHERE id = p_boleta_id;

  RETURN jsonb_build_object('ok', true, 'boleta_id', p_boleta_id, 'transaccion_id', v_tx_id,
                            'abonos', to_jsonb(v_apl_ids), 'entregado', p_valor - v_aplicado,
                            'extracto_id', p_extracto_id);
END;
$function$;

-- 4b. Anular un premio registrado sin movimiento del banco -------------------
-- Borra el PREMIO y sus abonos (devuelve el saldo del préstamo si hubo abono a
-- capital). Si está unido a un movimiento del banco, se deshace desde Banco.
CREATE OR REPLACE FUNCTION public.natillera_anular_premio(p_boleta_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_b   record;
  v_ids bigint[];
  v_t   record;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para anular premios' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_b FROM public.actividad_boletas WHERE id = p_boleta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La boleta % no existe', p_boleta_id;
  END IF;
  IF v_b.premio_transaccion_id IS NULL THEN
    RAISE EXCEPTION 'El premio de la boleta % no está pagado', v_b.numero;
  END IF;
  IF EXISTS (SELECT 1 FROM public.conciliaciones WHERE transaccion_id = v_b.premio_transaccion_id) THEN
    RAISE EXCEPTION 'Este premio está unido a un movimiento del banco: deshazlo desde Banco (ver desglose)';
  END IF;

  SELECT array_agg(t.id) INTO v_ids FROM public.transacciones t
   WHERE t.id = v_b.premio_transaccion_id OR t.id = ANY (COALESCE(v_b.premio_aplicaciones, '{}'));

  -- Abono a capital: el préstamo recupera su saldo.
  FOR v_t IN
    SELECT a.prestamo_id, sum(a.capital_pagado) AS capital
      FROM public.abonos_prestamos a
     WHERE a.transaccion_id = ANY (v_ids) AND a.capital_pagado > 0
     GROUP BY a.prestamo_id
  LOOP
    UPDATE public.prestamos
       SET saldo_pendiente = saldo_pendiente + v_t.capital,
           estado = CASE WHEN estado = 'pagado' THEN 'activo' ELSE estado END
     WHERE id = v_t.prestamo_id;
  END LOOP;

  -- movimientos es un historial inmutable: se deja constancia de la anulación.
  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  SELECT t.socio_id, t.id,
         CASE WHEN t.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
         'ANULACION', t.valor, current_date,
         jsonb_build_object('motivo', 'anular_premio', 'boleta_id', p_boleta_id,
                            'anula_concepto', t.concepto, 'anula_tipo', t.tipo,
                            'fecha_pago', t.fecha_pago, 'usuario', auth.uid(), 'fecha_anulacion', now())
    FROM public.transacciones t WHERE t.id = ANY (v_ids);

  UPDATE public.actividad_boletas
     SET premio_transaccion_id = NULL, premio_valor = NULL, premio_aplicaciones = '{}'
   WHERE id = p_boleta_id;
  DELETE FROM public.transacciones WHERE id = ANY (v_ids);

  RETURN jsonb_build_object('ok', true, 'boleta_id', p_boleta_id, 'borradas', cardinality(v_ids));
END;
$function$;

REVOKE ALL ON FUNCTION public.natillera_pagar_premio(bigint, bigint, date, bigint, jsonb, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.natillera_anular_premio(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_pagar_premio(bigint, bigint, date, bigint, jsonb, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.natillera_anular_premio(bigint) TO authenticated;

-- 5a. Resumen por actividad ------------------------------------------------
-- Recaudado: valor real del pago cuando la boleta viene de una transacción
-- (actividades mensuales y rifa polla); si no, el valor de la boleta.
DROP VIEW IF EXISTS public.vw_actividades_resumen;
CREATE VIEW public.vw_actividades_resumen WITH (security_invoker = true) AS
SELECT
  a.id, a.nombre, a.tipo, a.fecha_evento, a.valor_boleta, a.premios,
  a.estado, a.total_boletas, a.descripcion, a.notas, a.creado_en,
  count(b.id)                                                         AS boletas_asignadas,
  count(b.id) FILTER (WHERE b.pagada)                                 AS boletas_pagadas,
  count(b.id) FILTER (WHERE NOT b.pagada)                             AS boletas_pendientes,
  count(DISTINCT COALESCE(b.socio_id::text, b.nombre_externo))        AS participantes,
  COALESCE(sum(COALESCE(t.valor, a.valor_boleta)) FILTER (WHERE b.pagada), 0)::bigint     AS recaudado,
  COALESCE(sum(a.valor_boleta) FILTER (WHERE NOT b.pagada), 0)::bigint                    AS por_cobrar,
  COALESCE(sum(b.premio_valor) FILTER (WHERE b.premio_transaccion_id IS NOT NULL), 0)::bigint AS premios_pagados,
  count(b.id) FILTER (WHERE b.es_ganadora)                            AS ganadoras,
  count(b.id) FILTER (WHERE b.es_ganadora AND b.premio_transaccion_id IS NULL) AS premios_por_pagar
FROM public.actividades a
LEFT JOIN public.actividad_boletas b ON b.actividad_id = a.id
LEFT JOIN public.transacciones t ON t.id = b.transaccion_id
GROUP BY a.id;
GRANT SELECT ON public.vw_actividades_resumen TO authenticated;
REVOKE ALL ON public.vw_actividades_resumen FROM anon;

-- 5b. Panel: los premios pagados se descuentan de los rendimientos ---------
CREATE OR REPLACE VIEW public.vw_panel_financiero WITH (security_invoker = true) AS
 WITH t AS (
         SELECT (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'AHORRO'::text)), (0)::numeric))::bigint AS ahorro,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'ACTIVIDADES'::text)), (0)::numeric))::bigint AS actividades,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'RIFA_CHANCE'::text)), (0)::numeric))::bigint AS rifa,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'INTERESES_PRESTAMO'::text)), (0)::numeric))::bigint AS intereses,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'MULTA'::text)), (0)::numeric))::bigint AS multas,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'PRESTAMO'::text)), (0)::numeric))::bigint AS prestamos_desembolsados,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'ABONO_PRESTAMO'::text)), (0)::numeric))::bigint AS abonos_prestamos,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.tipo = 'ingreso'::text)), (0)::numeric))::bigint AS ingresos,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.tipo = 'egreso'::text)), (0)::numeric))::bigint AS egresos,
            (count(*))::integer AS n_transacciones,
            max(transacciones.fecha_pago) AS ultimo_pago,
            (COALESCE(sum(transacciones.valor) FILTER (WHERE (transacciones.concepto = 'PREMIO'::text)), (0)::numeric))::bigint AS premios
           FROM transacciones
        ), s AS (
         SELECT (count(*) FILTER (WHERE ((socios.tipo = 'persona'::text) AND (socios.estado = 'activo'::text))))::integer AS socios_activos,
            (count(*) FILTER (WHERE (socios.tipo = 'cuenta_admin'::text)))::integer AS cuentas_admin
           FROM socios
        ), b AS (
         SELECT movimientos_banco.saldo_cuenta AS saldo_banco,
            movimientos_banco.fecha AS fecha_saldo_banco
           FROM movimientos_banco
          WHERE ((movimientos_banco.banco = 'Bancolombia'::text) AND (movimientos_banco.saldo_cuenta IS NOT NULL) AND (movimientos_banco.fecha IS NOT NULL))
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
    (t.prestamos_desembolsados - t.abonos_prestamos) AS cartera,
    (t.ingresos - t.egresos) AS caja_libros,
    (((t.intereses + t.multas) + t.rifa) - t.premios) AS rendimientos,
    b.saldo_banco,
    b.fecha_saldo_banco,
    t.premios
   FROM ((t
     CROSS JOIN s)
     LEFT JOIN b ON (true));

-- 6. Rifa polla: tipo propio para separarla de las actividades -------------
-- Se quita el CHECK vigente del tipo (sea cual sea su nombre) y se crea uno que
-- admite 'rifa_polla'. Las actividades "Rifa polla ..." pasan a ese tipo.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.actividades'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE public.actividades DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.actividades ADD CONSTRAINT actividades_tipo_check
  CHECK (tipo IN ('rifa', 'rifa_polla', 'bazar', 'otra'));
UPDATE public.actividades SET tipo = 'rifa_polla'
 WHERE nombre ILIKE 'Rifa polla%' AND tipo <> 'rifa_polla';

COMMIT;

-- Verificación: PREMIO en el check, las columnas premio_*, las 2 funciones y 11 rifas polla.
SELECT 'concepto' AS que, pg_get_constraintdef(oid) AS detalle FROM pg_constraint WHERE conname = 'transacciones_concepto_check'
UNION ALL SELECT 'columna', column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'actividad_boletas' AND column_name LIKE 'premio_%'
UNION ALL SELECT 'funcion', proname FROM pg_proc WHERE proname IN ('natillera_pagar_premio', 'natillera_anular_premio')
UNION ALL SELECT 'rifas polla', count(*)::text FROM public.actividades WHERE tipo = 'rifa_polla';
