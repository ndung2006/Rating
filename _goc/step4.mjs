import { writeFileSync } from "node:fs";

const BASE = "https://ratings.vtv.vn";
const LOGIN = `${BASE}/login/?next=/rating/`;
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const jar = new Map();
function storeCookies(res) {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+?=)/);
  for (const raw of list) {
    if (!raw) continue;
    const [pair] = raw.split(";");
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}
function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

const r1b = await fetch(LOGIN, {
  headers: {
    "User-Agent": UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "vi,en;q=0.9",
  },
  redirect: "manual",
});
const html1 = await r1b.text();
storeCookies(r1b);
const csrfForm = html1.match(/name=["']csrf_token["'][^>]*value=["']([^"']+)["']/i)?.[1];
if (!csrfForm) {
  console.error("ABORT: no csrf");
  process.exit(1);
}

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
  body: new URLSearchParams({
    csrf_token: csrfForm,
    username: "vtvguest",
    password: "guest@neotam",
  }).toString(),
  redirect: "manual",
});
storeCookies(r2);
console.log("login:", r2.status, r2.headers.get("location"));

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "User-Agent": UA,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "vi,en;q=0.9",
      Referer: `${BASE}/rating/`,
      Cookie: cookieHeader(),
      ...(opts.headers || {}),
    },
    redirect: "manual",
  });
  storeCookies(res);
  const text = await res.text();
  console.log(`\n=== ${opts.method || "GET"} ${path}`);
  console.log("status:", res.status, "type:", res.headers.get("content-type"), "bytes:", text.length);
  return { res, text };
}

const me = await req("/api/v1/me/");
writeFileSync("/tmp/opencode/vtv/me.json", me.text);
let meJson = null;
try {
  meJson = JSON.parse(me.text);
  console.log(JSON.stringify(meJson).slice(0, 1500));
} catch {
  console.log(me.text.slice(0, 1500));
}

const userId =
  meJson?.result?.id ??
  meJson?.result?.user_id ??
  meJson?.id ??
  meJson?.user_id ??
  null;
console.log("\nresolved userId:", userId);

const timeRange = 'DATEADD(DATETIME("today"),-1, DAY) : DATEADD(DATETIME("today"),-1, SECOND)';

const payload = {
  url: `${BASE}/api/v1/chart/data?form_data=%7B%22slice_id%22%3A625%7D&dashboard_id=50`,
  payload: {
    datasource: { id: 210, type: "table" },
    force: false,
    queries: [
      {
        time_range: timeRange,
        filters: [{ col: "date", op: "TEMPORAL_RANGE", val: "No filter" }],
        extras: { having: "", where: "" },
        applied_time_extras: {},
        columns: [],
        metrics: ["rating"],
        annotation_layers: [],
        series_limit: 0,
        order_desc: true,
        url_params: {},
        custom_params: {},
        custom_form_data: {},
      },
    ],
    form_data: {
      datasource: "210__table",
      viz_type: "big_number_total",
      slice_id: 625,
      url_params: {},
      metric: "rating",
      adhoc_filters: [
        {
          clause: "WHERE",
          comparator: "No filter",
          expressionType: "SIMPLE",
          operator: "TEMPORAL_RANGE",
          subject: "date",
        },
      ],
      header_font_size: 0.4,
      subheader_font_size: 0.15,
      y_axis_format: ",d",
      time_format: "smart_date",
      conditional_formatting: [],
      annotation_layers: [],
      dashboards: [87],
      extra_form_data: { time_range: timeRange },
      force: false,
      result_format: "json",
      result_type: "full",
    },
    result_format: "json",
    result_type: "full",
  },
  user_id: userId,
};

const sup = await req("/rating/api/superset", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
writeFileSync("/tmp/opencode/vtv/superset-625.json", sup.text);
console.log("head:", sup.text.slice(0, 1800));

const doris = await req("/rating/api/doris/processlist", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ user_id: userId }),
});
writeFileSync("/tmp/opencode/vtv/doris.json", doris.text);
console.log("head:", doris.text.slice(0, 1200));
