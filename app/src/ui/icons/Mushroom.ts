import { createLucideIcon } from 'lucide-react';

/**
 * Ícono de hongo (la colección de íconos de la app no trae uno): sombrero, pie y dos manchas, con el mismo trazo de 24×24 y 2 px que los
 * demás para que combine. Se usa en la sección Hongos.
 */
export const Mushroom = createLucideIcon('mushroom', [
  ['path', { d: 'M2 12a10 8 0 0 1 20 0Z', key: 'cap' }],
  ['path', { d: 'M9 12v6a3 3 0 0 0 6 0v-6', key: 'stem' }],
  ['circle', { cx: '8.5', cy: '8', r: '1', key: 'spot1' }],
  ['circle', { cx: '14.5', cy: '6.5', r: '1', key: 'spot2' }],
]);
