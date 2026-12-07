-- ============================================================
-- Natillera — Repartir, mover, corregir o quitar un pago
-- (desde Control de pagos)
--
-- natillera_repartir_pago(p_transaccion_id, p_lineas):
--   p_lineas = [{ "socio_id": 6, "periodo_id": 6, "valor": 100000 }, ...]
--   · La 1ª línea se queda con el pago original (cambia socio, mes o valor).
--   · Las demás crean pagos nuevos del mismo concepto y fecha.
--   · Sin líneas ([]) = quitar el pago.
-- Reglas:
--   · Solo Ahorro, Rifa chance y Actividades (los de préstamos se corrigen
--     en Préstamos).
--   · Si el pago está unido al banco, el total repartido debe ser el mismo:
--     la unión se reparte igual entre las líneas. Para cambiar el total hay
--     que quitarlo del banco primero.
--   · Rifa chance y Actividades tienen boletas: se reparte el mismo total, sin
--     cambiar de mes. Si el pago tiene varias boletas, se reparten entre las
--     líneas según el valor (cada línea, múltiplo del valor de la boleta):
--     no se quedan todas en la primera. Con una sola boleta, esa se queda en
--     la primera línea y cada socio nuevo usa una sin pagar o se le crea una.
--   · Queda constancia en el historial (movimientos).
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

CREATE OR REPLACE FUNCTION public.natillera_repartir_pago(p_transaccion_id bigint, p_lineas jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tx        public.transacciones%ROWTYPE;
  v_n         int;
  v_total     bigint;
  v_conc_n    int;
  v_conc_sum  bigint;
  v_conc      public.conciliaciones%ROWTYPE;
  v_nbol      int;
  v_nact      int;
  v_act       bigint;
  v_vb        bigint;
  v_base      bigint;
  v_linea     jsonb;
  v_k         int;
  v_socio     bigint;
  v_periodo   bigint;
  v_valor     bigint;
  v_tx_id     bigint;
  v_ids       bigint[] := '{}';
  v_bol       bigint;
  v_numero    int;
  v_ancho     int;
  v_pool      bigint[];
  v_need      int;
  v_i         int;
  v_pos       int;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para corregir pagos' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_lineas) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Las líneas deben venir en un arreglo';
  END IF;

  SELECT * INTO v_tx FROM public.transacciones WHERE id = p_transaccion_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El pago #% ya no existe', p_transaccion_id;
  END IF;
  IF v_tx.concepto NOT IN ('AHORRO', 'RIFA_CHANCE', 'ACTIVIDADES') THEN
    RAISE EXCEPTION 'Los pagos de % se corrigen desde Préstamos', lower(replace(v_tx.concepto, '_', ' '));
  END IF;

  v_n := jsonb_array_length(p_lineas);

  -- Validar líneas
  FOR v_k IN 0 .. v_n - 1 LOOP
    v_linea := p_lineas -> v_k;
    IF NULLIF(v_linea->>'socio_id', '') IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.socios WHERE id = (v_linea->>'socio_id')::bigint) THEN
      RAISE EXCEPTION 'Línea %: elige el socio', v_k + 1;
    END IF;
    IF NULLIF(v_linea->>'valor', '') IS NULL OR (v_linea->>'valor')::bigint <= 0 THEN
      RAISE EXCEPTION 'Línea %: el valor debe ser mayor que cero', v_k + 1;
    END IF;
    IF NULLIF(v_linea->>'periodo_id', '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.periodos WHERE id = (v_linea->>'periodo_id')::bigint) THEN
      RAISE EXCEPTION 'Línea %: el mes no existe', v_k + 1;
    END IF;
  END LOOP;
  SELECT COALESCE(sum((l->>'valor')::bigint), 0) INTO v_total FROM jsonb_array_elements(p_lineas) l;

  SELECT count(*), COALESCE(sum(valor), 0) INTO v_conc_n, v_conc_sum
    FROM public.conciliaciones WHERE transaccion_id = v_tx.id;
  SELECT count(*), count(DISTINCT actividad_id), min(actividad_id) INTO v_nbol, v_nact, v_act
    FROM public.actividad_boletas WHERE transaccion_id = v_tx.id;

  -- ---------- Quitar el pago ----------
  IF v_n = 0 THEN
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (v_tx.socio_id, v_tx.id,
            CASE WHEN v_tx.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
            'ANULACION', v_tx.valor, current_date,
            jsonb_build_object('motivo', 'control_pagos', 'anula_concepto', v_tx.concepto, 'anula_tipo', v_tx.tipo,
                               'fecha_pago', v_tx.fecha_pago, 'periodo_id', v_tx.periodo_id,
                               'extracto_ids', (SELECT COALESCE(jsonb_agg(extracto_id), '[]'::jsonb)
                                                  FROM public.conciliaciones WHERE transaccion_id = v_tx.id),
                               'fecha_anulacion', now()));
    UPDATE public.actividad_boletas
       SET pagada = false, fecha_pago = NULL, transaccion_id = NULL
     WHERE transaccion_id = v_tx.id;
    DELETE FROM public.transacciones WHERE id = v_tx.id;
    RETURN jsonb_build_object('ok', true, 'transacciones', '[]'::jsonb, 'quitado', v_tx.id);
  END IF;

  -- ---------- Reglas del banco y de las boletas ----------
  IF v_conc_n > 0 THEN
    IF v_conc_n > 1 OR v_conc_sum <> v_tx.valor THEN
      RAISE EXCEPTION 'Este pago está unido al banco en partes: corrígelo desde Banco';
    END IF;
    IF v_total <> v_tx.valor THEN
      RAISE EXCEPTION 'El pago está unido al banco por $%: reparte el mismo total (vas en $%), o quítalo del banco primero',
        replace(to_char(v_tx.valor, 'FM999G999G999'), ',', '.'), replace(to_char(v_total, 'FM999G999G999'), ',', '.');
    END IF;
    SELECT * INTO v_conc FROM public.conciliaciones WHERE transaccion_id = v_tx.id;
  END IF;

  IF v_nbol > 0 THEN
    IF v_total <> v_tx.valor THEN
      RAISE EXCEPTION 'Este pago tiene boletas: reparte el mismo total ($%)', replace(to_char(v_tx.valor, 'FM999G999G999'), ',', '.');
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lineas) l
                WHERE NULLIF(l->>'periodo_id', '')::bigint IS DISTINCT FROM v_tx.periodo_id) THEN
      RAISE EXCEPTION 'Este pago tiene boletas de una actividad: no se le puede cambiar el mes';
    END IF;
    IF v_nact > 1 AND v_n > 1 THEN
      RAISE EXCEPTION 'Este pago tiene boletas de varias actividades: repártelo desde Actividades';
    END IF;
    SELECT COALESCE(valor_boleta, 0) INTO v_vb FROM public.actividades WHERE id = v_act;
    IF v_vb > 0 AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_lineas) l WHERE (l->>'valor')::bigint % v_vb <> 0) THEN
      RAISE EXCEPTION 'Cada línea debe ser múltiplo del valor de la boleta ($%)', replace(to_char(v_vb, 'FM999G999G999'), ',', '.');
    END IF;
  END IF;

  -- ---------- Repartir ----------
  v_base := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;
  FOR v_k IN 0 .. v_n - 1 LOOP
    v_linea   := p_lineas -> v_k;
    v_socio   := (v_linea->>'socio_id')::bigint;
    v_periodo := NULLIF(v_linea->>'periodo_id', '')::bigint;
    v_valor   := (v_linea->>'valor')::bigint;

    IF v_k = 0 THEN
      UPDATE public.transacciones SET socio_id = v_socio, periodo_id = v_periodo, valor = v_valor WHERE id = v_tx.id;
      v_tx_id := v_tx.id;
      IF v_conc_n > 0 THEN
        UPDATE public.conciliaciones SET valor = v_valor WHERE id = v_conc.id;
      END IF;
    ELSE
      INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
      VALUES (v_socio, v_periodo, v_tx.concepto, v_tx.tipo, v_valor, v_tx.fecha_pago,
              'Repartido del pago #' || v_tx.id || COALESCE(' · ' || v_tx.notas, ''), v_base - v_k)
      RETURNING id INTO v_tx_id;
      IF v_conc_n > 0 THEN
        INSERT INTO public.conciliaciones (extracto_id, transaccion_id, valor, origen, creado_por)
        VALUES (v_conc.extracto_id, v_tx_id, v_valor, 'app', auth.uid());
      END IF;
    END IF;
    v_ids := v_ids || v_tx_id;

    -- Una sola boleta (o sin precio): la primera línea se queda con las del
    -- pago y cada línea nueva toma una sin pagar o se crea. Varias boletas
    -- con precio se reparten después del ciclo, para no dejarlas todas aquí.
    IF v_nbol > 0 AND NOT (v_n > 1 AND v_nbol > 1 AND v_vb > 0) THEN
      IF v_k = 0 THEN
        UPDATE public.actividad_boletas SET socio_id = v_socio WHERE transaccion_id = v_tx.id;
      ELSE
        SELECT id INTO v_bol FROM public.actividad_boletas
         WHERE actividad_id = v_act AND socio_id = v_socio AND NOT pagada
         ORDER BY numero LIMIT 1;
        IF v_bol IS NOT NULL THEN
          UPDATE public.actividad_boletas SET pagada = true, fecha_pago = v_tx.fecha_pago, transaccion_id = v_tx_id
           WHERE id = v_bol;
        ELSE
          SELECT COALESCE(max(NULLIF(regexp_replace(numero, '\D', '', 'g'), '')::int), 0), COALESCE(max(length(numero)), 3)
            INTO v_numero, v_ancho FROM public.actividad_boletas WHERE actividad_id = v_act;
          INSERT INTO public.actividad_boletas (actividad_id, numero, socio_id, pagada, fecha_pago, transaccion_id, notas)
          VALUES (v_act, lpad((v_numero + 1)::text, greatest(v_ancho, 3), '0'), v_socio, true, v_tx.fecha_pago, v_tx_id,
                  'Aportó $' || replace(to_char(v_valor, 'FM999G999G999'), ',', '.'));
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Varias boletas de la misma actividad: cada línea se lleva valor/precio
  -- boletas. Las que sobran vuelven a quedar sin pagar (antes se quedaban
  -- todas en la primera línea y además se creaba una de más).
  IF v_n > 1 AND v_nbol > 1 AND v_vb > 0 THEN
    SELECT COALESCE(array_agg(id ORDER BY numero), '{}') INTO v_pool
      FROM public.actividad_boletas WHERE transaccion_id = v_tx.id;
    -- No se recorta el arreglo: en Postgres un slice conserva el índice
    -- inferior y v_pool[1] quedaría nulo a partir de la segunda boleta.
    v_pos := 1;
    FOR v_k IN 0 .. v_n - 1 LOOP
      v_linea := p_lineas -> v_k;
      v_socio := (v_linea->>'socio_id')::bigint;
      v_valor := (v_linea->>'valor')::bigint;
      v_tx_id := v_ids[v_k + 1];
      v_need  := v_valor / v_vb;
      FOR v_i IN 1 .. v_need LOOP
        IF v_pos <= COALESCE(cardinality(v_pool), 0) THEN
          v_bol := v_pool[v_pos];
          v_pos := v_pos + 1;
          UPDATE public.actividad_boletas
             SET socio_id = v_socio, transaccion_id = v_tx_id, pagada = true, fecha_pago = v_tx.fecha_pago
           WHERE id = v_bol;
        ELSE
          SELECT id INTO v_bol FROM public.actividad_boletas
           WHERE actividad_id = v_act AND socio_id = v_socio AND NOT pagada
           ORDER BY numero LIMIT 1;
          IF v_bol IS NOT NULL THEN
            UPDATE public.actividad_boletas
               SET pagada = true, fecha_pago = v_tx.fecha_pago, transaccion_id = v_tx_id
             WHERE id = v_bol;
          ELSE
            SELECT COALESCE(max(NULLIF(regexp_replace(numero, '\D', '', 'g'), '')::int), 0), COALESCE(max(length(numero)), 3)
              INTO v_numero, v_ancho FROM public.actividad_boletas WHERE actividad_id = v_act;
            INSERT INTO public.actividad_boletas (actividad_id, numero, socio_id, pagada, fecha_pago, transaccion_id, notas)
            VALUES (v_act, lpad((v_numero + 1)::text, greatest(v_ancho, 3), '0'), v_socio, true, v_tx.fecha_pago, v_tx_id,
                    'Aportó $' || replace(to_char(v_valor, 'FM999G999G999'), ',', '.'));
          END IF;
        END IF;
      END LOOP;
    END LOOP;
    IF v_pos <= COALESCE(cardinality(v_pool), 0) THEN
      UPDATE public.actividad_boletas
         SET pagada = false, fecha_pago = NULL, transaccion_id = NULL
       WHERE id = ANY (v_pool[v_pos:cardinality(v_pool)]);
    END IF;
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (v_tx.socio_id, v_tx.id, 'ingreso', 'CORRECCION_PAGO', 0, current_date,
          jsonb_build_object('motivo', 'control_pagos', 'concepto', v_tx.concepto,
                             'antes', jsonb_build_object('socio_id', v_tx.socio_id, 'periodo_id', v_tx.periodo_id, 'valor', v_tx.valor),
                             'despues', p_lineas, 'transacciones', to_jsonb(v_ids), 'fecha_correccion', now()));

  RETURN jsonb_build_object('ok', true, 'transacciones', to_jsonb(v_ids));
END;
$$;

REVOKE ALL ON FUNCTION public.natillera_repartir_pago(bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_repartir_pago(bigint, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
