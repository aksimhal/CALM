// Copy the onnxruntime-web wasm runtime into public/ort so the model runs
// entirely from this site's own files (no CDN request, nothing leaves the page).
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const src = 'node_modules/onnxruntime-web/dist';
const dst = 'public/ort';
mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src)) {
  if (/^ort-wasm-simd-threaded\.(wasm|mjs)$/.test(f)) {
    cpSync(join(src, f), join(dst, f));
  }
}
