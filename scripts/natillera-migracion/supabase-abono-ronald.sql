-- ============================================================
-- Natillera — Abono de Ronald TAT: $337.500 (8-dic-2026, Nequi, ref. M18643464)
--
-- Cubre exacto su préstamo y sus intereses:
--   · $250.000 abono a capital del préstamo #159 → queda pagado.
--   · $87.500 intereses del #159 → los 7 intereses pendientes (jun–dic,
--     $12.500 c/u) quedan pagados.
-- Le queda debiendo en la liquidación $212.634 (préstamo #163 $38.900 +
-- actividades pendientes $220.000 + administración + gastos − su ahorro).
-- Es lo mismo que registrarlo en Control de pagos. Si el #159 ya no debe
-- $250.000 o los intereses ya no están pendientes, no hace nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_tx bigint;
  v_marca bigint := -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.prestamos
                  WHERE id = 159 AND socio_id = 11 AND estado = 'activo' AND saldo_pendiente = 250000) THEN
    RAISE NOTICE 'El préstamo #159 de Ronald ya no debe $250.000: no se registró nada.';
    RETURN;
  END IF;
  IF (SELECT COALESCE(sum(valor), 0) FROM public.intereses_pendientes
       WHERE socio_id = 11 AND estado = 'pendiente' AND id BETWEEN 37 AND 43) <> 87500 THEN
    RAISE NOTICE 'Los intereses pendientes de Ronald cambiaron: no se registró nada.';
    RETURN;
  END IF;

  -- Capital: cierra el préstamo #159.
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (11, 12, 'ABONO_PRESTAMO', 'ingreso', 250000, DATE '2026-12-08',
          'Abono Nequi ref. M18643464 (parte de $337.500): cierra el préstamo #159', v_marca)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(11, 'ABONO_PRESTAMO', 250000, DATE '2026-12-08', v_tx, 159);

  -- Intereses del #159 (los 7 pendientes).
  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (11, 12, 'INTERESES_PRESTAMO', 'ingreso', 87500, DATE '2026-12-08',
          'Abono Nequi ref. M18643464 (parte de $337.500): intereses pendientes del préstamo #159', v_marca - 1)
  RETURNING id INTO v_tx;
  PERFORM public.natillera_aplicar_pago_prestamo(11, 'INTERESES_PRESTAMO', 87500, DATE '2026-12-08', v_tx, 159);

  UPDATE public.intereses_pendientes
     SET estado = 'pagado', pagado_en = DATE '2026-12-08',
         notas = concat_ws(' · ', notas, 'Pagado con el abono Nequi ref. M18643464')
   WHERE socio_id = 11 AND estado = 'pendiente' AND id BETWEEN 37 AND 43;
END
$q$;

COMMIT;

-- Verificación: préstamo pagado, sin intereses pendientes y lo que le queda.
SELECT id, monto_prestado, saldo_pendiente, estado FROM public.prestamos WHERE socio_id = 11;
SELECT nombre, deducc_prestamo, deducc_intereses_pendientes, deducc_actividades_pendientes, neto_a_recibir
  FROM public.vw_liquidacion_anual WHERE id = 11;
