-- ============================================================
-- Natillera — Préstamos "fantasma" de la migración
--
-- Al importar el Excel, un abono sin préstamo activo en ese momento creó un
-- préstamo "sombra" de monto $0. Después el préstamo real se registró en la
-- app, pero el abono quedó colgado del fantasma, y al guardar un abono nuevo
-- la base elegía el fantasma (el activo más reciente, con saldo 0).
--
-- Este script pasa cada abono del fantasma al préstamo real del socio: el
-- activo con monto > 0 desembolsado en o antes de la fecha del abono (el más
-- reciente de esos). El saldo del préstamo real baja por el capital movido y,
-- si llega a 0, queda pagado. El fantasma vacío se elimina.
--
-- No se mueve un abono si el socio no tiene un préstamo anterior al abono o si
-- el capital supera el saldo: queda como está y sale en el reporte del final.
--
-- Ejecutar en Supabase → SQL Editor (todo el archivo). Se puede correr más de
-- una vez: la segunda vez no encuentra nada que mover.
-- ============================================================

BEGIN;

DO $$
DECLARE
  a      record;
  v_dest record;
BEGIN
  FOR a IN
    SELECT ab.id, ab.capital_pagado, ab.fecha_abono, f.socio_id
      FROM public.abonos_prestamos ab
      JOIN public.prestamos f ON f.id = ab.prestamo_id
     WHERE f.estado = 'activo' AND f.monto_prestado = 0
     ORDER BY ab.fecha_abono, ab.id
  LOOP
    SELECT * INTO v_dest
      FROM public.prestamos p
     WHERE p.socio_id = a.socio_id AND p.estado = 'activo' AND p.monto_prestado > 0
       AND p.fecha_desembolso <= a.fecha_abono
     ORDER BY p.fecha_desembolso DESC, p.id DESC
     LIMIT 1 FOR UPDATE;

    IF v_dest.id IS NULL OR a.capital_pagado > v_dest.saldo_pendiente THEN
      v_dest := NULL;
      CONTINUE;  -- se reporta al final
    END IF;

    UPDATE public.abonos_prestamos SET prestamo_id = v_dest.id WHERE id = a.id;
    UPDATE public.prestamos
       SET saldo_pendiente = saldo_pendiente - a.capital_pagado,
           estado = CASE WHEN saldo_pendiente - a.capital_pagado <= 0 THEN 'pagado' ELSE estado END
     WHERE id = v_dest.id;
    v_dest := NULL;
  END LOOP;

  -- Fantasmas que quedaron sin abonos.
  DELETE FROM public.prestamos f
   WHERE f.estado = 'activo' AND f.monto_prestado = 0
     AND NOT EXISTS (SELECT 1 FROM public.abonos_prestamos ab WHERE ab.prestamo_id = f.id);
END $$;

COMMIT;

-- Reporte: préstamos activos y pagados de los socios que tenían fantasma.
-- Los que digan "fantasma" no se pudieron mover: revísalos a mano.
SELECT s.nombre AS socio, p.id AS prestamo, p.fecha_desembolso, p.monto_prestado, p.saldo_pendiente, p.estado,
       CASE WHEN p.monto_prestado = 0 THEN 'fantasma: sin préstamo anterior al abono' ELSE '' END AS nota
  FROM public.prestamos p JOIN public.socios s ON s.id = p.socio_id
 WHERE s.nombre IN ('Cristina Cossio', 'Dennis Petro', 'Jairo Zumara', 'Keila Mejia',
                    'Martha Lucía - Juliana TAT', 'Mateo', 'Natalia TAT')
 ORDER BY s.nombre, p.fecha_desembolso;
