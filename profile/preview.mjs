// Local preview: the README in light and dark, side by side, at GitHub's
// README width. Usage: node profile/preview.mjs [port]   (default 4321)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2]) || 4321;
const TYPES = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

// Swap each <picture> for the plain <img> of one mode, so both columns can be
// shown at once whatever the system theme is.
function forMode(html, mode) {
  return html.replace(/<picture>([\s\S]*?)<\/picture>/g, (_, inner) => {
    const dark = /media="\(prefers-color-scheme: dark\)" srcset="([^"]+)"/.exec(inner)?.[1];
    const img = /<img\b[^>]*>/.exec(inner)[0];
    return mode === 'dark' && dark ? img.replace(/src="[^"]+"/, `src="${dark}"`) : img;
  });
}

function page() {
  const md = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Profile cards preview</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;background:#d0d7de;color:#1f2328}
  header{position:sticky;top:0;z-index:2;display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:10px 20px;background:#f6f8fa;border-bottom:1px solid #d0d7de}
  header b{font-size:15px} label{display:flex;gap:6px;align-items:center}
  input[type=number]{width:70px} button{padding:4px 12px;cursor:pointer}
  main{display:flex;flex-wrap:wrap;gap:24px;justify-content:center;padding:24px}
  .pane{border-radius:6px;padding:24px;border:1px solid}
  .pane h2{font-size:12px;font-weight:600;margin:0 0 16px;letter-spacing:.04em;text-transform:uppercase;opacity:.6}
  .light{background:#ffffff;border-color:#d0d7de;color:#1f2328}
  .dark{background:#0d1117;border-color:#30363d;color:#e6edf3}
  .md{width:var(--w)}
  .md p{margin:0 0 16px}
  .md img{max-width:100%;box-sizing:content-box;vertical-align:middle}
  .md a{color:inherit}
</style></head><body>
<header><b>Profile cards preview</b>
  <label>README width <input id="w" type="number" value="838" min="320" max="1280" step="2">px</label>
  <button id="replay">Replay animations</button>
  <span style="opacity:.7">Reduced motion: DevTools &gt; Rendering &gt; Emulate prefers-reduced-motion.</span>
</header>
<main>
  <section class="pane light"><h2>Light</h2><div class="md">${forMode(md, 'light')}</div></section>
  <section class="pane dark"><h2>Dark</h2><div class="md">${forMode(md, 'dark')}</div></section>
</main>
<script>
  const root = document.documentElement, w = document.getElementById('w');
  const set = () => root.style.setProperty('--w', w.value + 'px');
  w.addEventListener('input', set); set();
  document.getElementById('replay').onclick = () => {
    const t = Date.now();
    document.querySelectorAll('.md img').forEach((img) => { img.src = img.src.split('?')[0] + '?t=' + t; });
  };
</script>
</body></html>`;
}

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
      return res.end(page());
    }
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Preview: http://localhost:${PORT}`));
