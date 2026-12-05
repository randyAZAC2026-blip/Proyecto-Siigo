-- ============================================================
-- Natillera — Andrea Salinas (#1002, retirada): ahorro en cero
--
-- Lo mismo que hace la app con "Poner ahorro en cero": borra sus pagos de
-- AHORRO dejando constancia ANULACION en el historial; su unión con el banco
-- se borra (el movimiento vuelve a pendiente o parcial). Queda inactiva.
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más
-- de una vez.
-- ============================================================

BEGIN;

INSERT INTO public.movimientos (socio_id, transaccion_id, tipo, concepto, valor, fecha, metadata)
SELECT t.socio_id, t.id,
       CASE WHEN t.tipo = 'ingreso' THEN 'egreso' ELSE 'ingreso' END,
       'ANULACION', t.valor, current_date,
       jsonb_build_object('motivo', 'retiro_socio', 'anula_concepto', t.concepto, 'anula_tipo', t.tipo,
                          'fecha_pago', t.fecha_pago, 'periodo_id', t.periodo_id,
                          'extracto_ids', (SELECT COALESCE(jsonb_agg(DISTINCT c.extracto_id), '[]'::jsonb)
                                             FROM public.conciliaciones c WHERE c.transaccion_id = t.id),
                          'fecha_anulacion', now())
  FROM public.transacciones t
 WHERE t.socio_id = 1002 AND t.concepto = 'AHORRO';

DELETE FROM public.transacciones WHERE socio_id = 1002 AND concepto = 'AHORRO';

UPDATE public.socios SET estado = 'inactivo' WHERE id = 1002;

COMMIT;

-- Verificación: ahorro 0 e inactiva.
SELECT nombre, estado, ahorro FROM public.vw_saldo_por_socio WHERE id = 1002;
