// AM Premium v2 — send-link + verify-link dalam SATU file (hemat slot Serverless Function).
// Panggil: POST /api/am2  { action: "send", email }
//          POST /api/am2  { action: "verify", email, magicLink, cookie, fp }
import crypto from 'node:crypto';

const BASE = 'https://am.noxxyrorr.biz.id';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Kunci akses VIP yang diminta server am.noxxyrorr.biz.id untuk panggilan API langsung.
const VIP_KEY = 'F4YK4L-100-7E32-631F';

// Prefix Order ID custom: tt?xyzyanxxc-***-*** (*** = 3 karakter acak)
const ORDER_PREFIX = 'tt?xyzyanxxc';
function genOrderId() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const seg = () => { const a = crypto.randomBytes(3); let s = ''; for (let i = 0; i < 3; i++) s += alphabet[a[i] % alphabet.length]; return s; };
  return `${ORDER_PREFIX}-${seg()}-${seg()}`;
}

const hdr = (fp) => ({
  'Content-Type': 'application/json',
  Accept: 'application/json, text/plain, */*',
  Origin: BASE,
  Referer: BASE + '/',
  'User-Agent': UA,
  'X-Device-FP': fp,
  'X-VIP-Key': VIP_KEY,
});

async function call(path, fp, body) {
  const r = await fetch(BASE + path, { method: 'POST', headers: hdr(fp), body: JSON.stringify(body) });
  const txt = await r.text();
  let data = null;
  try { data = JSON.parse(txt); } catch (e) {}
  return { status: r.status, data, txt };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (code, message) => res.status(code).json({ ok: false, message });
  if (req.method !== 'POST') return fail(405, 'Gunakan POST.');

  try {
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    b = b || {};
    const action = String(b.action || '').toLowerCase();
    const email = String(b.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Format email tidak valid.');

    let out;
    if (action === 'send') {
      const fp = crypto.randomBytes(16).toString('hex');
      const orderId = genOrderId();
      out = await call('/api/send-link', fp, { email, orderId });
      if (!out.data) return fail(502, out.status === 403 ? 'Server AM menolak (bot-challenge Cloudflare, HTTP 403).' : 'Respons AM bukan JSON (HTTP ' + out.status + ').');
      if (!out.data.ok) return fail(out.status >= 400 ? out.status : 400, out.data.message || 'Gagal kirim link.');
      return res.status(200).json({ ok: true, email, cookie: out.data.cookie || null, fp, orderId, message: out.data.message || null });
    }

    if (action === 'verify') {
      const magicLink = String(b.magicLink || '').trim();
      if (!/^https?:\/\//i.test(magicLink)) return fail(400, 'Link tidak valid (harus http/https).');
      const fp = String(b.fp || '').trim();
      if (!fp) return fail(400, 'Sesi tidak ditemukan. Kirim magic link dulu.');
      const orderId = String(b.orderId || '').trim() || genOrderId();
      const body = { email, magicLink, cookie: b.cookie || null, orderId };
      out = await call('/api/verify-link', fp, body);
      if (!out.data) return fail(502, out.status === 403 ? 'Server AM menolak (bot-challenge Cloudflare, HTTP 403).' : 'Respons AM bukan JSON (HTTP ' + out.status + ').');
      if (!out.data.ok) return fail(out.status >= 400 ? out.status : 400, out.data.message || 'Verifikasi gagal.');
      // Pastikan orderId custom kita yang tampil ke user, bukan bawaan server AM (kalau ada).
      const result = { ...out.data };
      if (result.userData && typeof result.userData === 'object') {
        result.userData = { ...result.userData, orderId };
      } else {
        result.orderId = orderId;
      }
      return res.status(200).json(result);
    }

    return fail(400, 'action harus "send" atau "verify".');
  } catch (e) {
    return fail(500, e.message || 'Terjadi kesalahan.');
  }
}
