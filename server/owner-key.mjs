import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const project = fileURLToPath(new URL('../', import.meta.url));
const data = resolve(process.env.ANGELINA_DATA_DIR || join(project, '.local'));
const keyFile = join(data, 'owner-access.txt');
const verifierFile = join(project, 'server', 'owner-config.mjs');
const action = process.argv[2] || 'show';

if (action === 'show') {
  if (!existsSync(keyFile)) throw new Error('В этой копии нет ключа. Для нового развёртывания выполните node server/owner-key.mjs rotate.');
  process.stdout.write(readFileSync(keyFile, 'utf8'));
} else if (action === 'rotate' || action === 'init') {
  if (action === 'init' && existsSync(verifierFile)) {
    throw new Error('Владелец уже настроен. Для замены ключа используйте rotate.');
  }
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const key = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(key).digest('hex');
  writeFileSync(keyFile, key + '\n', { mode: 0o600 });
  writeFileSync(verifierFile, '// Server-only verifier for a random 256-bit owner key.\nexport const ownerVerifier = "' + hash + '";\n');
  console.log('Ключ сохранён локально; команда show выводит его владельцу. Для применения на хостинге пересоберите и разместите проект.');
} else {
  throw new Error('Доступные команды: init, show, rotate.');
}
