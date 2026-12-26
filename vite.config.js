import { deflateRawSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { slimThree } from './slim-three.js';

// Last step of the build: the inlined script is stored compressed and unpacked by the browser itself (DecompressionStream),
// which cuts the single file to roughly half. Nothing is fetched and nothing else changes. PLAIN=1 leaves this step out.
const pack = () => ({ name: 'pack', closeBundle() {
  const f = new URL('./dist/index.html', import.meta.url), h = readFileSync(f, 'utf8'), m = h.match(/<script type="module"[^>]*>([\s\S]*?)<\/script>/); if (!m) throw new Error('no inlined script found');
  const z = deflateRawSync(Buffer.from(m[1]), { level: 9 }).toString('base64');
  const boot = `<script id="z" type="text/plain">${z}</script><script type="module">try{const b=Uint8Array.from(atob(document.getElementById('z').textContent),c=>c.charCodeAt(0)),s=document.createElement('script');s.type='module';s.textContent=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();document.head.append(s)}catch(e){document.querySelector('#load span').textContent='This browser is too old to open the model. It needs Safari 16.4, Chrome 103 or Firefox 113, or newer.'}</script>`;
  const out = h.replace(m[0], '').replace('</body>', () => boot + '</body>'); writeFileSync(f, out);
  console.log(`dist/index.html  script ${(m[1].length / 1024).toFixed(0)} KB, whole file ${(Buffer.byteLength(out) / 1024).toFixed(0)} KB`);
} });

export default defineConfig(({ command }) => ({
  base: './',
  plugins: [command === 'build' && slimThree(), viteSingleFile({ removeViteModuleLoader: true }), command === 'build' && !process.env.PLAIN && pack()],
  build: { target: 'es2022', cssCodeSplit: false },
}));
