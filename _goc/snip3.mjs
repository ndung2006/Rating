import { readFileSync } from "node:fs";
const src = readFileSync("/tmp/opencode/vtv/bundle.js", "utf8");

function ctx(pat, before = 200, after = 400, max = 4) {
  console.log(`\n##### ${pat}`);
  let i = -1, n = 0;
  while ((i = src.indexOf(pat, i + 1)) !== -1 && n < max) {
    n++;
    console.log(`@${i}:`, src.slice(Math.max(0, i - before), i + after).replace(/\s+/g, " "));
  }
  if (!n) console.log("(none)");
}

ctx('path:"/rating"', 300, 600);
ctx('path:"/spot"', 300, 600);
ctx('path:"/brand"', 300, 600);
ctx('path:"/survey"', 300, 300);
ctx('"/huongdan/"', 300, 300);

// unique Vietnamese strings
const re = /["'`]([^"'`\n]{2,60})["'`]/g;
const seen = new Map();
let m;
while ((m = re.exec(src))) {
  const s = m[1];
  if (!/[àáảãạăâđêôơưÀÁẢÃẠĂÂĐÊÔƠƯèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i.test(s)) continue;
  if (/^[\d\s.,%()/:+-]+$/.test(s)) continue;
  if (!seen.has(s)) seen.set(s, src.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " "));
}
const arr = [...seen.keys()];
console.log("\n##### Vietnamese strings:", arr.length);
console.log(arr.slice(0, 260).join("\n"));
