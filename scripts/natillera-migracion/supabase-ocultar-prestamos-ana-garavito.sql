-- ============================================================
-- Natillera — Quitar de la vista los préstamos de Ana Garavito ($5.000.000)
--
-- Los $5.000.000 que se le descontaban son lo que debe en 5 préstamos:
--   #17  16-abr  $1.000.000 (efectivo; abonó $300.000 → debe $700.000)
--   #141 27-ago  $1.000.000 (banco: TRANSFERENCIAS A NEQUI)
--   #142 27-jul    $300.000 (banco: TRANSFERENCIAS A NEQUI - MARCELA GARAVITO)
--   #150 17-sep  $2.000.000 (banco: TRANSFERENCIA CTA SUC VIRTUAL - DON LUIS GRULON)
--   #151 18-sep  $1.000.000 (banco: TRANSFERENCIA CTA SUC VIRTUAL)
--
-- Se marcan como ocultos (igual que los de Randy y Karina): no se borran de la
-- base, pero salen de Préstamos, deudores y de la liquidación de Ana. Los
-- pagos que hizo (intereses y abonos) no se tocan. Las transferencias del
-- banco siguen registradas, así que el cuadre de caja no cambia.
-- Se puede correr más de una vez.
-- Para devolverlos: UPDATE public.prestamos SET oculto = false
--                    WHERE socio_id = 17 AND id IN (17, 141, 142, 150, 151);
-- ============================================================

UPDATE public.prestamos
   SET oculto = true
 WHERE socio_id = 17 AND id IN (17, 141, 142, 150, 151) AND NOT oculto;

-- Verificación: Ana ya no debe préstamos en la liquidación.
SELECT nombre, deducc_prestamo, neto_a_recibir
  FROM public.vw_liquidacion_anual WHERE id = 17;
