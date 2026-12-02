-- ============================================================
-- Natillera — Marcar un pago como "pendiente revisar"
--
-- Andres Arango (Robin) hizo dos transferencias de $60.000 el 30-oct: la
-- #1618 (tx 1364) cubre sus 2 boletas de la Rifa 30 de octubre; la #1619
-- (tx 1602) quedó como Actividades y queda pendiente de revisar.
-- Solo agrega la nota (no cambia valores). La marca se ve en Estado de
-- cuenta → Movimientos. Se puede correr más de una vez.
-- ============================================================

UPDATE public.transacciones
   SET notas = 'PENDIENTE REVISAR: 2ª transferencia de $60.000 del 30-oct (la otra cubre la Rifa 30 de octubre). '
               || COALESCE(notas, '')
 WHERE id = 1602 AND COALESCE(notas, '') NOT LIKE 'PENDIENTE REVISAR%';

SELECT id, concepto, valor, fecha_pago, notas FROM public.transacciones WHERE id = 1602;
