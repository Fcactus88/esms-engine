// Writes dist/: the engine in plain JavaScript, because Node does not run TypeScript inside node_modules.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..'), src = join(root, 'src'), dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
  if (!f.endsWith('.ts')) continue;
  const out = join(dist, f.replace(/\.ts$/, '.js'));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, stripTypeScriptTypes(readFileSync(join(src, f), 'utf8')).replace(/(from '\.{1,2}\/[^']+)\.ts'/g, "$1.js'"));
}
