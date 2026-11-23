import { inflateSync } from "node:zlib";
import { readFileSync } from "node:fs";

const d213 = JSON.parse(readFileSync("/tmp/opencode/vtv_api_v1_dataset_213.json", "utf8"));
const ds = d213.result || d213;
console.log("ds213:", ds.name, "metrics:", (ds.metrics || []).map((m) => m.metric_name).join(", "));

const BASE = "https://ratings.vtv.vn";
const LOGIN = `${BASE}/login/?next=/rating/`;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const jar = new Map();
function storeCookies(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+?=)/);
  for (const raw of list) {
    if (!raw) continue;
    const [pair] = raw.split(";");
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}
const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

const r1 = await fetch(LOGIN, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "manual" });
const html1 = await r1.text();
storeCookies(r1);
const csrfForm = html1.match(/name=["']csrf_token["'][^>]*value=["']([^"']+)["']/i)?.[1];
const r2 = await fetch(LOGIN, {
  method: "POST",
  headers: { "User-Agent": UA, Accept: "text/html", "Content-Type": "application/x-www-form-urlencoded", Origin: BASE, Referer: LOGIN, Cookie: cookieHeader() },
  body: new URLSearchParams({ csrf_token: csrfForm, username: "vtvguest", password: "guest@neotam" }).toString(),
  redirect: "manual",
});
storeCookies(r2);
const csrf = JSON.parse(inflateSync(Buffer.from(jar.get("session").split(".")[1], "base64url")).toString("utf8")).csrf_token;
const me = await fetch(`${BASE}/api/v1/me/`, { headers: { Cookie: cookieHeader(), Accept: "application/json" } }).then((r) => r.json());

const axis = (name, grain) => ({
  columnType: "BASE_AXIS",
  sqlExpression: name,
  label: name,
  expressionType: "SQL",
  ...(grain ? { timeGrain: grain } : {}),
});
const DR = "2026-11-14 00:00:00 : 2026-11-19 23:59:59";

async function q(label, { id = 210, columns = [], metrics, filters = [], extras = {}, orderby, viz = "table" }) {
  const body = {
    datasource: { id, type: "table" },
    force: false,
    queries: [{
      time_range: DR,
      filters,
      extras: { having: "", where: "", ...extras },
      applied_time_extras: {},
      columns, metrics, annotation_layers: [], series_limit: 0, order_desc: true,
      url_params: {}, custom_params: {}, custom_form_data: {}, row_limit: 50000,
      ...(orderby ? { orderby } : {}),
    }],
    form_data: {
      datasource: `${id}__table`, viz_type: viz, url_params: {}, adhoc_filters: [],
      dashboards: [87], extra_form_data: { time_range: DR }, force: false,
      result_format: "json", result_type: "full",
    },
    result_format: "json", result_type: "full",
  };
  const res = await fetch(`${BASE}/api/v1/chart/data?dashboard_id=50`, {
    method: "POST",
    headers: {
      "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json",
      "X-CSRFToken": csrf, Origin: BASE, Referer: `${BASE}/rating/`, Cookie: cookieHeader(),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  const r = j?.result?.[0];
  console.log(`\n=== ${label} -> ${res.status}`);
  if (r) {
    console.log("colnames:", JSON.stringify(r.colnames), "rows:", r.data?.length);
    console.log("sample:", JSON.stringify((r.data || []).slice(0, 5)));
  } else {
    console.log(text.slice(0, 600));
  }
}

const df = { col: "date", op: "TEMPORAL_RANGE", val: DR };

await q("trend 210 date/all metrics", {
  columns: [axis("date", "P1D")],
  metrics: ["rating", "ave_reach", "rating%", "reach%"],
  filters: [df], extras: { time_grain_sqla: "P1D" }, orderby: [["date", true]],
});

await q("trend 213 date/rating%", {
  id: 213, columns: [axis("date", "P1D")], metrics: ["rating%"],
  filters: [df], extras: { time_grain_sqla: "P1D" }, orderby: [["date", true]],
});

await q("channel table 4 metrics", {
  columns: [axis("channel_name_tvd")],
  metrics: ["rating", "ave_reach", "rating%", "reach%"],
  filters: [df, { col: "channel_name_tvd", op: "IN", val: ["active"] }],
  orderby: [["rating", false]],
});

await q("kpi all incl minute_user_day", {
  columns: [],
  metrics: ["rating", "ave_reach", "rating%", "reach%", "minute_user_day"],
  filters: [df],
});

await q("byTimeband rating_timeband%", {
  columns: [axis("time_band")],
  metrics: ["rating_timeband", "rating_timeband%"],
  filters: [df, { col: "time_band", op: "IN", val: ["active"] }],
  orderby: [["rating_timeband", false]],
});
