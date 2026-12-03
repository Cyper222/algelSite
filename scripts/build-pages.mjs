import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'vite';

await build({ mode: 'pages' });
// GitHub Pages serves directory indexes for deep links, including /algelSite/admin/.
await mkdir('dist/client/admin', { recursive: true });
await copyFile('dist/client/index.html', 'dist/client/admin/index.html');
