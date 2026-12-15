// Parses AI programs with the OpenUI parser (lang-core) and the app's library schema.
// Usage: node scripts/check-programs.mjs programs.json   ([{ label, program }])
import fs from "node:fs";
import { createParser, parseMessage } from "@openuidev/lang-core";

const spec = JSON.parse(fs.readFileSync(new URL("../src/generated/spec.json", import.meta.url), "utf8"));
const parser = createParser(spec.schema, spec.root);
const items = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
let bad = 0;
for (const { label, program } of items) {
  const msg = parseMessage(program);
  const code = msg.content ?? msg.code ?? (typeof msg === "string" ? msg : program);
  const res = parser.parse(typeof code === "string" ? code : program);
  const errors = (res.meta?.errors ?? res.errors ?? []).filter((e) => e.severity !== "warning");
  if (errors.length || !res.root) bad++;
  console.log(`${errors.length || !res.root ? "FAIL" : "OK  "} ${label}: ${errors.length} errors${res.root ? "" : " (no root)"}${errors.length ? " — " + errors.slice(0, 2).map((e) => e.message).join(" | ") : ""}`);
}
console.log(`${items.length - bad}/${items.length} programs parse without errors`);
process.exit(bad ? 1 : 0);
