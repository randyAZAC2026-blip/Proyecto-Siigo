-- ============================================================
-- Natillera — Cristina Cossio: quitar el préstamo fantasma #16 ($0)
--
-- El préstamo #16 ($0, 1-abr-2026, sin transacción) quedó de la migración y
-- se quedó con el abono de $100.000 del 1-abr (abono #66, transacción #508).
-- Por eso el préstamo real #26 ($1.000.000, 17-abr) mostraba $900.000
-- abonados y "debe $100.000", aunque ella pagó los 10 abonos de $100.000.
--
-- Arreglo: el abono #66 pasa al préstamo #26, se borra el #16 y el #26 queda
-- pagado (saldo $0). El pago de $100.000 no se toca. Queda constancia
-- (ANULACION). Si el #16 ya no existe, no hace nada; si algo no cuadra, se
-- detiene sin cambiar nada.
-- ============================================================

BEGIN;

DO $q$
DECLARE
  v_p public.prestamos%ROWTYPE;
BEGIN
  SELECT * INTO v_p FROM public.prestamos WHERE id = 16 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE NOTICE 'El préstamo #16 ya no existe: no hay nada que quitar.';
    RETURN;
  END IF;
  IF v_p.socio_id <> 54 OR v_p.monto_prestado <> 0 OR v_p.transaccion_id IS NOT NULL THEN
    RAISE EXCEPTION 'El préstamo #16 no es el préstamo de $0 de Cristina Cossio: no se cambió nada.';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM public.abonos_prestamos WHERE prestamo_id = 16) IS DISTINCT FROM ARRAY[66]::bigint[] THEN
    RAISE EXCEPTION 'Los pagos del préstamo #16 cambiaron desde la revisión: no se cambió nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prestamos WHERE id = 26 AND socio_id = 54 AND monto_prestado = 1000000) THEN
    RAISE EXCEPTION 'No se encontró el préstamo #26 de Cristina por $1.000.000: no se cambió nada.';
  END IF;

  INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
  VALUES (54, 508, 'egreso', 'ANULACION', 0, current_date,
          jsonb_build_object('motivo', 'préstamo fantasma de la migración', 'prestamo_id', 16, 'monto', 0,
                             'fecha_desembolso', v_p.fecha_desembolso,
                             'abonos_movidos', jsonb_build_object('66', 26),
                             'fecha_anulacion', now()));

  UPDATE public.abonos_prestamos SET prestamo_id = 26 WHERE id = 66;
  DELETE FROM public.prestamos WHERE id = 16;

  UPDATE public.prestamos p
     SET saldo_pendiente = greatest(0, p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0)),
         estado = CASE WHEN p.monto_prestado - COALESCE((SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id), 0) <= 0
                       THEN 'pagado' ELSE 'activo' END
   WHERE p.id = 26;
END
$q$;

COMMIT;

-- Verificación: préstamos de Cristina Cossio (el #26 debe quedar pagado, saldo 0).
SELECT p.id, p.monto_prestado, p.saldo_pendiente, p.estado,
       (SELECT sum(a.capital_pagado) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id) AS capital_abonado,
       (SELECT sum(a.intereses_pagados) FROM public.abonos_prestamos a WHERE a.prestamo_id = p.id) AS intereses_pagados
  FROM public.prestamos p WHERE p.socio_id = 54 ORDER BY p.id;
