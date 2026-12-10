-- ============================================================
-- Natillera — Ana Karina Hernandez no cuenta como socia
--
-- Pasa a tipo 'cuenta_admin' (como "Gastos Bancarios" o "Varios"): no se
-- borra nada de la base (sus préstamos siguen ahí, ocultos), pero deja de
-- aparecer en Liquidación, Socios y aportes, Estado de cuenta, Control de
-- pagos y en la lista para registrar pagos. Tampoco se le cobra
-- administración ni entra en la división de los gastos bancarios (quedan
-- entre 46 socios activos). Se puede correr más de una vez.
-- Para devolverla: UPDATE public.socios SET tipo = 'persona' WHERE id = 1000;
-- ============================================================

UPDATE public.socios
   SET tipo = 'cuenta_admin'
 WHERE id = 1000 AND nombre = 'Ana Karina Hernandez' AND tipo = 'persona';

-- Verificación: ya no aparece en la liquidación y quedan 46 socios activos.
SELECT (SELECT count(*) FROM public.vw_liquidacion_anual WHERE id = 1000) AS karina_en_liquidacion,
       (SELECT count(*) FROM public.socios WHERE tipo = 'persona' AND estado = 'activo') AS socios_activos;
