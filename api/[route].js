// api/[route].js — SATU Serverless Function untuk semua endpoint /api/<nama>.
// Vercel Hobby dibatasi 12 function per deployment; semua endpoint lama digabung di sini
// supaya hanya memakai 1 slot (+ am2.mjs yang tetap terpisah).
//
// Endpoint (URL tidak berubah, frontend tetap memanggil /api/<nama> seperti biasa):
//   igdl, mediadown, meme-ketagihan, removebg, shop, skiplink,
//   tiktok-sticker, to-url, ytm-lyrics, ytm-search, iloveimg, dl (BARU: proxy unduh langsung)
//
// Menambah fitur baru = tambah 1 entri di objek ROUTES di bagian bawah. Tidak makan slot lagi.

process.env.REMOVEBG_CACHE_DIR = process.env.REMOVEBG_CACHE_DIR || '/tmp/removebg';
const dns = require('node:dns').promises;
const net = require('node:net');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

// ───────────── /api/dl — unduh langsung (tanpa buka tab baru) ─────────────
// GET /api/dl?url=<link media>&name=<nama file tanpa ekstensi>
// Server mengambil file lalu mengirimnya dengan "Content-Disposition: attachment",
// jadi browser langsung mengunduh dan halaman tidak pindah / tidak buka tab baru.
const r_dl = (() => {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'weba', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf' };

  function privateIp(ip) {
    if (net.isIPv4(ip)) {
      const [a, b] = ip.split('.').map(Number);
      return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
    }
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80')) return true;
    const m = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? privateIp(m[1]) : false;
  }
  async function assertPublic(u) {
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Protokol tidak diizinkan.');
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Host tidak diizinkan.');
    if (net.isIP(host)) { if (privateIp(host)) throw new Error('Host tidak diizinkan.'); return; }
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error('Host tidak diizinkan.');
  }
  const cleanName = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);

  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (c, m) => res.status(c).json({ status: false, message: m });
    if (req.method !== 'GET') return fail(405, 'Pakai GET');
    let u;
    try { u = new URL(String((req.query && req.query.url) || '').trim()); } catch (e) { return fail(400, 'URL tidak valid.'); }
    try {
      let r = null;
      for (let i = 0; i < 5; i++) {
        await assertPublic(u);
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 20000);
        try {
          r = await fetch(u.href, { redirect: 'manual', signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: '*/*', Referer: u.origin + '/' } });
        } finally { clearTimeout(t); }
        const loc = r.headers.get('location');
        if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u); continue; }
        break;
      }
      if (!r || !r.ok || !r.body) return fail(502, 'Sumber media menolak (HTTP ' + (r ? r.status : '-') + ').');
      const ct = (r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      if (ct === 'text/html' || ct === 'application/json') return fail(502, 'Link ini bukan file media langsung.');

      let name = cleanName(req.query.name) || 'media';
      if (!/\.[a-z0-9]{2,4}$/i.test(name)) {
        const fromUrl = (u.pathname.match(/\.([a-z0-9]{2,4})$/i) || [])[1];
        name += '.' + (EXT[ct] || (fromUrl ? fromUrl.toLowerCase() : 'bin'));
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', ct);
      res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const len = r.headers.get('content-length');
      if (len && !r.headers.get('content-encoding')) res.setHeader('Content-Length', len);
      await pipeline(Readable.fromWeb(r.body), res);
    } catch (e) {
      if (!res.headersSent) return fail(e && e.name === 'AbortError' ? 504 : 502, e && e.name === 'AbortError' ? 'Sumber media terlalu lama merespons.' : (e.message || 'Gagal mengunduh.'));
      try { res.destroy(); } catch (_) {}
    }
  }
  return handler;
})();

// ───────────── /api/igdl ─────────────
const r_igdl = (() => {
// api/igdl.mjs
// Instagram Downloader (video / foto / carousel) — ESM + native fetch (tanpa axios),
// sama polanya dengan api/am-send-link.mjs. GET /api/igdl?url=https://www.instagram.com/p/xxxx/
// Parser diambil dari snippet Instagram Downloader.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IG_HOST = /^(?:[a-z0-9-]+\.)?instagram\.com$/i;

function extractShortcode(inputUrl) {
  const m = String(inputUrl || '').match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function unescapeIgString(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
    .replace(/\\n/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\\u([\dA-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function collectJsonObjects(root, maxNodes = 4000) {
  const results = [];
  const queue = [root];
  const seen = new Set();
  let count = 0;

  while (queue.length > 0 && count < maxNodes) {
    const curr = queue.shift();
    count++;
    if (!curr || typeof curr !== "object" || seen.has(curr)) continue;
    seen.add(curr);
    results.push(curr);

    if (Array.isArray(curr)) {
      for (let i = 0; i < curr.length; i++) {
        if (curr[i] && typeof curr[i] === "object") queue.push(curr[i]);
      }
    } else {
      for (const key of Object.keys(curr)) {
        const val = curr[key];
        if (val && typeof val === "object") queue.push(val);
      }
    }
  }
  return results;
}

function findBestMediaNode(html) {
  const scriptRegex = /<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const candidates = [];
  let match;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      const objs = collectJsonObjects(parsed);
      for (const obj of objs) {
        if (
          obj &&
          typeof obj === "object" &&
          (obj.edge_sidecar_to_children ||
            obj.carousel_media ||
            obj.display_url ||
            obj.video_url ||
            Array.isArray(obj.video_versions) ||
            Array.isArray(obj.image_versions2?.candidates))
        ) {
          candidates.push(obj);
        }
      }
    } catch (_) {}
  }

  candidates.sort((a, b) => {
    const scoreA =
      (a.edge_sidecar_to_children?.edges?.length || a.carousel_media?.length || 0) * 10 +
      (a.video_url || a.video_versions ? 5 : 0) +
      (a.display_url || a.image_versions2 ? 2 : 0);
    const scoreB =
      (b.edge_sidecar_to_children?.edges?.length || b.carousel_media?.length || 0) * 10 +
      (b.video_url || b.video_versions ? 5 : 0) +
      (b.display_url || b.image_versions2 ? 2 : 0);
    return scoreB - scoreA;
  });

  return candidates[0] || null;
}

function getBestImageUrl(node) {
  if (!node || typeof node !== "object") return null;
  const candidates = node.image_versions2?.candidates;
  if (Array.isArray(candidates) && candidates.length > 0) {
    const sorted = [...candidates].sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return unescapeIgString(sorted[0].url);
  }
  if (typeof node.display_url === "string" && node.display_url) {
    return unescapeIgString(node.display_url);
  }
  return null;
}

function getBestVideoUrl(node) {
  if (!node || typeof node !== "object") return null;
  if (typeof node.video_url === "string" && node.video_url) {
    return unescapeIgString(node.video_url);
  }
  const versions = node.video_versions;
  if (Array.isArray(versions) && versions.length > 0) {
    const sorted = [...versions].sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return unescapeIgString(sorted[0].url);
  }
  return null;
}

function getDuration(node) {
  if (!node || typeof node !== "object") return 0;
  if (typeof node.video_duration === "number") return node.video_duration;
  if (typeof node.duration === "number") return node.duration;
  return 0;
}

function extractCaption(node, html) {
  const edgeText = node?.edge_media_to_caption?.edges?.[0]?.node?.text;
  if (typeof edgeText === "string" && edgeText.trim()) return edgeText.trim();

  if (typeof node?.caption === "string" && node.caption.trim()) return node.caption.trim();
  if (typeof node?.caption?.text === "string" && node.caption.text.trim()) return node.caption.text.trim();

  const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["']/i);
  if (ogDesc?.[1]) {
    const decoded = unescapeIgString(ogDesc[1]).trim();
    const quoted = decoded.match(/:\s*["“]([\s\S]*?)["”]\s*$/);
    return quoted ? quoted[1].trim() : decoded;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return titleMatch?.[1] ? unescapeIgString(titleMatch[1]).trim() : "";
}

function extractCreator(node, html) {
  const ownerUsername =
    node?.owner?.username ||
    node?.user?.username ||
    node?.caption?.user?.username ||
    "";
  if (ownerUsername) return ownerUsername;

  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([\s\S]*?)["']/i);
  if (ogTitle?.[1]) {
    const decoded = unescapeIgString(ogTitle[1]).trim();
    const userMatch = decoded.match(/^([^\s(]+)\s+on Instagram/i) || decoded.match(/\(@([^)]+)\)/);
    if (userMatch?.[1]) return userMatch[1].replace(/^@/, "").trim();
  }
  return "";
}

function buildMediaList(node, html) {
  const media = [];

  const sidecarEdges = node?.edge_sidecar_to_children?.edges;
  if (Array.isArray(sidecarEdges) && sidecarEdges.length > 0) {
    for (const edge of sidecarEdges) {
      const child = edge?.node;
      if (!child) continue;
      const isVideo = Boolean(child.is_video || child.video_url || Array.isArray(child.video_versions));
      const videoUrl = getBestVideoUrl(child);
      const imageUrl = getBestImageUrl(child);
      if (isVideo && videoUrl) {
        media.push({
          type: "video",
          url: videoUrl,
          duration: getDuration(child)
        });
      } else if (imageUrl) {
        media.push({
          type: "image",
          url: imageUrl,
          duration: 0
        });
      }
    }
    if (media.length > 0) return media;
  }

  const carouselItems = node?.carousel_media;
  if (Array.isArray(carouselItems) && carouselItems.length > 0) {
    for (const item of carouselItems) {
      if (!item) continue;
      const videoUrl = getBestVideoUrl(item);
      const imageUrl = getBestImageUrl(item);
      const isVideo = Boolean(item.media_type === 2 || videoUrl);
      if (isVideo && videoUrl) {
        media.push({
          type: "video",
          url: videoUrl,
          duration: getDuration(item)
        });
      } else if (imageUrl) {
        media.push({
          type: "image",
          url: imageUrl,
          duration: 0
        });
      }
    }
    if (media.length > 0) return media;
  }

  const singleVideo = getBestVideoUrl(node);
  const singleImage = getBestImageUrl(node);
  if (singleVideo) {
    media.push({
      type: "video",
      url: singleVideo,
      duration: getDuration(node)
    });
  } else if (singleImage) {
    media.push({
      type: "image",
      url: singleImage,
      duration: 0
    });
  }

  if (media.length === 0 && typeof html === "string") {
    const ogVideo = html.match(/<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([\s\S]*?)["']/i);
    const ogImage = html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([\s\S]*?)["']/i);
    if (ogVideo?.[1]) {
      media.push({
        type: "video",
        url: unescapeIgString(ogVideo[1]),
        duration: 0
      });
    } else if (ogImage?.[1]) {
      media.push({
        type: "image",
        url: unescapeIgString(ogImage[1]),
        duration: 0
      });
    }
  }

  return media;
}

// Fallback: halaman embed publik (sering tetap terbuka walau halaman utama kena login wall)
function parseEmbed(html) {
  let node = null;
  const m = html.match(/"contextJSON":"((?:\\.|[^"\\])*)"/);
  if (m) {
    try {
      const json = JSON.parse(JSON.parse('"' + m[1] + '"'));
      node = json?.context?.media || json?.gql_data?.shortcode_media || null;
    } catch (_) {}
  }
  let media = node ? buildMediaList(node, '') : [];
  if (media.length === 0) {
    const img = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i);
    if (img?.[1]) media = [{ type: 'image', url: unescapeIgString(img[1]).replace(/&amp;/g, '&'), duration: 0 }];
  }
  return { node, media };
}

async function getHtml(url, extra = {}) {
  const r = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      ...extra
    }
  });
  return { status: r.status, html: await r.text() };
}

async function scrape(targetUrl) {
  const shortcode = extractShortcode(targetUrl);
  if (!shortcode) return { ok: false, status: 400, error: 'Shortcode postingan Instagram tidak ditemukan pada URL' };

  let lastStatus = 0;

  // 1) halaman utama
  try {
    const { status, html } = await getHtml(`https://www.instagram.com/p/${shortcode}/`);
    lastStatus = status;
    if (status < 400 && html) {
      const node = findBestMediaNode(html);
      const media = buildMediaList(node, html);
      if (media.length > 0) {
        const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([\s\S]*?)["']/i);
        return {
          ok: true,
          data: {
            shortcode,
            title: extractCaption(node, html),
            creator: extractCreator(node, html),
            thumbnail: getBestImageUrl(node) || (ogImg?.[1] ? unescapeIgString(ogImg[1]) : '') || media.find(x => x.type === 'image')?.url || '',
            durasi: getDuration(node) || media.reduce((s, x) => s + (x.duration || 0), 0),
            media
          }
        };
      }
    }
  } catch (_) {}

  // 2) fallback embed
  try {
    const { status, html } = await getHtml(`https://www.instagram.com/p/${shortcode}/embed/captioned/`, { Referer: 'https://www.instagram.com/' });
    lastStatus = status || lastStatus;
    if (status < 400 && html) {
      const { node, media } = parseEmbed(html);
      if (media.length > 0) {
        const cap = node?.edge_media_to_caption?.edges?.[0]?.node?.text || '';
        return {
          ok: true,
          data: {
            shortcode,
            title: String(cap).trim() || extractCaption(node, html),
            creator: node?.owner?.username || extractCreator(node, html),
            thumbnail: getBestImageUrl(node) || media.find(x => x.type === 'image')?.url || '',
            durasi: getDuration(node) || media.reduce((s, x) => s + (x.duration || 0), 0),
            media
          }
        };
      }
    }
  } catch (_) {}

  return {
    ok: false,
    status: 502,
    error: `Instagram tidak mengembalikan media (HTTP ${lastStatus || '-'}). Postingan private/dihapus, atau Instagram memblokir IP server.`
  };
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ status: false, message: 'Method not allowed' });
  }
  const url = String((req.query && req.query.url) || '').trim();
  let host = '';
  try { host = new URL(url).hostname; } catch (_) {}
  if (!IG_HOST.test(host)) {
    return res.status(400).json({ status: false, message: 'Link Instagram tidak valid' });
  }
  try {
    const r = await scrape(url);
    if (!r.ok) return res.status(r.status).json({ status: false, message: r.error });
    return res.status(200).json({ status: true, data: r.data });
  } catch (e) {
    return res.status(502).json({ status: false, message: e?.message || 'Gagal mengambil data Instagram' });
  }
}

  return handler;
})();

// ───────────── /api/mediadown ─────────────
const r_mediadown = (() => {
// api/mediadown.js  (Vercel serverless) - scraper MediaDown (sumber: XvnSynC)
// GET /api/mediadown?url=<link sosmed>
const SOURCE = 'https://mediadownn.vercel.app/';
const HEADERS = {
  'Accept': 'application/json, text/plain, */*',
  'Referer': SOURCE,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};
const isUrl = v => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
function pick(sources, keys) {
  for (const s of sources) {
    if (!s || typeof s !== 'object') continue;
    for (const k of keys) { const v = s[k]; if (v !== undefined && v !== null && String(v).trim() !== '') return v; }
  }
  return null;
}
function normalize(sources, input) {
  const list = [], seen = new Set();
  const push = (type, quality, ext, url) => {
    if (!isUrl(url)) return;
    const u = url.trim();
    if (u === input || seen.has(u)) return;
    seen.add(u);
    list.push({ type: type || 'media', quality: quality || null, extension: ext || null, url: u });
  };
  for (const s of sources) {
    if (!s || typeof s !== 'object') continue;
    if (Array.isArray(s.formats)) for (const f of s.formats) {
      if (f && typeof f === 'object') push(f.type || f.kind || f.media_type, f.quality || f.resolution, f.extension || f.ext || f.format, f.downloadUrl || f.download_url || f.url || f.link);
    }
    for (const key of ['media', 'medias', 'links', 'items']) {
      if (!Array.isArray(s[key])) continue;
      for (const it of s[key]) {
        if (typeof it === 'string') push('media', null, null, it);
        else if (it && typeof it === 'object') push(it.type || it.kind || it.media_type, it.quality || it.resolution, it.extension || it.ext || it.format, it.downloadUrl || it.download_url || it.url || it.link);
      }
    }
  }
  if (!list.length) {
    push(pick(sources, ['media_type', 'mediaType', 'type', 'kind']) || 'media', pick(sources, ['quality', 'resolution']), pick(sources, ['extension', 'ext', 'format']),
      pick(sources, ['downloadUrl', 'download_url', 'video_url', 'videoUrl', 'media_url', 'mediaUrl', 'hd', 'sd', 'url', 'link']));
  }
  return list;
}
function platformOf(u, explicit) {
  if (explicit && String(explicit).trim()) return String(explicit).trim().toLowerCase();
  u = String(u || '').toLowerCase();
  if (u.includes('instagram.com')) return 'instagram';
  if (u.includes('tiktok.com')) return 'tiktok';
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
  if (u.includes('twitter.com') || u.includes('x.com')) return 'twitter';
  if (u.includes('facebook.com') || u.includes('fb.watch')) return 'facebook';
  return null;
}
const handler = async (req, res) => {
  try {
    const target = String((req.query && req.query.url) || '').trim();
    if (!isUrl(target)) return res.status(400).json({ status: false, message: 'URL media sosial tidak valid.' });
    const r = await fetch(`${SOURCE}api/download?url=${encodeURIComponent(target)}`, { headers: HEADERS, signal: AbortSignal.timeout(25000) });
    if (!r.ok) return res.status(502).json({ status: false, message: `API sumber gagal (HTTP ${r.status}).` });
    const raw = await r.json().catch(() => null);
    if (!raw || typeof raw !== 'object') return res.status(502).json({ status: false, message: 'Respons API tidak valid.' });
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    const c = [obj(raw.result), obj(raw.data), raw].filter(Boolean);
    const data = {
      platform: platformOf(target, pick(c, ['platform', 'source_platform'])),
      author: pick(c, ['author', 'creator', 'username', 'channel']),
      title: pick(c, ['title', 'caption', 'desc', 'description', 'name']),
      thumbnail: pick(c, ['thumbnail', 'thumb', 'cover', 'image', 'poster']),
      media: normalize(c, target)
    };
    if (!data.media.length && !data.title && !data.thumbnail) return res.status(404).json({ status: false, message: 'Link media tidak ditemukan.' });
    res.status(200).json({ status: true, data });
  } catch (e) {
    res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};

  return handler;
})();

// ───────────── /api/meme-ketagihan ─────────────
const r_meme_ketagihan = (() => {
const generateCanvas = (...a) => require('../lib/canvas-memeKetagihan.js').generateCanvas(...a);
const handler = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    let b = req.body;
    if (typeof b === 'string') b = JSON.parse(b || '{}');
    const title = String(b?.title || '').trim().slice(0, 120);
    const description = String(b?.description || '').trim().slice(0, 300);
    if (!title) return res.status(400).json({ status: false, message: 'Judul wajib diisi' });
    const buf = await generateCanvas({ title, description, format: 'png' });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
};

  return handler;
})();

// ───────────── /api/removebg ─────────────
const r_removebg = (() => {
// api/removebg.js — Remove BG v1 + v2 dalam SATU file (hemat slot Serverless Function)
//   v1 (lokal, model lite)  : POST /api/removebg            body: gambar mentah -> { status, image(base64), width, height, ... }
//   v2 (EZRemove AI)        : POST /api/removebg?v=2        body: gambar mentah -> { status, job_id }
//                             GET  /api/removebg?v=2&job=ID                     -> { status, state:'processing'|'done', url }
process.env.REMOVEBG_CACHE_DIR = process.env.REMOVEBG_CACHE_DIR || '/tmp/removebg';

// ── v2 config (sumber: XvnSynC, EZRemove AI) ──
const BASE = 'https://api.ezremove.ai/api/ez-remove/v3/background-remove';
const SERIAL = '5382f8a0338a3262b3c04d5aa3633396';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36';

async function readBody(req, maxBytes) {
  const b = req.rawBody || Buffer.alloc(0);
  if (b.length > maxBytes) throw new Error('File terlalu besar');
  return b;
}

// ── v1: engine lokal ──
async function handleV1(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  const { removeBackground } = require('../lib/scrape-removebg.js'); // lazy: v2 tidak ikut memuat model
  const buf = await readBody(req, 4.4 * 1024 * 1024);
  if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
  const t0 = Date.now();
  const r = await removeBackground(
    { buffer: buf, base64: buf.toString('base64'), filename: 'image.jpg' },
    { engine: 'local', model: process.env.REMOVEBG_MODEL || 'lite', keepBase64: true }
  );
  const o = r.data.output;
  return res.json({ status: true, image: o.image_base64, width: o.width, height: o.height, ms: Date.now() - t0, model: r.data.engine?.model, runtime: r.data.engine?.runtime });
}

// ── v2: EZRemove AI (create job / cek status) ──
async function handleV2(req, res) {
  if (req.method === 'POST') {
    const buf = await readBody(req, 4 * 1024 * 1024);
    if (!buf || !buf.length) return res.status(400).json({ status: false, message: 'Gambar kosong.' });
    if (buf.length > 4 * 1024 * 1024) return res.status(413).json({ status: false, message: 'Gambar terlalu besar (maks 4 MB).' });
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isWebp = buf[8] === 0x57 && buf[9] === 0x45;
    const type = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
    const form = new FormData();
    form.append('mode', 'general_v2');
    form.append('image_file', new Blob([buf], { type }), 'image.' + (isPng ? 'png' : isWebp ? 'webp' : 'jpg'));
    const r = await fetch(BASE + '/create-job', {
      method: 'POST', body: form,
      headers: { 'Product-Serial': SERIAL, 'User-Agent': UA, Referer: 'https://ezremove.ai/', Origin: 'https://ezremove.ai', Accept: 'application/json, text/plain, */*' },
      signal: AbortSignal.timeout(25000),
    });
    const j = await r.json().catch(() => null);
    const jobId = j && j.result && j.result.job_id;
    if (!jobId) return res.status(502).json({ status: false, message: (j && j.message) || 'Gagal membuat job.' });
    return res.status(200).json({ status: true, job_id: jobId });
  }

  const job = String((req.query && req.query.job) || '');
  if (!/^[\w-]{4,80}$/.test(job)) return res.status(400).json({ status: false, message: 'job_id tidak valid.' });
  const r = await fetch(`${BASE}/get-job/${job}`, {
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'User-Agent': UA, Referer: 'https://ezremove.ai/' },
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => null);
  const result = j && j.result;
  if (!result) return res.status(502).json({ status: false, message: 'Respons status tidak valid.' });
  if (result.status === 2) {
    const url = result.output && result.output.preview && result.output.preview[0];
    if (!url) return res.status(502).json({ status: false, message: 'URL hasil tidak ditemukan.' });
    return res.status(200).json({ status: true, state: 'done', url });
  }
  if (result.status !== 1) return res.status(502).json({ status: false, message: result.error || 'Proses gagal di server.' });
  return res.status(200).json({ status: true, state: 'processing' });
}

const handler = async (req, res) => {
  try {
    const q = req.query || {};
    const v2 = String(q.v || '') === '2' || q.job !== undefined;
    return await (v2 ? handleV2 : handleV1)(req, res);
  } catch (e) {
    return res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};

  return handler;
})();

// ───────────── /api/shop ─────────────
const r_shop = (() => {
const getCreateClient = () => require('@supabase/supabase-js').createClient;

async function handler(req, res) {
  const binId = process.env.JSONBIN_BIN_ID;
  const masterKey = process.env.JSONBIN_MASTER_KEY;
  const binUrl = `https://api.jsonbin.io/v3/b/${binId}`;

  if (!binId || !masterKey) {
    return res.status(500).json({ error: 'Konfigurasi server belum diset di Vercel' });
  }

  // ── ENDPOINT GET (BEBAS DIAKSES SIAPA SAJA) ──
  if (req.method === 'GET') {
    try {
      const response = await fetch(`${binUrl}/latest`, {
        headers: { "X-Master-Key": masterKey, "X-Bin-Meta": "false" }
      });
      const data = await response.json();
      return res.status(200).json(data);
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
  
  // ── ENDPOINT PUT/POST (WAJIB LOGIN & ROLE DEVELOPER) ──
  if (req.method === 'PUT' || req.method === 'POST') {
    
    // 1. Cek apakah ada token Authorization dari frontend
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Akses ditolak: Tidak ada sesi login' });
    }

    const token = authHeader.split(' ')[1];
    
    // 2. Inisialisasi Supabase dengan token user, supaya query berjalan sebagai user ini
    //    (RLS memakai auth.uid() dari token ini)
    const supabase = getCreateClient()(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_ANON_KEY,
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false }
      }
    );

    // 3. Verifikasi token user ke Supabase
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) {
      return res.status(401).json({ error: 'Akses ditolak: Sesi tidak valid atau kadaluarsa' });
    }

    // 4. Cek Role: Hanya developer yang boleh ubah stok
    // (RLS di database memastikan user hanya bisa baca role-nya sendiri)
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileError || profile?.role !== 'developer') {
      return res.status(403).json({ error: 'Akses ditolak: Hanya Developer yang bisa mengubah data' });
    }

    // 5. Validasi body sederhana agar data tidak tertimpa nilai kosong/salah
    if (!req.body || typeof req.body !== 'object') {
      return res.status(400).json({ error: 'Body tidak valid' });
    }

    // 6. Jika lolos verifikasi, baru tembak ke JSONBin
    try {
      const response = await fetch(binUrl, {
        method: "PUT", // Pakai PUT agar menimpa seluruh data
        headers: {
          "Content-Type": "application/json",
          "X-Master-Key": masterKey
        },
        body: JSON.stringify(req.body)
      });
      const data = await response.json();
      return res.status(200).json(data);
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  res.setHeader('Allow', ['GET', 'PUT', 'POST']);
  res.status(405).end(`Method ${req.method} Not Allowed`);
}
  return handler;
})();

// ───────────── /api/skiplink ─────────────
const r_skiplink = (() => {
// Bypass shortlink/safelink via sannxyz.my.id (port dari skiplink.js)
const BASE = 'https://sannxyz.my.id/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BAD = /sannxyz\.my\.id|sfl\.gl/i;

function csrf(html) {
  let m = html.match(/<input[^>]*name=["']([^"']*csrf[^"']*)["'][^>]*value=["']([^"']*)["']/i);
  if (m) return { name: m[1], hash: m[2] };
  m = html.match(/<input[^>]*value=["']([^"']*)["'][^>]*name=["']([^"']*csrf[^"']*)["']/i);
  return m ? { name: m[2], hash: m[1] } : { name: 'csrf_test_name', hash: '' };
}
function pickUrl(p) {
  if (p && typeof p === 'object') {
    for (const k of ['skip_link', 'skiplink', 'url', 'target', 'destination', 'link', 'result']) {
      if (typeof p[k] === 'string' && /^https?:\/\//i.test(p[k]) && !BAD.test(p[k])) return p[k].trim();
    }
    const h = typeof p.html === 'string' ? p.html : '';
    const m = h.match(/data-(?:url|link|href|target)=["'](https?:\/\/[^"']+)["']/i) || h.match(/href=["'](https?:\/\/[^"']+)["']/i);
    if (m && !BAD.test(m[1])) return m[1].trim();
    const all = (JSON.stringify(p).match(/https?:\/\/[^\s"'<>\\)]+/gi) || []).filter(u => !BAD.test(u));
    return all[0] || null;
  }
  const all = (String(p || '').match(/https?:\/\/[^\s"'<>\\)]+/gi) || []).filter(u => !BAD.test(u));
  return all[0] || null;
}

const handler = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (c, m) => res.status(c).json({ status: false, message: m });
  try {
    let raw = (req.body && req.body.url) || (req.query && req.query.url) || '';
    raw = String(raw).trim();
    if (!raw) return fail(400, 'URL kosong.');
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
    let u; try { u = new URL(raw); } catch (e) { return fail(400, 'Format URL tidak valid.'); }
    if (!u.hostname.includes('.')) return fail(400, 'Format URL tidak valid.');

    const page = await fetch(BASE, { headers: { 'User-Agent': UA } });
    if (!page.ok) return fail(502, 'Gagal memuat layanan bypass (HTTP ' + page.status + ').');
    const cookie = (page.headers.getSetCookie ? page.headers.getSetCookie() : []).map(c => c.split(';')[0]).join('; ');
    const t = csrf(await page.text());
    if (!t.hash) return fail(502, 'Token CSRF tidak ditemukan.');

    const body = new URLSearchParams(); body.append(t.name, t.hash); body.append('url', u.href);
    const r = await fetch(BASE + 'process', {
      method: 'POST', body: body.toString(),
      headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Origin: 'https://sannxyz.my.id', Referer: BASE, ...(cookie ? { Cookie: cookie } : {}) },
    });
    const txt = await r.text(); let data = txt; try { data = JSON.parse(txt); } catch (e) {}
    const msg = data && typeof data === 'object' && typeof data.message === 'string' ? data.message : null;
    if (r.status >= 400 || (data && data.ok === false)) return fail(r.status >= 400 ? r.status : 400, msg || 'Permintaan gagal (HTTP ' + r.status + ').');
    const url = pickUrl(data);
    if (!url) return fail(404, msg || 'Link tujuan tidak ditemukan.');
    return res.status(200).json({ status: true, input: u.href, url, host: u.hostname, message: msg });
  } catch (e) { return fail(500, e.message || 'Terjadi kesalahan.'); }
};

  return handler;
})();

// ───────────── /api/tiktok-sticker ─────────────
const r_tiktok_sticker = (() => {
// Ambil stiker dari komentar video TikTok (port dari scrape-tiktokstiker.js, tanpa axios/cheerio)
// GET/POST ?url=<link tiktok>&limit=30&replies=0   |   GET ?dl=<url cdn tiktok> untuk download
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const H = { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9,id;q=0.8', Referer: 'https://www.tiktok.com/', Origin: 'https://www.tiktok.com' };
const CDN = /(^|\.)(tiktokcdn|tiktokcdn-us|byteimg|ibytedtos|muscdn|tiktokv)\.(com|us|net)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function walk(n, out, path, d) {
  if (!n || typeof n !== 'object' || d > 5) return;
  for (const k of Object.keys(n)) {
    const v = n[k], p = path + '.' + k;
    if (Array.isArray(v) && typeof v[0] === 'string' && /^https?:/.test(v[0])) out.push({ url: v[0], anim: /animat|awebp/i.test(p + v[0]) });
    else if (typeof v === 'string' && /^https?:\/\//.test(v)) out.push({ url: v, anim: /animat|awebp/i.test(p + v) });
    else walk(v, out, p, d + 1);
  }
}
function stickerOf(c) {
  const h = c.cmt_sticker_struct || c.composer_sticker || c.cmt_emote_struct || c.sticker || c.composer_emote || c.emote || c.gif_sticker;
  if (!h || typeof h !== 'object') return null;
  const a = []; walk(h, a, '', 0);
  if (!a.length) return null;
  const an = a.find(x => x.anim), st = a.find(x => !x.anim);
  const best = an || st;
  return { id: String(h.id ?? h.sticker_id ?? h.emote_id ?? '') || null, url: best.url, animated: !!an, animated_url: an ? an.url : null, static_url: st ? st.url : null };
}
async function resolveId(input) {
  let u; try { u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch (e) { throw new Error('URL tidak valid.'); }
  if (!/(^|\.)tiktok\.com$/i.test(u.hostname)) throw new Error('URL bukan host TikTok.');
  const pick = s => (String(s).match(/(?:video|photo)\/(\d{6,})/) || String(s).match(/\/(\d{15,})/) || [])[1] || null;
  let id = pick(u.pathname), author = (u.pathname.match(/\/@([^/]+)/) || [])[1] || null;
  if (!id) {
    const r = await fetch(u.href, { headers: H, redirect: 'follow' });
    id = pick(r.url);
    author = author || (r.url.match(/\/@([^/]+)/) || [])[1] || null;
  }
  if (!id) throw new Error('video_id tidak ditemukan dari URL.');
  return { id, author, canonical: 'https://www.tiktok.com/@' + (author || 'user') + '/video/' + id };
}

const handler = async (req, res) => {
  const q = { ...(req.query || {}), ...((req.body && typeof req.body === 'object') ? req.body : {}) };
  const fail = (c, m) => res.status(c).json({ status: false, message: m });
  try {
    if (q.dl) { // proxy download (hanya CDN TikTok)
      let d; try { d = new URL(String(q.dl)); } catch (e) { return fail(400, 'URL tidak valid.'); }
      if (d.protocol !== 'https:' || !CDN.test(d.hostname)) return fail(400, 'Host tidak diizinkan.');
      const r = await fetch(d.href, { headers: H });
      if (!r.ok) return fail(502, 'CDN HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const ct = r.headers.get('content-type') || 'application/octet-stream';
      const ext = /webp/.test(ct) ? 'webp' : /gif/.test(ct) ? 'gif' : /png/.test(ct) ? 'png' : /jpe?g/.test(ct) ? 'jpg' : 'bin';
      res.setHeader('Content-Type', ct);
      res.setHeader('Content-Disposition', 'attachment; filename="tiktok-sticker.' + ext + '"');
      return res.status(200).send(buf);
    }
    const input = String(q.url || '').trim();
    if (!input) return fail(400, 'URL TikTok kosong.');
    const limit = Math.min(Math.max(parseInt(q.limit) || 30, 1), 100);
    const withReplies = q.replies === '1' || q.replies === 1 || q.replies === true;
    const deadline = Date.now() + 8500; // jaga batas waktu serverless
    const v = await resolveId(input);
    const seen = new Set(), stickers = [], threads = []; let scanned = 0, verification = false;
    const take = (c, parent) => {
      if (!c || c.cid == null || seen.has(String(c.cid))) return;
      seen.add(String(c.cid)); scanned++;
      if (!parent && Number(c.reply_comment_total) > 0) threads.push(String(c.cid));
      const s = stickerOf(c);
      if (s && stickers.length < limit) stickers.push({ comment_id: String(c.cid), parent_comment_id: parent || null, user: (c.user && (c.user.unique_id || c.user.nickname)) || null, text: typeof c.text === 'string' ? c.text : null, ...s });
    };
    const H2 = { ...H, Referer: v.canonical };
    let cursor = 0;
    for (let page = 0; page < 8 && stickers.length < limit && Date.now() < deadline; page++) {
      const r = await fetch('https://www.tiktok.com/api/comment/list/?' + new URLSearchParams({ aid: 1988, aweme_id: v.id, count: 50, cursor }), { headers: H2 });
      const j = await r.json().catch(() => null);
      if (!j || !('comments' in j || 'has_more' in j || 'status_code' in j)) { if (!page) return fail(502, 'TikTok menolak permintaan (HTTP ' + r.status + '). Coba lagi nanti.'); break; }
      if (j.status_code === 10204) { verification = true; break; }
      (j.comments || []).forEach(c => take(c, null));
      const nc = Number(j.cursor); cursor = nc > cursor ? nc : cursor + 50;
      if (!(j.has_more === 1 || j.has_more === true)) break;
      await sleep(150);
    }
    if (withReplies) {
      for (const cid of threads) {
        if (stickers.length >= limit || Date.now() > deadline) break;
        const r = await fetch('https://www.tiktok.com/api/comment/list/reply/?' + new URLSearchParams({ aid: 1988, item_id: v.id, comment_id: cid, count: 50, cursor: 0 }), { headers: H2 });
        const j = await r.json().catch(() => null);
        ((j && j.comments) || []).forEach(c => take(c, cid));
        await sleep(120);
      }
    }
    if (verification && !stickers.length) return fail(429, 'TikTok meminta verifikasi. Coba lagi nanti.');
    return res.status(200).json({ status: true, video: { id: v.id, author: v.author, url: v.canonical }, scanned, replies_scanned: withReplies, count: stickers.length, stickers });
  } catch (e) { return fail(500, e.message || 'Terjadi kesalahan.'); }
};

  return handler;
})();

// ───────────── /api/to-url ─────────────
const r_to_url = (() => {
const readBody = async (req) => req.rawBody || Buffer.alloc(0);

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const hash = String(process.env.CATBOX_USERHASH || '').trim();

const post = async (url, form) => {
  const r = await fetch(url, { method: 'POST', body: form, headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25000) });
  const t = (await r.text()).trim();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 80)}`);
  return t;
};
const mk = (buf, mime, name, field, extra = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  f.append(field, new Blob([buf], { type: mime }), name);
  return f;
};

const PROVIDERS = [
  { name: 'catbox', keep: hash ? 'Permanen' : 'Lama (tanpa batas pasti)', run: async (b, m, n) => {
    const t = await post('https://catbox.moe/user/api.php', mk(b, m, n, 'fileToUpload', { reqtype: 'fileupload', ...(hash ? { userhash: hash } : {}) }));
    if (!/^https?:\/\//.test(t)) throw new Error(t.slice(0, 80)); return t; } },
  { name: 'litterbox', keep: '72 jam', run: async (b, m, n) => {
    const t = await post('https://litterbox.catbox.moe/resources/internals/api.php', mk(b, m, n, 'fileToUpload', { reqtype: 'fileupload', time: '72h' }));
    if (!/^https?:\/\//.test(t)) throw new Error(t.slice(0, 80)); return t; } },
  { name: 'uguu', keep: '48 jam', run: async (b, m, n) => {
    const j = JSON.parse(await post('https://uguu.se/upload', mk(b, m, n, 'files[]')));
    const u = j?.files?.[0]?.url; if (!u) throw new Error('tanpa url'); return u; } },
  { name: 'tmpfiles', keep: '60 menit', run: async (b, m, n) => {
    const j = JSON.parse(await post('https://tmpfiles.org/api/v1/upload', mk(b, m, n, 'file')));
    const u = j?.data?.url; if (!u) throw new Error('tanpa url'); return u.replace('tmpfiles.org/', 'tmpfiles.org/dl/').replace(/^http:/, 'https:'); } },
];

const size = (n) => n > 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB';

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: false, message: 'Pakai POST' });
  try {
    const buf = await readBody(req);
    if (!buf.length) return res.status(400).json({ status: false, message: 'File kosong' });
    let name = 'file';
    try { name = decodeURIComponent(req.headers['x-filename'] || 'file'); } catch {}
    name = name.replace(/[^\w.\- ]+/g, '_').slice(0, 100) || 'file';
    if (/\.(exe|scr|cpl|jar)$/i.test(name)) return res.status(415).json({ status: false, message: 'Tipe file tidak diizinkan' });
    const mime = req.headers['x-mime'] || 'application/octet-stream';
    const errs = [];
    for (const p of PROVIDERS) {
      try {
        const url = await p.run(buf, mime, name);
        return res.json({ status: true, url, name, size: size(buf.length), retention: p.keep, via: p.name });
      } catch (e) { errs.push(`${p.name}: ${e.message}`); }
    }
    res.status(502).json({ status: false, message: 'Semua layanan upload gagal. ' + errs.join(' | ') });
  } catch (e) { res.status(500).json({ status: false, message: 'Error: ' + (e?.message || e) }); }
}

  return handler;
})();

// ───────────── /api/ytm-lyrics ─────────────
const r_ytm_lyrics = (() => {
const KEY = 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30';
const CTX = { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'en', gl: 'US' } };
const H = { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36' };
const call = async (ep, body) => {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${ep}?key=${KEY}`, { method: 'POST', headers: H, body: JSON.stringify({ context: CTX, ...body }) });
  if (!r.ok) throw new Error(`${ep} ${r.status}`);
  return r.json();
};
const find = (o, k) => { if (!o || typeof o !== 'object') return; if (k in o) return o[k]; for (const v of Object.values(o)) { const x = find(v, k); if (x) return x; } };

async function handler(req, res) {
  const id = String(req.query?.id || '').trim();
  if (!/^[\w-]{6,20}$/.test(id)) return res.status(400).json({ status: false, message: 'id tidak valid' });
  try {
    const nx = await call('next', { videoId: id, isAudioOnly: true });
    const tabs = find(nx, 'tabs') || [];
    const lt = tabs.map((t) => t.tabRenderer).find((t) => t && /lyrics/i.test(t.title || '') && t.endpoint?.browseEndpoint?.browseId);
    if (!lt) return res.status(404).json({ status: false, message: 'Lirik tidak ada' });
    const br = await call('browse', { browseId: lt.endpoint.browseEndpoint.browseId });
    const sh = find(br, 'musicDescriptionShelfRenderer');
    const text = (sh?.description?.runs || []).map((r) => r.text).join('');
    if (!text) return res.status(404).json({ status: false, message: 'Lirik tidak ada' });
    const source = (sh.footer?.runs || []).map((r) => r.text).join('') || 'YouTube Music';
    res.setHeader('Cache-Control', 's-maxage=86400');
    res.json({ status: true, data: { text, source } });
  } catch (e) { res.status(500).json({ status: false, message: e.message }); }
}

  return handler;
})();

// ───────────── /api/ytm-search ─────────────
const r_ytm_search = (() => {
/**
 * Vercel Serverless Function — pencarian YouTube Music
 * Pakai: GET /api/ytm-search?q=judul lagu
 * Balasan: { status: true, data: [{ videoId, title, subtitle, thumbnail, type }] }
 * Tanpa dependensi (pakai fetch bawaan Node 18+), tidak butuh yt-dlp.
 */
const BASE = 'https://music.youtube.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const FALLBACK_KEY = 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30';
const FALLBACK_VER = '1.20261124.13.00';
const ID = /^[\w-]{11}$/;

let cfg = null;
async function getCfg() {
  if (cfg && Date.now() - cfg.t < 3600e3) return cfg;
  let key, ver;
  try {
    const r = await fetch(BASE, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
    const h = await r.text();
    key = (h.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
    ver = (h.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1];
  } catch (e) {}
  cfg = { key: key || FALLBACK_KEY, ver: ver || FALLBACK_VER, t: Date.now() };
  return cfg;
}

const txt = o => (o && o.runs ? o.runs.map(r => r.text).join('') : (o && o.simpleText) || '');
const lastThumb = t => (Array.isArray(t) && t.length ? t[t.length - 1].url : null);

async function innertube(host, endpoint, clientName, clientVersion, key, body) {
  const r = await fetch(`${host}/youtubei/v1/${endpoint}?key=${key}&prettyPrint=false`, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Origin: host, Referer: host + '/' },
    body: JSON.stringify({ context: { client: { clientName, clientVersion, hl: 'en', gl: 'US' } }, ...body })
  });
  if (!r.ok) throw new Error('sumber menjawab ' + r.status);
  return r.json();
}

// ── Hasil dari YouTube Music ──
function parseMusic(data) {
  const secs = data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
  const out = [];
  const push = (videoId, title, subtitle, thumbs, type) => {
    if (!ID.test(videoId || '') || !title) return;
    out.push({ videoId, title, subtitle, thumbnail: lastThumb(thumbs), type });
  };
  const item = r => {
    const c0 = r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
    const c1 = r.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
    const vid = r.playlistItemData?.videoId ||
      r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
      c0?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
    const sub = txt(c1);
    const low = sub.toLowerCase();
    push(vid, txt(c0), sub, r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
      low.startsWith('artist') ? 'artist' : low.startsWith('album') ? 'album' : 'track');
  };
  for (const sec of secs) {
    const card = sec.musicCardShelfRenderer;
    if (card) {
      push(card.title?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId || card.onTap?.watchEndpoint?.videoId,
        txt(card.title), txt(card.subtitle), card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 'card');
      for (const it of card.contents || []) if (it.musicResponsiveListItemRenderer) item(it.musicResponsiveListItemRenderer);
    }
    for (const it of sec.musicShelfRenderer?.contents || []) if (it.musicResponsiveListItemRenderer) item(it.musicResponsiveListItemRenderer);
    for (const it of sec.itemSectionRenderer?.contents || []) if (it.musicResponsiveListItemRenderer) item(it.musicResponsiveListItemRenderer);
  }
  return out;
}

// ── Cadangan: pencarian YouTube biasa (kalau YT Music kosong/ditolak) ──
function parseWeb(data) {
  const secs = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const out = [];
  for (const sec of secs) {
    for (const it of sec.itemSectionRenderer?.contents || []) {
      const v = it.videoRenderer;
      if (!v || !ID.test(v.videoId || '')) continue;
      out.push({
        videoId: v.videoId,
        title: txt(v.title),
        subtitle: [txt(v.ownerText), txt(v.lengthText)].filter(Boolean).join(' • '),
        thumbnail: lastThumb(v.thumbnail?.thumbnails),
        type: 'track'
      });
    }
  }
  return out;
}

const handler = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const q = String((req.query && req.query.q) || '').trim().slice(0, 120);
  if (!q) return res.status(400).json({ status: false, error: 'query kosong' });

  let data = [], lastErr = '';
  try {
    const c = await getCfg();
    data = parseMusic(await innertube(BASE, 'search', 'WEB_REMIX', c.ver, c.key, { query: q }));
  } catch (e) { lastErr = e.message; }

  if (!data.length) {
    try {
      const web = await innertube('https://www.youtube.com', 'search', 'WEB', '2.20261124.01.00', FALLBACK_KEY, { query: q });
      data = parseWeb(web);
    } catch (e) { lastErr = e.message; }
  }

  if (!data.length) return res.status(lastErr ? 502 : 200).json({ status: !lastErr, data: [], error: lastErr || undefined });
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
  res.status(200).json({ status: true, data: data.slice(0, 15) });
};

  return handler;
})();


// ───────────── /api/iloveimg — AI Upscale 2x/4x (iLoveIMG) ─────────────
// POST /api/iloveimg?scale=2|4   body: biner gambar (application/octet-stream), header x-filename / x-mime
// Hasil upscale diunggah ke cdn.zass.in lalu dikembalikan sebagai { status, url, scale }.
const r_iloveimg = (() => {
  const crypto = require('node:crypto');
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const BASE = 'https://www.iloveimg.com';
  const CDN = 'https://cdn.zass.in';
  const SERVERS = ['api1g', 'api2g', 'api3g', 'api8g', 'api9g', 'api10g', 'api11g', 'api12g', 'api13g', 'api14g', 'api15g', 'api16g', 'api17g', 'api18g', 'api19g', 'api20g', 'api21g', 'api22g', 'api24g', 'api25g'];

  const taskId = (len = 180) => {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.randomBytes(len), b => chars[b % chars.length]).join('');
  };

  async function getToken() {
    const r = await fetch(BASE + '/upscale-image', { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('iLoveIMG menolak koneksi dari server (HTTP ' + r.status + ').');
    const html = await r.text();
    let token = null;
    const m = html.match(/(?:iloveimg|ilovepdf)Config\s*=\s*(\{[\s\S]*?\})\s*;/i);
    if (m) { try { token = JSON.parse(m[1]).token; } catch (e) {} }
    if (!token) { const t = html.match(/["']token["']\s*:\s*["'](eyJ[\w-]+\.[\w-]+\.[\w-]+)["']/); if (t) token = t[1]; }
    let csrf = (html.match(/<meta[^>]+name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i) || [])[1];
    if (!csrf) {
      const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
      const cm = sc.join(';').match(/_csrf=([^;,\s]+)/);
      if (cm) csrf = cm[1];
    }
    if (!token) {
      const blocked = /cloudflare|just a moment|captcha|challenge/i.test(html);
      throw new Error(blocked ? 'iLoveIMG memblokir server (anti-bot). Coba lagi nanti.' : 'Konfigurasi iLoveIMG tidak ditemukan (halaman berubah).');
    }
    if (!csrf) throw new Error('CSRF iLoveIMG tidak ditemukan.');
    return { token, csrf };
  }

  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code, msg) => res.status(code).json({ status: false, message: msg });
    if (req.method !== 'POST') return fail(405, 'Pakai POST');
    const buf = req.rawBody;
    if (!buf || !buf.length) return fail(400, 'Gambar kosong.');
    const scale = Number((req.query && req.query.scale) || 2);
    if (scale !== 2 && scale !== 4) return fail(400, 'Scale hanya tersedia 2x atau 4x.');

    let filename = 'image.jpg';
    try { filename = decodeURIComponent(req.headers['x-filename'] || '') || filename; } catch (e) {}
    filename = filename.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').slice(0, 80);
    if (!/\.(png|jpe?g|webp)$/i.test(filename)) filename = crypto.randomBytes(8).toString('hex') + '.jpg';
    const mime = String(req.headers['x-mime'] || '').startsWith('image/') ? String(req.headers['x-mime']) : 'image/jpeg';

    try {
      const task = taskId();
      const { token, csrf } = await getToken();
      const server = SERVERS[Math.floor(Math.random() * SERVERS.length)];
      const headers = { Authorization: 'Bearer ' + token, Origin: BASE, Cookie: '_csrf=' + csrf, 'User-Agent': UA };

      const up = new FormData();
      up.append('name', filename);
      up.append('chunk', '0');
      up.append('chunks', '1');
      up.append('task', task);
      up.append('preview', '1');
      up.append('file', new Blob([buf], { type: mime }), filename);
      const ur = await fetch('https://' + server + '.iloveimg.com/v1/upload', { method: 'POST', headers, body: up, signal: AbortSignal.timeout(45000) });
      if (!ur.ok) throw new Error('Upload ke iLoveIMG gagal (HTTP ' + ur.status + ').');
      const uj = await ur.json().catch(() => ({}));
      if (!uj.server_filename) throw new Error('Gagal mengunggah gambar ke iLoveIMG.');

      const form = new FormData();
      form.append('task', task);
      form.append('server_filename', uj.server_filename);
      form.append('scale', String(scale));
      const sr = await fetch('https://' + server + '.iloveimg.com/v1/upscale', { method: 'POST', headers, body: form, signal: AbortSignal.timeout(60000) });
      if (!sr.ok) throw new Error('Upscale gagal (HTTP ' + sr.status + '). Coba lagi.');
      const out = Buffer.from(await sr.arrayBuffer());
      if (!out.length) throw new Error('Hasil upscale kosong.');

      const cf = new FormData();
      cf.append('file', new Blob([out], { type: 'image/jpeg' }), crypto.randomBytes(8).toString('hex') + '.jpg');
      const cr = await fetch(CDN + '/upload', { method: 'POST', body: cf, signal: AbortSignal.timeout(60000) });
      if (!cr.ok) throw new Error('Gagal menyimpan hasil (HTTP ' + cr.status + ').');
      const cj = await cr.json().catch(() => ({}));
      if (!cj.url) throw new Error('URL hasil upload tidak ditemukan.');
      return res.status(200).json({ status: true, url: cj.url, scale });
    } catch (e) {
      const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return fail(timeout ? 504 : 502, timeout ? 'iLoveIMG terlalu lama merespons. Coba lagi.' : (e.message || 'Upscale gagal.'));
    }
  }
  return handler;
})();

// ───────────── ROUTER ─────────────
// Tambah endpoint baru di sini: nama: handler(req, res)
const ROUTES = {
  'igdl': r_igdl,
  'mediadown': r_mediadown,
  'meme-ketagihan': r_meme_ketagihan,
  'removebg': r_removebg,
  'shop': r_shop,
  'skiplink': r_skiplink,
  'tiktok-sticker': r_tiktok_sticker,
  'to-url': r_to_url,
  'ytm-lyrics': r_ytm_lyrics,
  'ytm-search': r_ytm_search,
  'dl': r_dl,
  'iloveimg': r_iloveimg,
};

// Body dibaca manual (bodyParser dimatikan) supaya upload biner (removebg / to-url) tetap utuh.
// req.rawBody = Buffer mentah; req.body = objek bila JSON / form, selain itu {}.
async function readRaw(req, max) {
  const chunks = []; let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > max) throw new Error('File terlalu besar');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

module.exports = async (req, res) => {
  const name = String((req.query && req.query.route) || '').toLowerCase();
  const fn = Object.prototype.hasOwnProperty.call(ROUTES, name) ? ROUTES[name] : null;
  if (!fn) return res.status(404).json({ status: false, message: 'Endpoint tidak ditemukan: /api/' + name });
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      req.rawBody = await readRaw(req, 5 * 1024 * 1024);
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      let body = {};
      try {
        if (ct.includes('application/json')) body = JSON.parse(req.rawBody.toString('utf8') || '{}');
        else if (ct.includes('application/x-www-form-urlencoded')) body = Object.fromEntries(new URLSearchParams(req.rawBody.toString('utf8')));
      } catch (e) { body = {}; }
      req.body = body && typeof body === 'object' ? body : {};
    } else {
      req.rawBody = Buffer.alloc(0);
      req.body = {};
    }
    return await fn(req, res);
  } catch (e) {
    if (!res.headersSent) return res.status(500).json({ status: false, message: e.message || 'Terjadi kesalahan.' });
  }
};
module.exports.config = { api: { bodyParser: false }, maxDuration: 60 };
