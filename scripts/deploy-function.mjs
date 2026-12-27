// Deploys supabase/functions/hop through the management API (no CLI or Docker).
import fs from 'node:fs';
import path from 'node:path';
import { root, supabaseAdmin } from './env.mjs';

const form = new FormData();
form.append('metadata', JSON.stringify({ name: 'hop', entrypoint_path: 'index.ts', verify_jwt: false }));
form.append('file', new Blob([fs.readFileSync(path.join(root, 'supabase/functions/hop/index.ts'))], { type: 'application/typescript' }), 'index.ts');
const out = await supabaseAdmin('/functions/deploy?slug=hop', { method: 'POST', body: form });
console.log(`deployed hop v${out.version}`);
