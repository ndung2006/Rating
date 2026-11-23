import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");

const BASE = "https://ratings.vtv.vn";
const LOGIN = `${BASE}/login/?next=/rating/`;
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const USERNAME = process.env.VTV_USER || "vtvguest";
const PASSWORD = process.env.VTV_PASS || "guest@neotam";
const PORT = Number(process.env.PORT || 3000);
const CACHE_TTL_MS = 60_000;

/* ------------------------------- auth ---------------------------------- */

class Auth {
  constructor() {
    this.jar = new Map();
    this.csrf = null;
    this.user = null;
    this.pending = null;
  }

  store(res) {
    const list =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : (res.headers.get("set-cookie") || "").split(/,(?=[^;]+?=)/);
    for (const raw of list) {
      if (!raw) continue;
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    if (this.jar.has("session")) {
      const csrf = this.decodeCsrf();
      if (csrf) this.csrf = csrf;
    }
  }

  cookieHeader() {
    return [...this.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  reset() {
    this.jar.clear();
    this.csrf = null;
  }

  decodeCsrf() {
    try {
      const raw = this.jar.get("session");
      if (!raw) return null;
      const part = raw.split(".")[1];
      if (!part) return null;
      const json = JSON.parse(inflateSync(Buffer.from(part, "base64url")).toString("utf8"));
      return json.csrf_token || null;
    } catch {
      return null;
    }
  }

  async login() {
    this.reset();
    const r1 = await fetch(LOGIN, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "vi,en;q=0.9",
      },
      redirect: "manual",
    });
    const html = await r1.text();
    this.store(r1);
    const form = html.match(/name=["']csrf_token["'][^>]*value=["']([^"']+)["']/i)?.[1];
    if (!form) throw new Error(`Trang đăng nhập không có CSRF token (HTTP ${r1.status})`);

    const r2 = await fetch(LOGIN, {
      method: "POST",
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "vi,en;q=0.9",
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: BASE,
        Referer: LOGIN,
        Cookie: this.cookieHeader(),
      },
      body: new URLSearchParams({
        csrf_token: form,
        username: USERNAME,
        password: PASSWORD,
      }).toString(),
      redirect: "manual",
    });
    this.store(r2);
    const loc = r2.headers.get("location") || "";
    if (r2.status !== 302 || !loc.includes("/rating")) {
      throw new Error(`Đăng nhập thất bại (HTTP ${r2.status})`);
    }
    this.csrf = this.decodeCsrf();
    if (!this.csrf) throw new Error("Không lấy được CSRF API từ session");
  }

  async ensure() {
    if (this.csrf && this.jar.has("session")) return;
    if (!this.pending) {
      this.pending = this.login().finally(() => {
        this.pending = null;
      });
    }
    await this.pending;
    if (!this.user) {
      try {
        const res = await this.fetch("/api/v1/me/", { method: "GET" }, false);
        if (res.ok) {
          const j = await res.json();
          this.user = j.result || null;
        }
      } catch {
        /* user chip is optional */
      }
    }
  }

  async fetch(pathname, init = {}, retry = true) {
    await this.ensure();
    const headers = {
      "User-Agent": UA,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "vi,en;q=0.9",
      Referer: `${BASE}/rating/`,
      Cookie: this.cookieHeader(),
      ...(init.headers || {}),
    };
    let res = await fetch(`${BASE}${pathname}`, { ...init, headers, redirect: "manual" });
    this.store(res);
    if ((res.status === 401 || res.status === 403) && retry) {
      this.reset();
      await this.ensure();
      res = await this.fetch(pathname, init, false);
    }
    return res;
  }
}

const auth = new Auth();

/* ----------------------------- query layer ----------------------------- */

function axis(name, grain) {
  return {
    columnType: "BASE_AXIS",
    sqlExpression: name,
    label: name,
    expressionType: "SQL",
    ...(grain ? { timeGrain: grain } : {}),
  };
}

function queryBody({ id = 210, columns = [], metrics, filters = [], extras = {}, orderby, timeRange }) {
  return {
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
        row_limit: 50000,
        ...(orderby ? { orderby } : {}),
      },
    ],
    form_data: {
      datasource: `${id}__table`,
      viz_type: "table",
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
}

async function runQuery(spec) {
  const body = queryBody(spec);
  const res = await auth.fetch(
    `/api/v1/chart/data?form_data=${encodeURIComponent(JSON.stringify({ slice_id: 628 }))}&dashboard_id=50`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": auth.csrf || "" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    },
  );
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 300);
    try {
      msg = JSON.parse(text).message || msg;
    } catch {
      /* keep raw */
    }
    throw new Error(`Superset HTTP ${res.status}: ${msg}`);
  }
  const j = JSON.parse(text);
  const r = j?.result?.[0];
  if (r?.error) throw new Error(r.error);
  return { colnames: r?.colnames || [], data: r?.data || [] };
}

/* ------------------------------ helpers -------------------------------- */

const isoDate = (d) => d.toISOString().slice(0, 10);
function vnNow() {
  return new Date(Date.now() + 7 * 3600 * 1000);
}
function vnYesterday() {
  return isoDate(new Date(Date.now() + 7 * 3600 * 1000 - 86400 * 1000));
}
function shiftDate(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function list(value, max = 80) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim()))].slice(0, max);
}

function normalize(input) {
  const yesterday = vnYesterday();
  let from = DATE_RE.test(input?.from || "") ? input.from : yesterday;
  let to = DATE_RE.test(input?.to || "") ? input.to : from;
  if (from > to) [from, to] = [to, from];
  return {
    from,
    to,
    channels: list(input?.channels),
    regions: list(input?.regions),
    timebands: list(input?.timebands),
    platforms: list(input?.platforms),
    events: list(input?.events),
  };
}

/* ---------------------------- dashboard -------------------------------- */

const cache = new Map();

async function buildDashboard(opts) {
  const rangeVal = `${opts.from} 00:00:00 : ${opts.to} 23:59:59`;
  const timeRange = rangeVal;
  const dateFilter = { col: "date", op: "TEMPORAL_RANGE", val: rangeVal };

  const plain = (col, values) => (values.length ? [{ col, op: "IN", val: values }] : []);
  const sentinel = (col, values) => [{ col, op: "IN", val: ["active", ...values] }];

  const filterOnly = [
    dateFilter,
    ...plain("channel_name_tvd", opts.channels),
    ...plain("regional_name", opts.regions),
    ...plain("time_band", opts.timebands),
    ...plain("platform", opts.platforms),
    ...plain("event_category_name", opts.events),
  ];

  const tasks = [
    [
      "kpi",
      {
        id: 210,
        columns: [],
        metrics: ["rating", "ave_reach", "rating%", "reach%", "minute_user_day"],
        filters: filterOnly,
        timeRange,
      },
    ],
    [
      "trend",
      {
        id: 210,
        columns: [axis("date", "P1D")],
        metrics: ["rating", "ave_reach", "rating%", "reach%"],
        filters: filterOnly,
        extras: { time_grain_sqla: "P1D" },
        orderby: [["date", true]],
        timeRange,
      },
    ],
    [
      "channels",
      {
        id: 210,
        columns: [axis("channel_name_tvd")],
        metrics: ["rating", "ave_reach", "rating%", "reach%"],
        filters: [...filterOnly, ...sentinel("channel_name_tvd", opts.channels)],
        orderby: [["rating", false]],
        timeRange,
      },
    ],
    [
      "regions",
      {
        id: 210,
        columns: [axis("regional_name")],
        metrics: ["rating", "ave_reach"],
        filters: [...filterOnly, ...sentinel("regional_name", opts.regions)],
        orderby: [["rating", false]],
        timeRange,
      },
    ],
    [
      "timebands",
      {
        id: 210,
        columns: [axis("time_band")],
        metrics: ["rating_timeband", "rating_timeband%"],
        filters: [...filterOnly, ...sentinel("time_band", opts.timebands)],
        orderby: [["rating_timeband", false]],
        timeRange,
      },
    ],
    [
      "platforms",
      {
        id: 210,
        columns: [axis("platform")],
        metrics: ["rating", "ave_reach"],
        filters: [...filterOnly, ...sentinel("platform", opts.platforms)],
        orderby: [["rating", false]],
        timeRange,
      },
    ],
  ];

  const settled = await Promise.allSettled(tasks.map(([, spec]) => runQuery(spec)));
  const out = {
    meta: {
      from: opts.from,
      to: opts.to,
      generatedAt: new Date().toISOString(),
      user: auth.user
        ? { username: auth.user.username, first_name: auth.user.first_name, last_name: auth.user.last_name }
        : null,
    },
    kpi: null,
    trend: [],
    channels: [],
    regions: [],
    timebands: [],
    platforms: [],
    errors: [],
  };

  settled.forEach((result, i) => {
    const name = tasks[i][0];
    if (result.status === "fulfilled") {
      const rows = result.value.data;
      out[name] = name === "kpi" ? rows[0] || null : rows;
    } else {
      out.errors.push({ scope: name, message: String(result.reason?.message || result.reason) });
    }
  });

  return out;
}

/* ------------------------------ server --------------------------------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJson(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Payload quá lớn");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, uptime: process.uptime() });
    }

    if (url.pathname === "/api/me") {
      await auth.ensure();
      return sendJson(res, 200, { user: auth.user });
    }

    if (url.pathname === "/api/logout" && req.method === "POST") {
      auth.reset();
      auth.user = null;
      cache.clear();
      return sendJson(res, 200, { ok: true });
    }

    if (url.pathname === "/api/dashboard") {
      if (req.method !== "POST") return sendJson(res, 405, { error: "Dùng POST" });
      const opts = normalize(await readJson(req));
      const key = JSON.stringify(opts);
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return sendJson(res, 200, { ...hit.value, meta: { ...hit.value.meta, cached: true } });
      }
      const value = await buildDashboard(opts);
      cache.set(key, { at: Date.now(), value });
      if (cache.size > 100) cache.delete(cache.keys().next().value);
      return sendJson(res, 200, value);
    }

    if (url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "Không tìm thấy API" });
    }

    const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
    const filePath = path.join(PUBLIC_DIR, rel);
    if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, "index.html")) {
      return sendJson(res, 403, { error: "Forbidden" });
    }
    const data = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (url.pathname.startsWith("/api/")) return sendJson(res, 500, { error: message });
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Lỗi máy chủ: ${message}`);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`VTV Ratings clone đang chạy tại http://localhost:${PORT}`);
  console.log(`Tài khoản: ${USERNAME} (đặt VTV_USER / VTV_PASS để đổi)`);
});
