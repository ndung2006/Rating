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
  headers: {
    "User-Agent": UA,
    Accept: "text/html",
    "Content-Type": "application/x-www-form-urlencoded",
    Origin: BASE,
    Referer: LOGIN,
    Cookie: cookieHeader(),
  },
  body: new URLSearchParams({ csrf_token: csrfForm, username: "vtvguest", password: "guest@neotam" }).toString(),
  redirect: "manual",
});
storeCookies(r2);
const me = await fetch(`${BASE}/api/v1/me/`, { headers: { Cookie: cookieHeader(), Accept: "application/json" } }).then((r) => r.json());
const userId = me.result.id;
console.log("login:", r2.status, "userId:", userId);

// decode itsdangerous session payload to recover csrf_token
let csrfApi = null;
try {
  const raw = jar.get("session");
  const part = raw.split(".")[1];
  const json = JSON.parse(inflateSync(Buffer.from(part, "base64url")).toString("utf8"));
  csrfApi = json.csrf_token;
  console.log("decoded session keys:", Object.keys(json), "csrf:", csrfApi?.slice(0, 20) + "...");
} catch (e) {
  console.log("session decode failed:", e.message);
}

const TR = 'DATEADD(DATETIME("today"),-1, DAY) : DATEADD(DATETIME("today"),-1, SECOND)';

function buildQueries({ id, columns, metrics, extras = {}, orderby, rowLimit }) {
  return {
    datasource: { id, type: "table" },
    force: false,
    queries: [
      {
        time_range: TR,
        filters: [{ col: "date", op: "TEMPORAL_RANGE", val: "No filter" }],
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
        ...(orderby ? { orderby } : {}),
        ...(rowLimit ? { row_limit: rowLimit, truncate_metric: true, show_empty_columns: true } : {}),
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
  };
}

async function prox(label, spec) {
  const body = { url: `${BASE}/api/v1/chart/data?dashboard_id=50`, payload: buildQueries(spec), user_id: userId };
  const res = await fetch(`${BASE}/rating/api/superset`, {
    method: "POST",
    headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json", Cookie: cookieHeader() },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`\n[proxy] ${label} -> ${res.status} ${text.slice(0, 500)}`);
}

const axis = (name) => ({
  columnType: "BASE_AXIS",
  sqlExpression: name,
  label: name,
  expressionType: "SQL",
});

await prox("A channel BASE_AXIS/rating", { id: 210, columns: [axis("channel_name_tvd")], metrics: ["rating"] });
await prox("B channel BASE_AXIS/rating+orderby", {
  id: 210,
  columns: [axis("channel_name_tvd")],
  metrics: ["rating"],
  orderby: [["rating", false]],
});
await prox("C channel BASE_AXIS/rating+limits", {
  id: 210,
  columns: [axis("channel_name_tvd")],
  metrics: ["rating"],
  orderby: [["rating", false]],
  rowLimit: 50000,
});
await prox("D regional BASE_AXIS/rating", {
  id: 210,
  columns: [axis("regional_name")],
  metrics: ["rating"],
  orderby: [["rating", false]],
  rowLimit: 50000,
});
await prox("E time_band BASE_AXIS/rating", {
  id: 210,
  columns: [axis("time_band")],
  metrics: ["rating"],
  orderby: [["rating", false]],
  rowLimit: 50000,
});
await prox("F platform BASE_AXIS/rating", {
  id: 210,
  columns: [axis("platform")],
  metrics: ["rating"],
  orderby: [["rating", false]],
  rowLimit: 50000,
});

// direct Superset call
if (csrfApi) {
  const direct = buildQueries({
    id: 210,
    columns: [axis("channel_name_tvd")],
    metrics: ["rating"],
    orderby: [["rating", false]],
    rowLimit: 50000,
  });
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
    body: JSON.stringify(direct),
  });
  const text = await res.text();
  console.log(`\n[direct chart/data] -> ${res.status} ${text.slice(0, 800)}`);
  writeFileSync("/tmp/opencode/vtv/direct-chart.json", text);
}
