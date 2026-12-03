// Utilidades para administrar usuarios del POS.

// Sin letras ni números que se confunden (0/o, 1/l/i) y solo minúsculas: se dicta y se escribe fácil, también en el celular.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Clave temporal legible, p. ej. «k7mp-x3qa-r9tw» (12 caracteres al azar, ~59 bits). */
export function temporaryPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map(b => ALPHABET[b % ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/** Clave temporal escrita por el administrativo: 8 a 72 caracteres, sin espacios al inicio o al final. */
export function validTemporary(value: string) {
  return value.length >= 8 && value.length <= 72 && value.trim() === value;
}
