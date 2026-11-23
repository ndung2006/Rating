import { inflateSync } from "node:zlib";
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
const csrfApi = JSON.parse(inflateSync(Buffer.from(jar.get("session").split(".")[1], "base64url")).toString("utf8")).csrf_token;
const me = await fetch(`${BASE}/api/v1/me/`, { headers: { Cookie: cookieHeader(), Accept: "application/json" } }).then((r) => r.json());
console.log("login:", r2.status, "userId:", me.result.id);

const axis = (name) => ({ columnType: "BASE_AXIS", sqlExpression: name, label: name, expressionType: "SQL" });
const TR = 'DATEADD(DATETIME("today"),-1, DAY) : DATEADD(DATETIME("today"),-1, SECOND)';

async function direct(label, { id = 210, columns = [], metrics = ["rating"], filters = [], extras = {}, orderby, rowLimit = 50000, viz = "table", timeRange = TR }) {
  const body = {
    datasource: { id, type: "table" },
    force: false,
    queries: [
      {
        time_range: timeRange,
        filters,
        extras: { having: "", where: "", ...extras },
        applied_time_extras: {},
        columns,
        metrics,
        annotation_layers: [],
        series_limit: 0,
        order_desc: true,
        url_params: {},
        custom_params: {},
        custom_form_data: {},
        row_limit: rowLimit,
        ...(orderby ? { orderby } : {}),
      },
    ],
    form_data: {
      datasource: `${id}__table`,
      viz_type: viz,
      url_params: {},
      adhoc_filters: [],
      dashboards: [87],
      extra_form_data: { time_range: timeRange },
      force: false,
      result_format: "json",
      result_type: "full",
    },
    result_format: "json",
    result_type: "full",
  };
  const res = await fetch(`${BASE}/api/v1/chart/data?form_data=%7B%22slice_id%22%3A628%7D&dashboard_id=50`, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRFToken": csrfApi,
      Origin: BASE,
      Referer: `${BASE}/rating/`,
      Cookie: cookieHeader(),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`\n=== ${label} -> ${res.status}`);
  console.log(text.slice(0, 1200));
  return text;
}

const dateFilter = { col: "date", op: "TEMPORAL_RANGE", val: "No filter" };

await direct("byChannel", {
  columns: [axis("channel_name_tvd")],
  metrics: ["rating", "ave_reach"],
  filters: [dateFilter, { col: "channel_name_tvd", op: "IN", val: ["active"] }],
  orderby: [["rating", false]],
});

await direct("byRegion", {
  columns: [axis("regional_name")],
  metrics: ["rating", "ave_reach"],
  filters: [dateFilter, { col: "regional_name", op: "IN", val: ["active"] }],
  orderby: [["rating", false]],
});

await direct("byTimeband(rating_timeband)", {
  columns: [axis("time_band")],
  metrics: ["rating_timeband", "rating_timeband%"],
  filters: [dateFilter, { col: "time_band", op: "IN", val: ["active"] }],
  orderby: [["rating_timeband", false]],
});

await direct("byPlatform", {
  columns: [axis("platform")],
  metrics: ["rating", "ave_reach"],
  filters: [dateFilter, { col: "platform", op: "IN", val: ["active"] }],
  orderby: [["rating", false]],
});

const customRange = "2026-11-14 00:00:00 : 2026-11-19 23:59:59";
await direct("totals custom date range", {
  columns: [],
  metrics: ["rating", "ave_reach", "rating%", "reach%"],
  filters: [{ col: "date", op: "TEMPORAL_RANGE", val: customRange }],
  timeRange: customRange,
});
