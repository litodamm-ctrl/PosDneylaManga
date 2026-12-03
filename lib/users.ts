// Utilidades para administrar usuarios del POS.

/** Clave temporal legible: 16 caracteres aleatorios con prefijo. */
export function temporaryPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'Tmp-' + [...bytes].map(b => alphabet[b % alphabet.length]).join('');
}
