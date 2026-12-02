const NS = "http://www.w3.org/2000/svg";

const CHANNELS = [
  "VTV1",
  "VTV2",
  "VTV3",
  "VTV4",
  "VTV5",
  "VTV5 Tây Nam Bộ",
  "VTV5 Tây Nguyên",
  "VTV6",
  "VTV7",
  "VTV8",
  "VTV9",
  "VTV10",
  "VTV Cần Thơ",
];
const REGIONS = [
  "Trung du và miền núi phía Bắc",
  "Đồng bằng sông Hồng",
  "Bắc Trung Bộ",
  "Nam Trung Bộ và Tây Nguyên",
  "Đông Nam Bộ",
  "Đồng bằng sông Cửu Long",
];
const TIMEBANDS = Array.from({ length: 24 }, (_, h) => `${h}h - ${h + 1}h`);
const PLATFORMS = ["SMART_TV", "MOBILE", "PC/Lap", "TABLET"];
const EVENTS = [
  "Dành cho trẻ em",
  "Giáo dục - Đào tạo",
  "Giải trí",
  "Live",
  "Phim dài tập",
  "Phim điện ảnh",
  "Sự kiện - Đặc biệt",
  "TSV",
  "Thể thao",
  "Thời sự - Chính luận",
  "Tài liệu - Phóng sự",
  "Đời sống",
];

const DATA = {
  channels: CHANNELS,
  regions: REGIONS,
  timebands: TIMEBANDS,
  platforms: PLATFORMS,
  events: EVENTS,
};

const KPI = [
  { key: "rating", title: "RATING", sub: "người/phút", color: "var(--accent)", format: compact, full: (v) => `${nf0.format(v)} người/phút` },
  { key: "ave_reach", title: "AVG.REACH", sub: "người/lượt phát", color: "var(--cyan)", format: compact, full: (v) => `${nf0.format(v)} người/lượt phát` },
  { key: "rating%", title: "RATING", sub: "%", color: "var(--amber)", format: pct, full: (v) => `${nf2.format(v)}%` },
  { key: "reach%", title: "REACH", sub: "%", color: "var(--green)", format: pct, full: (v) => `${nf2.format(v)}%` },
  { key: "minute_user_program", title: "PHÚT / NGƯỜI / CHƯƠNG TRÌNH", sub: "thời lượng xem", color: "var(--violet)", format: (v) => nf1.format(v), full: (v) => `${nf1.format(v)} phút` },
];

const nf0 = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

const $ = (sel) => document.querySelector(sel);

const state = { data: null, loading: false };

function compact(n) {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)} tỷ`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)} tr`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)} N`;
  return nf0.format(n);
}
function pct(n) {
  return `${nf2.format(Number.isFinite(n) ? n : 0)}%`;
}
function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ------------------------------- dates -------------------------------- */

const iso = (d) => d.toISOString().slice(0, 10);
function vnToday() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const addDays = (d, n) => new Date(d.getTime() + n * 86400 * 1000);
const yesterday = () => addDays(vnToday(), -1);

const fmtDate = (ts) => {
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const fmtDateFull = (ts) => {
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return "";
  return `${fmtDate(ts)}/${d.getUTCFullYear()}`;
};
const fmtInput = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "—";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
};

function setRange(preset) {
  const to = yesterday();
  const from = preset === "7d" ? addDays(to, -6) : preset === "30d" ? addDays(to, -29) : to;
  $("#from-date").value = iso(from);
  $("#to-date").value = iso(to);
  document.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("active", b.dataset.preset === preset));
}

/* ------------------------------- multis ------------------------------- */

function updateSummary(el) {
  const count = el.querySelectorAll("input:checked").length;
  el.querySelector("summary em").textContent = count ? `${count} đã chọn` : "Tất cả";
}

function buildMulti(el, values) {
  const menu = el.querySelector(".multi-menu");
  menu.innerHTML = values
    .map((v) => `<label><input type="checkbox" value="${esc(v)}" />${esc(v)}</label>`)
    .join("");
  menu.addEventListener("change", () => updateSummary(el));
  menu.addEventListener("click", (ev) => ev.stopPropagation());
}

const selected = (key) => {
  const el = document.querySelector(`.multi[data-key="${key}"]`);
  return [...el.querySelectorAll("input:checked")].map((i) => i.value);
};

/* ------------------------------- charts ------------------------------- */

function svgEl(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (parent) parent.appendChild(el);
  return el;
}
function svgText(parent, x, y, content, cls, anchor = "middle") {
  const t = svgEl("text", { x, y, "text-anchor": anchor, ...(cls ? { class: cls } : {}) }, parent);
  t.textContent = content;
  return t;
}
function empty(host, message = "Không có dữ liệu cho kỳ này") {
  host.innerHTML = `<div class="empty">${esc(message)}</div>`;
}

function renderLine(host, rows, series) {
  host.innerHTML = "";
  if (!rows.length) return empty(host);

  const W = 760;
  const H = 300;
  const P = { l: 54, r: 20, t: 16, b: 36 };
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0))) * 1.12;
  const innerW = W - P.l - P.r;
  const innerH = H - P.t - P.b;
  const x = (i) => (rows.length === 1 ? P.l + innerW / 2 : P.l + (i * innerW) / (rows.length - 1));
  const y = (v) => P.t + innerH - (v / max) * innerH;

  const legend = document.createElement("div");
  legend.className = "legend";
  legend.innerHTML = series
    .map((s) => `<span><i class="swatch" style="background:${s.color}"></i>${esc(s.label)}</span>`)
    .join("");
  host.appendChild(legend);

  const root = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Biểu đồ theo ngày" });
  for (let g = 0; g <= 4; g++) {
    const gy = P.t + (innerH * g) / 4;
    svgEl("line", { x1: P.l, y1: gy, x2: W - P.r, y2: gy, class: "grid-line" }, root);
    svgText(root, P.l - 8, gy + 3, compact((max * (4 - g)) / 4), "", "end");
  }
  svgEl("line", { x1: P.l, y1: P.t, x2: P.l, y2: H - P.b, class: "axis-line" }, root);

  const step = Math.max(1, Math.ceil(rows.length / 8));
  rows.forEach((r, i) => {
    if (i % step === 0 || i === rows.length - 1) {
      svgText(root, x(i), H - 12, fmtDate(r.date), "");
    }
  });

  for (const s of series) {
    const points = rows.map((r, i) => `${x(i)},${y(Number(r[s.key]) || 0)}`).join(" ");
    svgEl("polyline", { points, class: "series-line", stroke: s.color }, root);
    rows.forEach((r, i) => {
      const dot = svgEl(
        "circle",
        { cx: x(i), cy: y(Number(r[s.key]) || 0), r: 3.1, fill: s.color, class: "series-dot" },
        root,
      );
      const title = svgEl("title", {}, dot);
      title.textContent = `${fmtDateFull(r.date)} · ${s.label}: ${compact(Number(r[s.key]) || 0)}`;
    });
  }

  host.appendChild(root);
}

function renderBars(host, rows, labelKey, valueKey, opts = {}) {
  host.innerHTML = "";
  const { color = "#ff5757", format = compact, limit = 14, label = "Giá trị" } = opts;
  const data = rows.filter((r) => Number(r[valueKey]) > 0).slice(0, limit);
  if (!data.length) return empty(host);

  const rowH = data.length > 14 ? 23 : 28;
  const W = 760;
  const P = { l: 150, r: 96, t: 8, b: 8 };
  const max = Math.max(...data.map((r) => Number(r[valueKey]) || 0), 1);
  const H = data.length * rowH + P.t + P.b;
  const root = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": label });

  data.forEach((r, i) => {
    const yy = P.t + i * rowH;
    const raw = String(r[labelKey] ?? "—");
    const short = raw.length > 21 ? `${raw.slice(0, 20)}…` : raw;
    svgText(root, P.l - 10, yy + rowH * 0.65, short, "bar-label", "end");

    const bw = Math.max(2, ((Number(r[valueKey]) || 0) / max) * (W - P.l - P.r));
    const rect = svgEl(
      "rect",
      { x: P.l, y: yy + 5, width: bw, height: rowH - 11, rx: 5, fill: color, class: "bar" },
      root,
    );
    const title = svgEl("title", {}, rect);
    title.textContent = `${raw}: ${format(Number(r[valueKey]) || 0)}`;

    svgText(root, P.l + bw + 8, yy + rowH * 0.65, format(Number(r[valueKey]) || 0), "bar-value", "start");
  });

  host.appendChild(root);
}

function renderDonut(host, rows, labelKey, valueKey) {
  host.innerHTML = "";
  const palette = ["#ff5757", "#6ce5e8", "#ffd04c", "#50bf62", "#b58cff", "#ff8a5c"];
  const data = rows.filter((r) => Number(r[valueKey]) > 0).slice(0, 6);
  if (!data.length) return empty(host);

  const total = data.reduce((sum, r) => sum + (Number(r[valueKey]) || 0), 0);
  const S = 220;
  const R = 82;
  const C = 2 * Math.PI * R;

  const wrap = document.createElement("div");
  wrap.className = "donut";
  const root = svgEl("svg", { viewBox: `0 0 ${S} ${S}`, role: "img", "aria-label": "Thị phần theo thể loại" });
  svgEl("circle", { cx: S / 2, cy: S / 2, r: R, fill: "none", stroke: "#16223a", "stroke-width": 26 }, root);

  let offset = 0;
  data.forEach((r, i) => {
    const len = ((Number(r[valueKey]) || 0) / total) * C;
    svgEl(
      "circle",
      {
        cx: S / 2,
        cy: S / 2,
        r: R,
        fill: "none",
        stroke: palette[i % palette.length],
        "stroke-width": 26,
        "stroke-dasharray": `${Math.max(len - 3, 0)} ${C}`,
        "stroke-dashoffset": -offset,
        transform: `rotate(-90 ${S / 2} ${S / 2})`,
      },
      root,
    );
    offset += len;
  });

  const value = svgEl("text", { x: S / 2, y: S / 2 - 2, "text-anchor": "middle", fill: "#e8eefb", "font-size": 22, "font-weight": 600 }, root);
  value.textContent = compact(total);
  const sub = svgEl("text", { x: S / 2, y: S / 2 + 18, "text-anchor": "middle", fill: "#8ea3c2", "font-size": 10.5 }, root);
  sub.textContent = "Rating";

  wrap.appendChild(root);

  const legend = document.createElement("div");
  legend.className = "donut-legend";
  legend.innerHTML = data
    .map((r, i) => {
      const share = ((Number(r[valueKey]) || 0) / total) * 100;
      return `<div class="row"><i class="swatch" style="background:${palette[i % palette.length]}"></i><span>${esc(r[labelKey] ?? "—")}</span><strong>${share.toFixed(1)}%</strong></div>`;
    })
    .join("");

  host.append(wrap, legend);
}

/* -------------------------------- render ------------------------------ */

function renderKpis(kpi) {
  const grid = $("#kpi");
  if (!kpi) {
    grid.innerHTML = "";
    return empty(grid, "Không có chỉ số tổng quan");
  }
  grid.innerHTML = KPI.map((item) => {
    const value = Number(kpi[item.key]);
    return `<article class="kpi" style="--accent-color:${item.color}">
      <div class="kpi-title">${item.title}</div>
      <div class="kpi-value">${item.format(value)}</div>
      <div class="kpi-sub">${item.sub}</div>
      <div class="kpi-full">${Number.isFinite(value) ? item.full(value) : "—"}</div>
    </article>`;
  }).join("");
}

function renderPrograms(rows) {
  const host = $("#programs-table");
  if (!rows.length) {
    host.innerHTML = "";
    return empty(host, "Không có dữ liệu chương trình");
  }
  const body = rows
    .map(
      (r, i) => `<tr>
        <td class="rank">${i + 1}</td>
        <td class="channel">${esc(r.program_name ?? "—")}</td>
        <td>${esc(r.channel_name_tvd ?? "—")}</td>
        <td>${esc(r.firstlevel_vn ?? "—")}</td>
        <td>${nf0.format(Number(r.rating) || 0)}</td>
        <td>${nf0.format(Number(r.ave_reach) || 0)}</td>
        <td>${nf2.format(Number(r["rating%"]) || 0)}%</td>
        <td>${nf2.format(Number(r["reach%"]) || 0)}%</td>
        <td>${nf2.format(Number(r.retention_rate) || 0)}%</td>
        <td>${nf1.format(Number(r.minute_user_program) || 0)}</td>
      </tr>`,
    )
    .join("");
  host.innerHTML = `<table>
    <thead><tr><th>#</th><th>Chương trình</th><th>Kênh</th><th>Thể loại</th><th>Rating</th><th>Avg.Reach</th><th>Rating %</th><th>Reach %</th><th>Retention %</th><th>Phút/người</th></tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function render(data) {
  $("#range-label").textContent = `${fmtInput(data.meta?.from)} – ${fmtInput(data.meta?.to)}`;
  const generated = data.meta?.generatedAt ? new Date(data.meta.generatedAt) : null;
  $("#generated-at").textContent = generated ? `Cập nhật ${generated.toLocaleString("vi-VN")}` : "";

  const u = data.meta?.user;
  const name = u ? `${u.last_name || ""} ${u.first_name || ""}`.trim() || u.username : "Khách";
  $("#user-name").textContent = name;
  $("#footer-user").textContent = u ? `Tài khoản: ${u.username}` : "";

  renderKpis(data.kpi);
  renderLine($("#trend"), data.trend || [], [{ key: "rating", label: "Rating", color: "#ff5757" }]);
  renderDonut($("#categories-chart"), data.categories || [], "firstlevel_vn", "rating");
  renderBars($("#channels-chart"), data.channels || [], "channel_name_tvd", "rating", { color: "#ff5757", label: "Rating theo kênh", limit: 14 });
  $("#channels-count").textContent = `${(data.channels || []).length} kênh`;
  renderBars($("#days-chart"), data.days || [], "days_of_week", "rating", { color: "#6ce5e8", label: "Rating theo thứ", limit: 7 });
  renderPrograms(data.programs || []);
  $("#programs-count").textContent = `${(data.programs || []).length} chương trình`;
}

/* -------------------------------- load -------------------------------- */

function setStatus(text, loading = false) {
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("loading", loading);
}

function showError(message) {
  const el = $("#error-banner");
  el.textContent = message;
  el.hidden = false;
}

async function load() {
  if (state.loading) return;
  state.loading = true;
  $("#apply").disabled = true;
  $("#error-banner").hidden = true;
  setStatus("Đang tải dữ liệu…", true);

  try {
    const body = {
      from: $("#from-date").value,
      to: $("#to-date").value,
      channels: selected("channels"),
      events: selected("events"),
    };
    const res = await fetch("/api/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);
    state.data = data;
    render(data);

    if (data.errors?.length) {
      showError(data.errors.map((e) => `${e.scope}: ${e.message}`).join(" · "));
      setStatus("Tải một phần dữ liệu");
    } else {
      setStatus(`Cập nhật ${new Date().toLocaleTimeString("vi-VN")}${data.meta?.cached ? " · cache" : ""}`);
    }
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
    setStatus("Lỗi tải dữ liệu");
  } finally {
    state.loading = false;
    $("#apply").disabled = false;
  }
}

/* --------------------------------- csv -------------------------------- */

function exportCsv() {
  const rows = state.data?.programs || [];
  if (!rows.length) {
    showError("Chưa có dữ liệu để xuất CSV");
    return;
  }
  const header = ["STT", "Chuong trinh", "Kenh", "The loai", "Rating", "Avg.Reach", "Rating %", "Reach %", "Retention %", "Phut/nguoi"];
  const lines = rows.map((r, i) =>
    [
      i + 1,
      r.program_name,
      r.channel_name_tvd,
      r.firstlevel_vn,
      r.rating,
      r.ave_reach,
      r["rating%"],
      r["reach%"],
      r.retention_rate,
      r.minute_user_program,
    ]
      .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
      .join(","),
  );
  const csv = `\uFEFF${[header.join(","), ...lines].join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `vtv-ratings-${state.data.meta.from}-${state.data.meta.to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* --------------------------------- init ------------------------------- */

document.querySelectorAll(".multi").forEach((el) => buildMulti(el, DATA[el.dataset.key] || []));
setRange("yesterday");

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setRange(btn.dataset.preset);
    load();
  });
});
$("#from-date").addEventListener("change", () => document.querySelectorAll("[data-preset]").forEach((b) => b.classList.remove("active")));
$("#to-date").addEventListener("change", () => document.querySelectorAll("[data-preset]").forEach((b) => b.classList.remove("active")));
$("#apply").addEventListener("click", load);
$("#reset").addEventListener("click", () => {
  document.querySelectorAll(".multi input").forEach((i) => (i.checked = false));
  document.querySelectorAll(".multi").forEach(updateSummary);
  setRange("yesterday");
  load();
});
$("#export").addEventListener("click", exportCsv);
document.addEventListener("click", (ev) => {
  document.querySelectorAll(".multi[open]").forEach((el) => {
    if (!el.contains(ev.target)) el.removeAttribute("open");
  });
});

fetch("/api/me")
  .then((r) => r.json())
  .then((d) => {
    const u = d.user;
    if (u) $("#user-name").textContent = `${u.last_name || ""} ${u.first_name || ""}`.trim() || u.username;
  })
  .catch(() => {
    $("#user-name").textContent = "Khách";
  });

load();
