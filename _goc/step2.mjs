import { writeFileSync } from "node:fs";

const BASE = "https://ratings.vtv.vn";
const LOGIN = `${BASE}/login/?next=/rating/`;
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const jar = new Map();

function storeCookies(res, url) {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+?=)/);
  const stored = [];
  for (const raw of list) {
    if (!raw) continue;
    const [pair] = raw.split(";");
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    jar.set(name, value);
    stored.push({ name, value: value.slice(0, 40) + "..." });
  }
  return stored;
}

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

// 1) GET login page
const r1 = await fetch(LOGIN, {
  headers: {
    "User-Agent": UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "vi,en;q=0.9",
  },
  redirect: "manual",
});
const html = await r1.text();
const cookies1 = storeCookies(r1, r1.url);

const m = html.match(/name=["']csrf_token["'][^>]*value=["']([^"']+)["']/i);
const csrfForm = m ? m[1] : null;

console.log("=== GET", LOGIN);
console.log("status:", r1.status, "url:", r1.url);
console.log("cookies set:", JSON.stringify(cookies1));
console.log("csrf hidden token:", csrfForm);

if (!csrfForm || !jar.has("session")) {
  console.error("ABORT: missing csrf form token or session cookie");
  process.exit(1);
}

// 2) POST login (same cookie + same-window csrf token)
const body = new URLSearchParams({
  csrf_token: csrfForm,
  username: "vtvguest",
  password: "guest@neotam",
});

const r2 = await fetch(LOGIN, {
  method: "POST",
  headers: {
    "User-Agent": UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "vi,en;q=0.9",
    "Content-Type": "application/x-www-form-urlencoded",
    Origin: BASE,
    Referer: LOGIN,
    Cookie: cookieHeader(),
  },
  body: body.toString(),
  redirect: "manual",
});
const cookies2 = storeCookies(r2, r2.url);
const loc = r2.headers.get("location");
console.log("\n=== POST", LOGIN);
console.log("status:", r2.status, "location:", loc);
console.log("cookies set:", JSON.stringify(cookies2));
console.log("jar now:", [...jar.keys()].join(", "));

const postBody = loc ? "" : await r2.text();
if (!loc) {
  writeFileSync("/tmp/opencode/vtv/login-post-response.html", postBody);
  console.log("post body saved, bytes:", postBody.length);
  const flash = postBody.match(/alert[^>]*>([\s\S]{0,200}?)</i);
  if (flash) console.log("flash/alert hint:", flash[1].replace(/\s+/g, " ").trim());
}

// 3) GET /rating/ with authenticated session
const r3 = await fetch(`${BASE}/rating/`, {
  headers: {
    "User-Agent": UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "vi,en;q=0.9",
    Referer: LOGIN,
    Cookie: cookieHeader(),
  },
  redirect: "manual",
});
const cookies3 = storeCookies(r3, r3.url);
const ratingHtml = await r3.text();
writeFileSync("/tmp/opencode/vtv/rating.html", ratingHtml);
console.log("\n=== GET /rating/");
console.log("status:", r3.status, "location:", r3.headers.get("location"));
console.log("cookies set:", JSON.stringify(cookies3));
console.log("rating.html bytes:", Buffer.byteLength(ratingHtml));

if (r3.status === 200) {
  const title = ratingHtml.match(/<title[^>]*>([^<]*)<\/title>/i);
  console.log("title:", title ? title[1].trim() : "(none)");

  const scripts = [...ratingHtml.matchAll(/<script[^>]*src=["']([^"']+)["']/gi)].map(
    (x) => x[1],
  );
  const links = [
    ...ratingHtml.matchAll(/<link[^>]*href=["']([^"']+)["']/gi),
  ].map((x) => x[1]);
  console.log("script srcs:", JSON.stringify([...new Set(scripts)]));
  console.log("link hrefs:", JSON.stringify([...new Set(links)]));

  const inline = [...ratingHtml.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((x) => x[1].trim())
    .filter(Boolean);
  console.log("inline script blocks:", inline.length);
  for (const [i, s] of inline.entries()) {
    console.log(`--- inline[${i}] (${s.length} chars) ---`);
    console.log(s.slice(0, 1500));
  }

  const apiHits = [
    ...ratingHtml.matchAll(/["'`](\/[a-zA-Z0-9_\-./{}$]*api[a-zA-Z0-9_\-./{}$]*)["'`]/gi),
  ].map((x) => x[1]);
  console.log("api-ish paths in html:", JSON.stringify([...new Set(apiHits)]));
}
