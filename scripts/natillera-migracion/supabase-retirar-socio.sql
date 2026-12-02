-- ============================================================
-- Natillera — Retirar un socio: su ahorro queda en cero
--
-- Al retirar a un socio que ya no va (Socios y aportes → papelera →
-- Retirar), se borran sus pagos de AHORRO y queda inactivo. Rifa,
-- actividades, intereses, multas y préstamos se conservan.
--
-- Por cada pago de ahorro borrado:
--   · queda constancia en movimientos (historial inmutable): ANULACION;
--   · su unión con el banco se borra (el movimiento del banco vuelve a
--     quedar pendiente en Banco).
-- Si el socio ya estaba retirado, solo borra el ahorro que le quede.
--
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.natillera_retirar_socio(p_socio_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_s        record;
  v_t        record;
  v_ext      bigint[];
  v_pend     bigint[] := '{}';
  v_n        int := 0;
  v_total    bigint := 0;
BEGIN
  IF NOT public.natillera_puede_escribir() THEN
    RAISE EXCEPTION 'Sin permiso para retirar socios' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_s FROM public.socios WHERE id = p_socio_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El socio % no existe', p_socio_id;
  END IF;
  IF v_s.tipo NOT IN ('persona', 'referido') THEN
    RAISE EXCEPTION 'Solo se retiran socios o referidos (% es %)', v_s.nombre, v_s.tipo;
  END IF;

  FOR v_t IN
    SELECT * FROM public.transacciones
     WHERE socio_id = p_socio_id AND concepto = 'AHORRO'
     ORDER BY fecha_pago, id
     FOR UPDATE
  LOOP
    SELECT COALESCE(array_agg(DISTINCT c.extracto_id), '{}') INTO v_ext
      FROM public.conciliaciones c WHERE c.transaccion_id = v_t.id;

    -- movimientos es un historial inmutable: se deja constancia de la anulación.
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (v_t.socio_id, v_t.id,
            CASE WHEN v_t.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
            'ANULACION', v_t.valor, current_date,
            jsonb_build_object('motivo', 'retiro_socio', 'anula_concepto', v_t.concepto,
                               'anula_tipo', v_t.tipo, 'fecha_pago', v_t.fecha_pago,
                               'periodo_id', v_t.periodo_id, 'extracto_ids', to_jsonb(v_ext),
                               'fecha_anulacion', now()));

    DELETE FROM public.transacciones WHERE id = v_t.id;  -- sus conciliaciones se borran en cascada
    v_n := v_n + 1;
    v_total := v_total + v_t.valor;
    v_pend := v_pend || v_ext;
  END LOOP;

  UPDATE public.socios SET estado = 'inactivo' WHERE id = p_socio_id;

  RETURN jsonb_build_object(
    'ok', true,
    'socio_id', p_socio_id,
    'pagos_borrados', v_n,
    'valor_borrado', v_total,
    'extractos_pendientes', (SELECT COALESCE(jsonb_agg(DISTINCT e), '[]'::jsonb) FROM unnest(v_pend) e)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.natillera_retirar_socio(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.natillera_retirar_socio(bigint) TO authenticated;

COMMIT;

-- Verificación: debe mostrar la función.
SELECT proname AS funcion, pg_get_function_identity_arguments(oid) AS argumentos
  FROM pg_proc WHERE proname = 'natillera_retirar_socio';
