-- ============================================================
-- Natillera — Abono en efectivo de Danissa TAT que cierra su préstamo #149
--
-- Abono de $245.000 en efectivo (8-dic-2026, mes NOVIEMBRE, el último del
-- ciclo): el préstamo #149 ($1.700.000) queda pagado y Danissa sin deuda de
-- préstamos. Es lo mismo que registrarlo en Control de pagos.
-- Si el #149 ya no debe $245.000 (por ejemplo, ya se registró), no hace nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_tx bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.prestamos
                  WHERE id = 149 AND socio_id = 60 AND estado = 'activo' AND saldo_pendiente = 245000) THEN
    RAISE NOTICE 'El préstamo #149 de Danissa ya no debe $245.000: no se registró nada.';
    RETURN;
  END IF;

  INSERT INTO public.transacciones (socio_id, periodo_id, concepto, tipo, valor, fecha_pago, notas, fila_origen)
  VALUES (60, 12, 'ABONO_PRESTAMO', 'ingreso', 245000, DATE '2026-12-08', 'Abono en efectivo: cierra el préstamo #149',
          -(floor(extract(epoch FROM clock_timestamp()) * 1000000))::bigint)
  RETURNING id INTO v_tx;

  PERFORM public.natillera_aplicar_pago_prestamo(60, 'ABONO_PRESTAMO', 245000, DATE '2026-12-08', v_tx, 149);
END
$q$;

COMMIT;

-- Verificación: préstamos de Danissa (todos deben quedar pagados).
SELECT id, monto_prestado, saldo_pendiente, estado FROM public.prestamos WHERE socio_id = 60 ORDER BY id;
