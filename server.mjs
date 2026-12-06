import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE_PORT = Number(process.env.PORT) || 8080;
const SHOULD_OPEN = process.argv.includes('--open') && process.env.NO_OPEN !== '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function createServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/') relPath = '/index.html';

    // Prevent directory traversal outside ROOT_DIR
    const absPath = path.resolve(ROOT_DIR, '.' + relPath);
    if (!absPath.startsWith(ROOT_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403 Forbidden');
      return;
    }

    fs.stat(absPath, (err, stat) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
        return;
      }

      const targetPath = stat.isDirectory() ? path.join(absPath, 'index.html') : absPath;
      const ext = path.extname(targetPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(targetPath).pipe(res);
    });
  });
}

function openDefaultBrowser(url) {
  if (process.platform === 'win32') {
    exec(`cmd /c start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        ips.push({ name, address: info.address });
      }
    }
  }
  return ips;
}

function listenWithFallback(port, maxAttempts = 20) {
  const server = createServer();

  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && maxAttempts > 1) {
      listenWithFallback(port + 1, maxAttempts - 1);
    } else {
      console.error('[Server Error]', err.message);
      process.exit(1);
    }
  });

  server.once('listening', () => {
    const localUrl = `http://localhost:${port}/`;
    const lanIps = getLanIpv4Addresses();
    console.log('====================================================');
    console.log('  Universal Racing 2 Local Server (LAN Ready)');
    console.log(`  PC (Local) : ${localUrl}`);
    if (lanIps.length > 0) {
      for (const ip of lanIps) {
        console.log(`  Mobile LAN : http://${ip.address}:${port}/  (${ip.name})`);
      }
    } else {
      console.log('  Mobile LAN : LAN IPv4 address not detected');
    }
    console.log('  終了するにはこのウィンドウを閉じるか Ctrl+C を押してください');
    console.log('====================================================');
    if (SHOULD_OPEN) {
      openDefaultBrowser(localUrl);
    }
  });

  // Bind 0.0.0.0 so smartphones/tablets on the same Wi-Fi/LAN can connect directly
  server.listen(port, '0.0.0.0');
}

listenWithFallback(BASE_PORT);
