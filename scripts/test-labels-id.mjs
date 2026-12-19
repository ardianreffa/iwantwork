// No mixed-language labels in the Indonesian interface: scans the Indonesian texts for English
// words used as labels ("Skill:", "Reset ke", ...). Usage: node scripts/test-labels-id.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("src");
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(tsx?|ts)$/.test(f.name)) files.push(p);
  }
})(root);
const BAD = /\b(Skill|Skills|Reset ke|Download|Preview)\b/;
let fails = 0;
// 1) the dictionary: everything before the second "nav.download" is Indonesian
const i18n = fs.readFileSync(path.join(root, "lib/i18n.ts"), "utf8");
const second = [...i18n.matchAll(/"nav\.download"/g)][1].index;
for (const m of i18n.slice(0, second).matchAll(/^\s*"([\w.]+)":\s*"(.*)",\s*$/gm)) {
  if (BAD.test(m[2]) && !/^(nav\.download|export\.download)$/.test(m[1])) {
    fails++;
    console.log(`FAIL i18n ${m[1]}: ${m[2].slice(0, 80)}`);
  }
}
// 2) L("english", "indonesian") pairs in components
for (const f of files.filter((x) => x.endsWith(".tsx"))) {
  const text = fs.readFileSync(f, "utf8");
  for (const m of text.matchAll(/L\(\s*"(?:[^"\\]|\\.)*"\s*,\s*[`"]((?:[^"`\\]|\\.)*)[`"]/g)) {
    if (/\b(Skill|Skills|Reset ke)\b/.test(m[1])) {
      fails++;
      console.log(`FAIL ${path.relative(root, f)}: ${m[1].slice(0, 80)}`);
    }
  }
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
