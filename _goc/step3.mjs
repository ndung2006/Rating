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

async function get(path, referer = `${BASE}/rating/`) {
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      "User-Agent": UA,
      Accept: "*/*",
      "Accept-Language": "vi,en;q=0.9",
      Referer: referer,
      Cookie: cookieHeader(),
    },
    redirect: "manual",
  });
  storeCookies(res, res.url);
  const buf = Buffer.from(await res.arrayBuffer());
  console.log(`\n=== GET ${path}`);
  console.log(
    "status:", res.status,
    "type:", res.headers.get("content-type"),
    "loc:", res.headers.get("location"),
    "bytes:", buf.length,
  );
  return { res, buf };
}

// 3) fetch bundle + css authenticated
const js = await get("/assets/index-VxrdXGEX.js");
writeFileSync("/tmp/opencode/vtv/bundle.js", js.buf);

if (js.res.status === 200) {
  const src = js.buf.toString("utf8");

  function uniq(re, group = 1) {
    const out = new Set();
    for (const m of src.matchAll(re)) out.add(m[group]);
    return [...out];
  }

  const apiPaths = uniq(
    /["'`](\/(?:api|rest|v1|v2|v3|graphql|rating|ratings)[^"'`\s\\]*)["'`]/gi,
  );
  const allPaths = uniq(/["'`](\/[A-Za-z0-9_\-./]{2,80})["'`]/g);
  const absUrls = uniq(/["'`](https?:\/\/[^"'`\s\\]+)["'`]/g);
  const fetchCalls = uniq(/fetch\(\s*([^)]{0,160})/g);
  const axiosHits = uniq(/axios[.\w]*\(\s*([^)]{0,120})/g);
  const envHits = uniq(/import\.meta\.env\.([A-Z0-9_]+)/g);
  const keyHits = uniq(
    /["'`]([A-Za-z0-9_\-]*(?:baseURL|BASE_URL|API_URL|ENDPOINT|apiUrl|api_url)[A-Za-z0-9_\-]*)["'`]/g,
  );

  console.log("\n--- bundle stats ---");
  console.log("chars:", src.length, "lines:", src.split("\n").length);
  console.log("apiPaths:", apiPaths.length, JSON.stringify(apiPaths.slice(0, 80)));
  console.log("absUrls:", absUrls.length, JSON.stringify(absUrls.slice(0, 80)));
  console.log("env vars:", JSON.stringify(envHits));
  console.log("key hits:", JSON.stringify(keyHits.slice(0, 40)));
  console.log("fetch calls:", fetchCalls.length);
  for (const f of fetchCalls.slice(0, 40)) console.log("  fetch(", f.replace(/\s+/g, " ").trim());
  console.log("axios hits:", axiosHits.length);
  for (const a of axiosHits.slice(0, 40)) console.log("  axios(", a.replace(/\s+/g, " ").trim());
  console.log("all path literals:", allPaths.length);
  console.log(JSON.stringify(allPaths.slice(0, 200)));

  const mapUrl = src.match(/\/\/# sourceMappingURL=([^\s*]+)/);
  console.log("sourceMappingURL:", mapUrl ? mapUrl[1] : "(none)");
}

const css = await get("/assets/index-CD5vpkvZ.css");
writeFileSync("/tmp/opencode/vtv/bundle.css", css.buf);
