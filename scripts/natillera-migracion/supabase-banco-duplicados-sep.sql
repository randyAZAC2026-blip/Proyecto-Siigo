-- ============================================================
-- Natillera — Banco: quitar 10 movimientos cargados dos veces
--
-- El extracto cargado el 3-dic (sin saldo) volvió a meter movimientos del
-- 2 al 6 de septiembre que ya estaban (#1188–#1199, con saldo). Las copias
-- son #1691–#1700; ninguna está unida a un pago. Se borran solo si siguen
-- sin conciliar y existe su gemelo anterior (misma fecha, monto y
-- descripción). #1701 (1-oct $105.000) NO se toca: es una 2ª transferencia
-- real de ese día. Se puede correr más de una vez.
-- Ejecutar en Supabase → SQL Editor (todo el archivo).
-- ============================================================

DELETE FROM public.movimientos_banco n
 WHERE n.id BETWEEN 1691 AND 1700
   AND n.transaccion_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.conciliaciones c WHERE c.extracto_id = n.id)
   AND EXISTS (SELECT 1 FROM public.movimientos_banco o
                WHERE o.id < n.id AND o.banco = n.banco AND o.fecha = n.fecha
                  AND o.monto = n.monto AND o.descripcion IS NOT DISTINCT FROM n.descripcion
                  AND o.saldo_cuenta IS NOT NULL);

-- Verificación: debe salir vacío (ningún movimiento con copia con y sin saldo).
SELECT fecha, monto, descripcion, array_agg(id ORDER BY id) AS ids
  FROM public.movimientos_banco
 GROUP BY banco, fecha, monto, descripcion
HAVING count(*) FILTER (WHERE saldo_cuenta IS NOT NULL) > 0
   AND count(*) FILTER (WHERE saldo_cuenta IS NULL) > 0;
