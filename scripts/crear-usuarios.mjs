#!/usr/bin/env node
// Genera el valor de POS_INITIAL_USERS (usuarios con clave cifrada) para Netlify.
// Uso: npm run usuarios -- comercial=ClaveTemporal1 administrativo=ClaveTemporal2
// Pega el JSON que imprime en Netlify > Site configuration > Environment variables.
// Es opcional: también puedes usar POS_CLAVE_COMERCIAL y POS_CLAVE_ADMINISTRATIVO.
import {randomUUID, webcrypto} from 'node:crypto';

const ROLES = ['comercial', 'administrativo'];

async function passwordHash(password, salt) {
  const enc = new TextEncoder();
  const key = await webcrypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits({name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256'}, key, 256);
  return [...new Uint8Array(bits)].map(v => v.toString(16).padStart(2, '0')).join('');
}

const pairs = process.argv.slice(2).map(arg => {
  const i = arg.indexOf('=');
  return [arg.slice(0, i).trim().toLowerCase(), arg.slice(i + 1)];
});
if (!pairs.length || pairs.some(([u, p]) => !ROLES.includes(u) || !p)) {
  console.error('Uso: npm run usuarios -- comercial=ClaveTemporal1 administrativo=ClaveTemporal2');
  process.exit(1);
}
const users = [];
for (const [username, password] of pairs) {
  const salt = randomUUID();
  users.push({username, role: username, salt, hash: await passwordHash(password, salt)});
}
console.log(JSON.stringify(users));
