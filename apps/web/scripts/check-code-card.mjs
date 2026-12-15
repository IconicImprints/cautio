// Verify the landing integration card: no horizontal overflow on either tab,
// dark scrollbar styling applied, clipboard gets the exact snippet, stable
// card height across tabs. Run against `next start` or a preview URL.
//   BASE_URL=http://localhost:3000 node scripts/check-code-card.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = path.join(webRoot, ".screenshots", "code-card");
mkdirSync(OUT, { recursive: true });

const WIDTHS = [360, 768, 1280, 1918];
let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });

for (const width of WIDTHS) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  const tabs = page.locator('[role="tablist"][aria-label="Integration examples"]');
  await tabs.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);

  const heights = {};

  for (const tab of ["rest", "sdk"]) {
    await page.click(`#cmd-tab-${tab}`);
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => {
      const panel = document.querySelector('[role="tabpanel"]:not([hidden]):not(.invisible)');
      const pre = panel?.querySelector("pre");
      if (!pre) return null;
      const cs = getComputedStyle(pre);
      return {
        scrollW: pre.scrollWidth,
        clientW: pre.clientWidth,
        whiteSpace: cs.whiteSpace,
        overflowWrap: cs.overflowWrap,
        panelH: panel.getBoundingClientRect().height,
        cardH: panel.parentElement.getBoundingClientRect().height,
      };
    });
    check(`${width}px ${tab}: no horizontal overflow`, m && m.scrollW <= m.clientW, m ? `scrollW=${m.scrollW} clientW=${m.clientW}` : "no pre found");
    check(`${width}px ${tab}: pre-wrap + overflow-wrap`, m && m.whiteSpace === "pre-wrap" && m.overflowWrap === "anywhere", m ? `${m.whiteSpace}/${m.overflowWrap}` : "");
    // The stacked grid wrapper keeps the tallest panel's height for both tabs;
    // also record the whole Integration section height as a jump canary.
    heights[tab] = await page.evaluate(() => {
      const grid = document.querySelector("#cmd-panel-rest")?.parentElement;
      const section = document.querySelector("#cmd-panel-rest")?.closest("section");
      return { grid: grid?.getBoundingClientRect().height ?? 0, section: section?.getBoundingClientRect().height ?? 0 };
    });
  }
  check(`${width}px: tab heights equal (no layout jump)`, Math.abs((heights.rest?.grid ?? 0) - (heights.sdk?.grid ?? 0)) < 2 && Math.abs((heights.rest?.section ?? 0) - (heights.sdk?.section ?? 0)) < 2, `grid ${heights.rest?.grid}→${heights.sdk?.grid} section ${heights.rest?.section}→${heights.sdk?.section}`);

  // scrollbar styling computed on the pre (and a scrollable ancestor)
  const sb = await page.evaluate(() => {
    const el = document.querySelector('[role="tabpanel"]:not([hidden]):not(.invisible) pre');
    const html = getComputedStyle(document.documentElement);
    return {
      colorScheme: html.colorScheme,
      scrollbarWidth: html.scrollbarWidth,
      scrollbarColor: html.scrollbarColor,
      webkit: getComputedStyle(el).scrollbarWidth,
    };
  });
  check(`${width}px: color-scheme dark`, sb.colorScheme === "dark", sb.colorScheme);
  check(`${width}px: thin scrollbar`, sb.scrollbarWidth === "thin", sb.scrollbarWidth);

  // clipboard copies the exact unwrapped snippet
  await page.click(`#cmd-tab-rest`);
  await page.waitForTimeout(100);
  const clip = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll('[role="tabpanel"]:not([hidden]):not(.invisible) button')]
      .find((b) => /copy/i.test(b.getAttribute("aria-label") ?? ""));
    if (!btn) return null;
    btn.click();
    await new Promise((r) => setTimeout(r, 300));
    return navigator.clipboard.readText().catch(() => null);
  });
  const expected = await page.evaluate(() => document.querySelector('[role="tabpanel"]:not([hidden]):not(.invisible) pre')?.textContent ?? "");
  // Windows clipboard normalizes \n -> \r\n; compare after normalizing back.
  const clipNorm = clip?.replace(/\r\n/g, "\n") ?? null;
  check(`${width}px: clipboard equals snippet text`, clipNorm === expected && (clipNorm ?? "").length > 50, `clipLen=${clipNorm?.length} expectedLen=${expected.length}`);

  if (width === 1280 || width === 360) {
    for (const tab of ["rest", "sdk"]) {
      await page.click(`#cmd-tab-${tab}`);
      await page.waitForTimeout(150);
      const el = page.locator('[role="tabpanel"]:not([hidden]):not(.invisible) pre').first();
      await el.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `code-card-${tab}-${width}.png`) });
    }
  }
  await ctx.close();
}

// axe on /
{
  const { AxeBuilder } = await import("@axe-core/playwright");
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  const res = await new AxeBuilder({ page }).analyze();
  const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  check("axe /: 0 serious/critical", bad.length === 0, bad.map((v) => v.id).join(","));
  await ctx.close();
}

await browser.close();
console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " FAILURES"}`);
process.exit(failures === 0 ? 0 : 1);
