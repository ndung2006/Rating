import { readFileSync, writeFileSync } from "node:fs";

const ds = JSON.parse(readFileSync("/tmp/opencode/vtv_api_v1_dataset_210.json", "utf8"));
const d = ds.result || ds;
console.log("dataset:", d.name, "id:", d.id);
console.log("\n--- columns ---");
for (const c of d.columns || []) {
  console.log(
    `${c.column_name}\ttype=${c.type}\tgroupby=${c.groupby}\tfilterable=${c.filterable}\tis_dttm=${c.is_dttm}`,
  );
}
console.log("\n--- metrics ---");
for (const m of d.metrics || []) {
  console.log(`${m.metric_name}\t${m.verbose_name}\t${m.expression}`);
}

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
console.log("\nlogin:", r2.status, "userId:", userId);

const TR = 'DATEADD(DATETIME("today"),-1, DAY) : DATEADD(DATETIME("today"),-1, SECOND)';
async function sup(label, { id = 210, columns = [], metrics = ["rating"], extras = {}, orderby, viz = "table" }) {
  const body = {
    url: `${BASE}/api/v1/chart/data?dashboard_id=50`,
    payload: {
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
        },
      ],
      form_data: {
        datasource: `${id}__table`,
        viz_type: viz,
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
  const res = await fetch(`${BASE}/rating/api/superset`, {
    method: "POST",
    headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json", Cookie: cookieHeader() },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`\n=== ${label} -> ${res.status}`);
  console.log(text.slice(0, 1000));
  return text;
}

await sup("A trend date/rating%", {
  id: 213,
  columns: [{ timeGrain: "P1D", columnType: "BASE_AXIS", sqlExpression: "date", label: "date", expressionType: "SQL" }],
  metrics: ["rating%"],
  extras: { time_grain_sqla: "P1D" },
  orderby: [["date", true]],
});

await sup("B channel/rating", { columns: ["channel_name_tvd"] });
await sup("C channel/rating+ave", { columns: ["channel_name_tvd"], metrics: ["rating", "ave_reach"] });
await sup("D region/rating", { columns: ["regional_name"] });
await sup("E province/rating", { columns: ["province"] });
await sup("F time_band/rating", { columns: ["time_band"] });
await sup("G platform/rating", { columns: ["platform"] });
await sup("H event/rating", { columns: ["event_category_name"] });
