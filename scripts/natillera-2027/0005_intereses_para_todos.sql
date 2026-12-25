-- ============================================================
-- Natillera 2027 — Los intereses de los préstamos son de TODOS los socios.
--
-- Decisión: "los intereses se reparten entre todos", con préstamos del
-- fondo común y reparto según el ahorro, mes a mes (igual que la rifa y las
-- multas, y como en 2026).
-- Antes decía 'prestamistas' (solo para quien prestaba su propio ahorro).
-- Solo cambia la regla del ciclo 2027. No toca datos de 2026.
-- Se puede correr varias veces.
-- ============================================================

BEGIN;

ALTER TABLE natillera2027.reglas_ciclo
  DROP CONSTRAINT IF EXISTS reglas_ciclo_intereses_para_check;

UPDATE natillera2027.reglas_ciclo
   SET intereses_para = 'socios', actualizado_en = now()
 WHERE intereses_para IS DISTINCT FROM 'socios';

ALTER TABLE natillera2027.reglas_ciclo
  ADD CONSTRAINT reglas_ciclo_intereses_para_check CHECK (intereses_para IN ('socios'));

COMMENT ON COLUMN natillera2027.reglas_ciclo.intereses_para IS
  'socios: los intereses de préstamos se reparten entre todos los socios según el ahorro, mes a mes.';

-- Verificación: debe quedar todo en 'socios'.
DO $v$
BEGIN
  IF EXISTS (SELECT 1 FROM natillera2027.reglas_ciclo WHERE intereses_para <> 'socios') THEN
    RAISE EXCEPTION 'Quedó una regla con intereses_para distinto de socios';
  END IF;
END $v$;

COMMIT;
