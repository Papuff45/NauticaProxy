// Orígenes permitidos: nada de proxy abierto
const ORIGINS = [
  "https://raw.githubusercontent.com/TUUSER/TUREPO/main/packs/",
  "https://cdn.tudominio.com/packs/",
];

const EXT = /\.(dat|cfg|ini|json|txt|png|jpg|webp|zip|so|dll|plist)$/i;
const MAX = 25 * 1024 * 1024; // 25 MB

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,HEAD,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "GET" && req.method !== "HEAD") return err(405, "método no permitido");

    // /p/<ruta-relativa>
    const rel = url.pathname.replace(/^\/p\//, "");
    if (!rel || rel.includes("..")) return err(400, "ruta inválida");
    if (!EXT.test(rel)) return err(400, "extensión no permitida");

    // Buscar en el allowlist
    let source = null;
    for (const base of ORIGINS) {
      const candidate = base + rel;
      const head = await fetch(candidate, { method: "HEAD", cf: { cacheTtl: 300 } });
      if (head.ok) { source = candidate; break; }
    }
    if (!source) return err(404, "no existe");

    const cacheKey = new Request(source, { method: "GET" });
    const cache = caches.default;

    let res = await cache.match(cacheKey);
    if (!res) {
      const origin = await fetch(source, { cf: { cacheTtl: 3600, cacheEverything: true } });
      if (!origin.ok) return err(502, "origen caído");
      const len = Number(origin.headers.get("content-length") || 0);
      if (len > MAX) return err(413, "archivo demasiado grande");

      res = new Response(origin.body, origin);
      res.headers.set("Cache-Control", "public, max-age=3600");
      res.headers.set("X-Proxy-Source", new URL(source).host);
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
    }

    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    out.headers.set("Content-Disposition", "inline");
    return out;
  },
};

function err(code, msg) {
  return new Response(JSON.stringify({ error: msg }), {
    status: code,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
