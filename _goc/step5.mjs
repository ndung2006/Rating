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
const cookieHeader = () =>
  [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

const r1 = await fetch(LOGIN, {
  headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "vi,en;q=0.9" },
  redirect: "manual",
});
const html1 = await r1.text();
storeCookies(r1);
const csrfForm = html1.match(/name=["']csrf_token["'][^>]*value=["']([^"']+)["']/i)?.[1];
if (!csrfForm) { console.error("no csrf"); process.exit(1); }
const r2 = await fetch(LOGIN, {
  method: "POST",
  headers: {
    "User-Agent": UA,
    Accept: "text/html",
    "Accept-Language": "vi,en;q=0.9",
    "Content-Type": "application/x-www-form-urlencoded",
    Origin: BASE,
    Referer: LOGIN,
    Cookie: cookieHeader(),
  },
  body: new URLSearchParams({ csrf_token: csrfForm, username: "vtvguest", password: "guest@neotam" }).toString(),
  redirect: "manual",
});
storeCookies(r2);
console.log("login:", r2.status);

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
  console.log(`\n=== ${opts.method || "GET"} ${path} -> ${res.status} (${text.length}B)`);
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { res, text, json };
}

const me = await req("/api/v1/me/");
const userId = me.json?.result?.id ?? null;
console.log("userId:", userId);

for (const p of ["/api/v1/dataset/210", "/api/v1/table/210", "/api/v1/dataset/213"]) {
  const r = await req(p);
  if (r.json) {
    const d = r.json.result || r.json;
    console.log("keys:", Object.keys(d).slice(0, 40).join(", "));
    if (d.columns) console.log("columns:", JSON.stringify(d.columns.map((c) => c.column_name || c.name)));
    if (d.name) console.log("name:", d.name);
    writeFileSync(`/tmp/opencode/vtv${p.replace(/\//g, "_")}.json`, JSON.stringify(r.json, null, 2));
  } else {
    console.log("head:", r.text.slice(0, 200));
  }
}

const TR = 'DATEADD(DATETIME("today"),-1, DAY) : DATEADD(DATETIME("today"),-1, SECOND)';

function payloadFor({ id, columns, metrics, gsql }) {
  return {
    url: `${BASE}/api/v1/chart/data?dashboard_id=50`,
    payload: {
      datasource: { id, type: "table" },
      force: false,
      queries: [
        {
          time_range: TR,
          filters: [{ col: "date", op: "TEMPORAL_RANGE", val: "No filter" }],
          extras: gsql
            ? { time_grain_sqla: "P1D", having: "", where: "" }
            : { having: "", where: "" },
          applied_time_extras: {},
          columns,
          metrics,
          annotation_layers: [],
          series_limit: 0,
          order_desc: true,
          url_params: {},
          custom_params: {},
          custom_form_data: {},
          ...(gsql ? { orderby: [["rating", false]] } : {}),
        },
      ],
      form_data: {
        datasource: `${id}__table`,
        viz_type: "table",
        url_params: {},
        adhoc_filters: [],
        dashboards: [87],
        extra_form_data: { time_range: TR },
        force: false,
        result_format: "json",
        result_type: "full",
      },
      result_format: "json",
      result_type: "full",
    },
    user_id: userId,
  };
}

async function sup(label, spec) {
  const r = await req("/rating/api/superset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payloadFor(spec)),
  });
  console.log(label, "->", r.text.slice(0, 900));
}

await sup("trend(rating%,213,date)", {
  id: 213,
  columns: [{ timeGrain: "P1D", columnType: "BASE_AXIS", sqlExpression: "date", label: "date", expressionType: "SQL" }],
  metrics: ["rating%"],
  gsql: true,
});

await sup("byChannel(210,channel_name_tvd)", {
  id: 210,
  columns: [{ columnType: "BASE_AXIS", sqlExpression: "channel_name_tvd", label: "channel_name_tvd", expressionType: "SQL" }],
  metrics: ["rating", "ave_reach", "rating%", "reach%"],
});

await sup("totals(210,no columns)", {
  id: 210,
  columns: [],
  metrics: ["rating", "ave_reach", "rating%", "reach%"],
});
