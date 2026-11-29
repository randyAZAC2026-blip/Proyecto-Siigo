-- ============================================================
-- Natillera — Pagos del Excel registrados dos veces
--
-- Algunos pagos se importaron del Excel sin unirse al movimiento del banco.
-- Como el movimiento seguía pendiente, al desglosarlo en Banco se creó otra vez
-- el mismo pago. Este script deja el pago de la app (unido al banco) y quita
-- el del Excel:
--   · Keila Mejia: abono de $300.000 (15/16-jun, movimiento #848). Su préstamo
--     #93 recupera los $300.000 descontados de más.
--   · Movimiento #1150 (28-ago, $125.000): actividades de Mateo, Valeria y
--     Lina Argumedo ($40.000 c/u) y rifa de Mateo ($5.000).
--
-- Por cada pago: se devuelve el capital al préstamo (si era abono), se borran
-- sus boletas de actividades (quedan las del pago de la app), se deja
-- constancia en movimientos (ANULACION) y se borra la transacción.
-- Solo actúa si el pago del Excel sigue sin banco y su gemelo sigue unido al
-- banco con el mismo socio, concepto y valor. Se puede correr más de una vez.
--
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.resultado_duplicados;
CREATE TEMP TABLE resultado_duplicados (tx_excel bigint, tx_app bigint, accion text);

DO $$
DECLARE
  par   int[];
  v_x   record;
  v_a   record;
  v_ab  record;
BEGIN
  FOREACH par SLICE 1 IN ARRAY ARRAY[[884, 1497], [1068, 1184], [1069, 1183], [1070, 1182], [1071, 1185]]
  LOOP
    SELECT * INTO v_x FROM public.transacciones WHERE id = par[1] FOR UPDATE;
    SELECT * INTO v_a FROM public.transacciones WHERE id = par[2];

    IF v_x.id IS NULL THEN
      INSERT INTO resultado_duplicados VALUES (par[1], par[2], 'ya no existe: nada que hacer');
      CONTINUE;
    END IF;
    IF v_a.id IS NULL
       OR v_a.socio_id <> v_x.socio_id OR v_a.concepto <> v_x.concepto OR v_a.valor <> v_x.valor
       OR EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = v_x.id)
       OR NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = v_a.id) THEN
      INSERT INTO resultado_duplicados VALUES (par[1], par[2], 'cambió desde la revisión: no se tocó');
      CONTINUE;
    END IF;

    -- Abono a capital: el préstamo recupera el saldo descontado de más.
    FOR v_ab IN SELECT prestamo_id, capital_pagado FROM public.abonos_prestamos
                 WHERE transaccion_id = v_x.id AND capital_pagado > 0 LOOP
      UPDATE public.prestamos
         SET saldo_pendiente = saldo_pendiente + v_ab.capital_pagado,
             estado = CASE WHEN estado = 'pagado' THEN 'activo' ELSE estado END
       WHERE id = v_ab.prestamo_id;
    END LOOP;

    -- Boletas del pago duplicado (las del pago de la app se quedan).
    DELETE FROM public.actividad_boletas WHERE transaccion_id = v_x.id;

    -- movimientos es un historial inmutable: se deja constancia de la anulación.
    INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
    VALUES (v_x.socio_id, v_x.id,
            CASE WHEN v_x.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
            'ANULACION', v_x.valor, current_date,
            jsonb_build_object('motivo', 'duplicado_excel', 'duplicado_de', v_a.id,
                               'anula_concepto', v_x.concepto, 'anula_tipo', v_x.tipo,
                               'fecha_pago', v_x.fecha_pago, 'fecha_anulacion', now()));

    DELETE FROM public.transacciones WHERE id = v_x.id;  -- sus abonos_prestamos se borran en cascada
    INSERT INTO resultado_duplicados VALUES (par[1], par[2], 'pago del Excel quitado');
  END LOOP;
END $$;

COMMIT;

-- Reporte: qué se hizo con cada pago, préstamo de Keila y búsqueda de
-- duplicados (no debe mostrar filas "Duplicado pendiente").
SELECT 'tx ' || tx_excel || ' (gemelo tx ' || tx_app || ')' AS que, accion AS detalle
  FROM resultado_duplicados
UNION ALL
SELECT 'Préstamo #93 de Keila' AS que,
       'saldo ' || saldo_pendiente || ' · ' || estado AS detalle
  FROM public.prestamos WHERE id = 93
UNION ALL
SELECT 'Duplicado pendiente: ' || s.nombre,
       x.concepto || ' $' || x.valor || ' (tx ' || x.id || ' del Excel ~ tx ' || a.id || ' con banco)'
  FROM public.transacciones x
  JOIN public.transacciones a ON a.socio_id = x.socio_id AND a.concepto = x.concepto AND a.valor = x.valor
   AND a.fila_origen < 0 AND abs(a.fecha_pago - x.fecha_pago) <= 5
   AND EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = a.id)
  JOIN public.socios s ON s.id = x.socio_id
 WHERE x.fila_origen > 0 AND NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.transaccion_id = x.id);
