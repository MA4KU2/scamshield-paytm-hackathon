import * as esbuild from 'esbuild-wasm';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const port = Number(process.env.PORT || 5173);
const outDir = path.resolve('.dev-dist');
fs.mkdirSync(outDir, { recursive: true });

const ctx = await esbuild.context({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  sourcemap: true,
  format: 'esm',
  jsx: 'automatic',
  outfile: path.join(outDir, 'assets/index.js'),
  external: ['/cotton.svg', '/felt.svg'],
  define: {
    'import.meta.env.VITE_API_URL': JSON.stringify(process.env.VITE_API_URL || 'http://localhost:8000'),
  },
});

await ctx.watch();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/index.html') {
    const html = fs
      .readFileSync('index.html', 'utf8')
      .replace(
        '<script type="module" src="/src/main.tsx"></script>',
        '<link rel="stylesheet" href="/assets/index.css" />\n    <script type="module" src="/assets/index.js"></script>'
      );
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  const candidate = urlPath.startsWith('/assets/')
    ? path.join(outDir, urlPath)
    : path.join('public', urlPath);

  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const ext = path.extname(candidate);
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(candidate).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`ScamShield dev server running at http://localhost:${port}`);
});
