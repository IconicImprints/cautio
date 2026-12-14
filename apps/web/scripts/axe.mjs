import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const routes = ["/", "/login", "/signup"];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });

let failures = 0;
for (const route of routes) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base + route, { waitUntil: "networkidle" });
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  console.log(
    `${route}: ${results.violations.length} total violations, ${bad.length} serious/critical`,
  );
  for (const v of bad) {
    failures++;
    console.log(`  [${v.impact}] ${v.id}: ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`    - ${n.target}`);
  }
  await ctx.close();
}
await browser.close();
console.log(failures === 0 ? "AXE PASS" : `AXE FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
