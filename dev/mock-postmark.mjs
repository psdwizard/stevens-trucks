// Local stand-in for the Postmark API, used only by `wrangler pages dev`.
// Saves each "sent" email to dev/outbox/ instead of sending it anywhere.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'outbox');
fs.mkdirSync(dir, { recursive: true });
const port = Number(process.env.PORT || 8789);

http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    if (req.method !== 'POST' || req.url !== '/email') { res.writeHead(404); return res.end(); }
    let msg = {};
    try { msg = JSON.parse(body); } catch {}
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(dir, `${stamp}.txt`);
    fs.writeFileSync(file, `From: ${msg.From}\nTo: ${msg.To}\nSubject: ${msg.Subject}\n\n${msg.TextBody}\n`);
    console.log(`[mock-postmark] "${msg.Subject}" to ${msg.To} -> ${path.relative(process.cwd(), file)}`);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ErrorCode: 0, Message: 'OK (local mock, nothing sent)', MessageID: stamp }));
  });
}).listen(port, '127.0.0.1', () => console.log(`[mock-postmark] listening on http://127.0.0.1:${port}/email`));
