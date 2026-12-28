import { hashPassword } from '../src/admin-auth.js';

const password = process.argv[2] || '';

if (!password) {
  console.error('Usage: node scripts/hash-password.mjs <password>');
  console.error('Contoh: node scripts/hash-password.mjs "password-anda"');
  process.exit(1);
}

console.log(await hashPassword(password));
