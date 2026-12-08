-- ============================================================
-- Natillera — Quitar el préstamo #12 de Frandy Zumara y pasarla a Zumara Pardo
--
-- Frandy Zumara (socio 96) y Zumara Pardo (socio 82) son la misma persona.
--  1) Se borra el préstamo #12 de Frandy ($3.000.000, 6-mar-2026, en efectivo,
--     sin abonos): está repetido con el #161 de Zumara Pardo, que es el que
--     está unido a la salida del banco.
--  2) Sus pagos (ahorro $100.000 y $60.000, ambos bloqueados como estaban;
--     actividades $40.000), sus 4 boletas, los movimientos del banco a su
--     nombre y su historial de auditoría pasan a Zumara Pardo.
--  3) Se borra la socia Frandy Zumara.
-- Queda constancia en movimientos (ANULACION del préstamo y FUSION_SOCIO).
-- Si Frandy ya no existe, no hace nada. Si algo no cuadra, se detiene sin
-- cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_movs bigint[];
  v_tx   bigint[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.socios WHERE id = 96) THEN
    RAISE NOTICE 'Frandy Zumara (96) ya no existe: no hay nada que hacer.';
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.socios WHERE id = 82 AND nombre = 'Zumara Pardo') THEN
    RAISE EXCEPTION 'No se encontró a Zumara Pardo (82): no se cambió nada.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.prestamos WHERE socio_id = 96 AND id <> 12)
     OR EXISTS (SELECT 1 FROM public.abonos_prestamos WHERE prestamo_id = 12 OR socio_id = 96)
     OR EXISTS (SELECT 1 FROM public.conciliaciones c JOIN public.prestamos p ON p.transaccion_id = c.transaccion_id WHERE p.id = 12)
     OR EXISTS (SELECT 1 FROM public.prestamos WHERE responsable_socio_id = 96 AND socio_id <> 96)
     OR EXISTS (SELECT 1 FROM public.socios WHERE referido_por = 96) THEN
    RAISE EXCEPTION 'Frandy tiene préstamos, abonos o referidos que no se esperaban: no se cambió nada.';
  END IF;

  -- 1) Préstamo #12 repetido.
  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  SELECT 82, p.transaccion_id, 'egreso', 'ANULACION', 0, current_date,
         jsonb_build_object('motivo', 'préstamo repetido (es el #161 de Zumara Pardo)', 'prestamo_id', p.id,
                            'socio_original', 96, 'monto', p.monto_prestado, 'fecha_desembolso', p.fecha_desembolso,
                            'transaccion_id', p.transaccion_id, 'fecha_anulacion', now())
    FROM public.prestamos p WHERE p.id = 12;
  DELETE FROM public.transacciones WHERE id = (SELECT transaccion_id FROM public.prestamos WHERE id = 12) AND concepto = 'PRESTAMO';
  DELETE FROM public.prestamos WHERE id = 12;

  -- 2) Lo demás pasa a Zumara Pardo.
  SELECT array_agg(id ORDER BY id) INTO v_tx FROM public.transacciones WHERE socio_id = 96;
  UPDATE public.transacciones SET socio_id = 82 WHERE socio_id = 96;
  UPDATE public.actividad_boletas SET socio_id = 82 WHERE socio_id = 96;
  UPDATE public.movimientos_banco SET socio_id = 82 WHERE socio_id = 96;
  UPDATE public.multas SET socio_id = 82 WHERE socio_id = 96;
  UPDATE public.intereses_pendientes SET socio_id = 82 WHERE socio_id = 96;
  UPDATE public.cargos_actividades SET socio_id = 82 WHERE socio_id = 96;

  -- El historial de auditoría es inmutable; solo se cambia a quién apunta,
  -- dejando constancia de qué filas se movieron.
  SELECT array_agg(id ORDER BY id) INTO v_movs FROM public.movimientos WHERE socio_id = 96;
  ALTER TABLE public.movimientos DISABLE TRIGGER movs_no_update;
  UPDATE public.movimientos SET socio_id = 82 WHERE socio_id = 96;
  ALTER TABLE public.movimientos ENABLE TRIGGER movs_no_update;

  INSERT INTO public.movimientos (socio_id, tipo, concepto, valor, fecha, metadata)
  VALUES (82, 'ingreso', 'FUSION_SOCIO', 0, current_date,
          jsonb_build_object('motivo', 'Frandy Zumara y Zumara Pardo son la misma persona',
                             'socio_borrado', 96, 'nombre_borrado', 'Frandy Zumara', 'socio_destino', 82,
                             'transacciones_movidas', COALESCE(v_tx, '{}'), 'movimientos_movidos', COALESCE(v_movs, '{}'),
                             'fecha_fusion', now()));

  -- 3) Se borra Frandy (ya sin nada a su nombre; sus marcas de validación se van con ella).
  DELETE FROM public.socios WHERE id = 96;
END
$q$;

COMMIT;

-- Verificación: Frandy ya no existe; préstamos y pagos de Zumara Pardo.
SELECT (SELECT count(*) FROM public.socios WHERE id = 96) AS frandy_existe,
       (SELECT string_agg(id || ':' || monto_prestado, ', ' ORDER BY id) FROM public.prestamos WHERE socio_id = 82) AS prestamos_zumara,
       (SELECT count(*) FROM public.transacciones WHERE socio_id = 82) AS pagos_zumara,
       (SELECT count(*) FROM public.actividad_boletas WHERE socio_id = 82) AS boletas_zumara;
