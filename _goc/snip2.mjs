import { readFileSync } from "node:fs";

const src = readFileSync("/tmp/opencode/vtv/bundle.js", "utf8");
for (const pat of ["Zk0=", "Qk0=", "function Zk0", "interceptors.request", "transformRequest"]) {
  console.log(`\n##### ${pat}`);
  let i = -1, n = 0;
  while ((i = src.indexOf(pat, i + 1)) !== -1 && n < 3) {
    n++;
    console.log(`@${i}:`, src.slice(Math.max(0, i - 300), i + 700).replace(/\s+/g, " "));
  }
  if (!n) console.log("(none)");
}
