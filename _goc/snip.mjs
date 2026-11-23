import { readFileSync } from "node:fs";

const src = readFileSync("/tmp/opencode/vtv/bundle.js", "utf8");
const patterns = [
  "api/superset",
  "/api/v1/me/",
  "dashboard_id",
  "ratingPercentTrendNumberData",
  "guest_token",
  "superset",
  "chart/data",
  "form_data",
  "csrf",
  "Authorization",
];

for (const pat of patterns) {
  console.log(`\n########## ${pat} ##########`);
  let idx = -1;
  let n = 0;
  while ((idx = src.indexOf(pat, idx + 1)) !== -1 && n < 6) {
    n++;
    const start = Math.max(0, idx - 450);
    const end = Math.min(src.length, idx + 550);
    console.log(`\n--- hit ${n} @${idx} ---`);
    console.log(src.slice(start, end).replace(/\s+/g, " "));
  }
  if (n === 0) console.log("(no match)");
}
