/** Parte de la administración que es del digitador; el resto es del contador. */
export const PORCENTAJE_DIGITADOR = 0.2;

/** Divide la administración: 20 % para el digitador y 80 % para el contador. */
export function repartirAdministracion(administracion: number): { digitador: number; contador: number } {
  const digitador = Math.round(administracion * PORCENTAJE_DIGITADOR);
  return { digitador, contador: administracion - digitador };
}

/** "20 %" para los textos. */
export const PCT_DIGITADOR = `${Math.round(PORCENTAJE_DIGITADOR * 100)} %`;
export const PCT_CONTADOR = `${Math.round((1 - PORCENTAJE_DIGITADOR) * 100)} %`;

/**
 * El contador dona a la natillera las multas pagadas y las utilidades sin
 * derecho: no se le pagan y quedan como disponible de la natillera.
 */
export const CONTADOR_DONA_MULTAS_Y_SIN_DERECHO = true;
