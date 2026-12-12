-- ============================================================
-- Natillera — Martha Lucía - Juliana TAT: quitar el préstamo fantasma #50 ($0)
--
-- El préstamo #50 ($0, 26-jun-2026, sin transacción) quedó de la migración y
-- se quedó con su abono de $100.000 del 26-jun (abono #130, transacción #931).
-- Por eso el préstamo real #156 ($100.000, 5-feb) seguía debiendo $100.000,
-- aunque ella ya lo pagó.
--
-- Arreglo: el abono #130 pasa al préstamo #156, se borra el #50 y el #156
-- queda pagado (saldo $0). El pago de $100.000 no se toca. Queda constancia
-- (ANULACION). Si el #50 ya no existe, no hace nada; si algo no cuadra, se
-- detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_p public.prestamos%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.prestamos WHERE id = 50 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'El préstamo #50 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_p.socio_id <> 83 OR v_p.monto_prestado <> 0 OR v_p.transaccion_id IS NOT NULL THEN
    RAISE EXCEPTION 'El préstamo #50 no es el préstamo de $0 de Martha Lucía: no se cambió nada.';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.abonos_prestamos WHERE prestamo_id = 50) IS DISTINCT FROM ARRAY[130]::bigint[] THEN
    RAISE EXCEPTION 'Los pagos del préstamo #50 cambiaron desde la revisión: no se cambió nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prestamos WHERE id = 156 AND socio_id = 83 AND monto_prestado = 100000) THEN
    RAISE EXCEPTION 'No se encontró el préstamo #156 de Martha Lucía por $100.000: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (83, 931, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'préstamo fantasma de la migración', 'prestamo_id', 50, 'monto', 0,
                             'fecha_desembolso', v_p.fecha_desembolso,
                             'abonos_movidos', jsonb_build_object('130', 156),
                             'fecha_anulacion', now()));

  UPDATE public.abonos_prestamos SET prestamo_id = 156 WHERE id = 130;
  DELETE FROM public.prestamos WHERE id = 50;

  UPDATE public.prestamos p
     SET saldo_pendiente = greatest(0, p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0)),
         estado = CASE WHEN p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0) <= 0
                       THEN 'pagado' ELSE 'activo' END
   WHERE p.id = 156;
END
$q$;

COMMIT;

-- Verificación: Martha Lucía sin préstamos por pagar.
SELECT id, monto_prestado, saldo_pendiente, estado FROM public.prestamos WHERE socio_id = 83 ORDER BY id;
SELECT nombre, deducc_prestamo, neto_a_recibir FROM public.vw_liquidacion_anual WHERE id = 83;
