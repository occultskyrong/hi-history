import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.HSA_HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT 必须是 1—65535 之间的整数');
}

const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.webp', 'image/webp'],
]);

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(text);
}

function resolveRequestPath(pathname) {
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (relativePath !== 'index.html' && !relativePath.startsWith('data/')) return null;
  const filePath = resolve(SITE_ROOT, relativePath);
  if (filePath !== SITE_ROOT && !filePath.startsWith(`${SITE_ROOT}${sep}`)) return null;
  return filePath;
}

const server = createServer(async (request, response) => {
  if (!request.url) return sendText(response, 400, '请求地址无效');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return sendText(response, 405, '仅支持 GET 和 HEAD');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    return sendText(response, 400, '请求地址无效');
  }

  if (pathname.includes('\0')) return sendText(response, 400, '请求地址无效');
  const filePath = resolveRequestPath(pathname);
  if (!filePath) return sendText(response, 403, '禁止访问非公开文件');

  let fileStats;
  try {
    fileStats = await stat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      return sendText(response, 404, '未找到文件');
    }
    console.error(error);
    return sendText(response, 500, '读取文件失败');
  }

  if (!fileStats.isFile()) return sendText(response, 404, '未找到文件');

  response.writeHead(200, {
    'Cache-Control': 'no-cache',
    'Content-Length': fileStats.size,
    'Content-Type': contentTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  });

  if (request.method === 'HEAD') return response.end();
  const stream = createReadStream(filePath);
  stream.on('error', (error) => {
    console.error(error);
    response.destroy(error);
  });
  stream.pipe(response);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，可使用 PORT=其他端口 npm start`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(`HSA 已启动：http://${HOST}:${PORT}`);
});
