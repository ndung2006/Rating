const BASE = "https://ratings.vtv.vn";
const LOGIN = BASE + "/login/?next=/rating/";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const res = await fetch(LOGIN, {
  redirect: "manual",
  headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml" },
});

const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
const body = await res.text();

const fs = await import("node:fs/promises");
await fs.writeFile("/tmp/opencode/vtv/login.html", body);

console.log("status", res.status);
console.log("set-cookie", JSON.stringify(setCookie, null, 2));

const forms = [...body.matchAll(/<form\b[^>]*>/gi)].map(m => m[0]);
const inputs = [...body.matchAll(/<input\b[^>]*>/gi)].map(m => m[0]);
const scripts = [...body.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map(m => m[1]);
const inlineScriptSrcs = [...body.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(m => m[1])
  .filter(s => /fetch\(|axios|\.post\(|\.get\(|csrf|login/i.test(s));

console.log("\n=== FORMS ===");
forms.forEach(f => console.log(f));

console.log("\n=== INPUTS ===");
inputs.forEach(i => console.log(i));

console.log("\n=== META ===");
[...body.matchAll(/<meta\b[^>]*>/gi)].forEach(m => console.log(m[0]));

console.log("\n=== SCRIPT SRC ===");
scripts.forEach(s => console.log(s));

console.log("\n=== INLINE SCRIPTS (interesting) ===");
inlineScriptSrcs.forEach((s, i) => {
  console.log(`--- inline ${i} (${s.length} chars) ---`);
  console.log(s.slice(0, 2000));
});
