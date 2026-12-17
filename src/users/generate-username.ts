import { randomInt } from 'node:crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const SUFFIX_LENGTH = 6;

// Nombre neutro para quien no elige uno. No sale del mail: el mail solo sirve
// para identificar y el nombre de usuario se ve en público.
export const generateUsername = (): string => {
  let suffix = '';
  for (let i = 0; i < SUFFIX_LENGTH; i++) {
    suffix += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `lector_${suffix}`;
};