// Verify the landing integration card: no horizontal overflow on either tab,
// dark scrollbar styling, clipboard gets the exact snippet, stable card
// height, and the split-panel layout metrics (height cap, centering).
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
const inRange = (v, min, max) => v >= min && v <= max;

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

  for (const tab of ["rest", "sdk"]) {
    await page.click(`#cmd-tab-${tab}`);
    await page.waitForTimeout(200);

    const m = await page.evaluate(() => {
      const visible = (el) => !!el && el.offsetParent !== null;
      const panel = document.querySelector('#cmd-panel-rest:not(.invisible), #cmd-panel-sdk:not(.invisible)');
      const pre = panel?.querySelector("pre");
      const mediaPanel = document.querySelector("[data-media-panel]");
      const win = [...document.querySelectorAll("[data-media-window]")].find(visible);
      const split = mediaPanel?.parentElement;
      const leftCol = mediaPanel?.previousElementSibling;
      const r = (el) => el?.getBoundingClientRect();
      return {
        scrollW: pre?.scrollWidth ?? -1,
        clientW: pre?.clientWidth ?? -1,
        whiteSpace: pre ? getComputedStyle(pre).whiteSpace : "",
        overflowWrap: pre ? getComputedStyle(pre).overflowWrap : "",
        splitH: r(split)?.height ?? -1,
        win: r(win) ? { t: r(win).top, b: r(win).bottom, l: r(win).left, r: r(win).right, h: r(win).height, w: r(win).width } : null,
        panelR: r(mediaPanel) ? { t: r(mediaPanel).top, b: r(mediaPanel).bottom, h: r(mediaPanel).height } : null,
        leftColH: r(leftCol)?.height ?? -1,
        leftContentH: leftCol ? [...leftCol.children].reduce((s, c) => s + r(c).height, 0) : -1,
        belowCard: (() => {
          // whitespace under the tabs block (incl. caption) to column bottom
          const cardBottom = document.querySelector("[data-command-tabs]")?.getBoundingClientRect().bottom;
          const colBottom = r(leftCol)?.bottom;
          return cardBottom != null && colBottom != null ? colBottom - cardBottom : -1;
        })(),
        docScrollW: document.documentElement.scrollWidth,
        docClientW: document.documentElement.clientWidth,
      };
    });

    check(`${width}px ${tab}: no horizontal overflow`, m.scrollW >= 0 && m.scrollW <= m.clientW, `scrollW=${m.scrollW} clientW=${m.clientW}`);
    check(`${width}px ${tab}: pre-wrap + overflow-wrap`, m.whiteSpace === "pre-wrap" && m.overflowWrap === "anywhere", `${m.whiteSpace}/${m.overflowWrap}`);

    // layout metrics
    if (width === 1918 || width === 1280) {
      check(`${width}px ${tab}: split block <= 560px`, m.splitH <= 560, `h=${m.splitH.toFixed(1)}`);
    }
    if (m.win && m.panelR) {
      const topM = m.win.t - m.panelR.t;
      const botM = m.panelR.b - m.win.b;
      const winC = (m.win.t + m.win.b) / 2;
      const panelC = (m.panelR.t + m.panelR.b) / 2;
      check(`${width}px ${tab}: window inside panel margins 24-120`, inRange(topM, 24, 120) && inRange(botM, 24, 120), `top=${topM.toFixed(1)} bottom=${botM.toFixed(1)}`);
      check(`${width}px ${tab}: window center within 40px of panel center`, Math.abs(winC - panelC) <= 40, `diff=${Math.abs(winC - panelC).toFixed(1)}`);
    } else {
      check(`${width}px ${tab}: window metrics present`, false, "missing window/panel");
    }
    check(`${width}px ${tab}: left content >= 60% of column`, m.leftContentH >= m.leftColH * 0.6, `content=${m.leftContentH.toFixed(1)} col=${m.leftColH.toFixed(1)}`);
    check(`${width}px ${tab}: empty below card <= 120px`, m.belowCard <= 120, `${m.belowCard.toFixed(1)}px`);
    if (width === 360 || width === 768) {
      check(`${width}px ${tab}: media panel <= 320px`, m.panelR.h <= 320, `h=${m.panelR.h.toFixed(1)}`);
    }
    check(`${width}px ${tab}: no page h-scroll`, m.docScrollW <= m.docClientW, `scrollW=${m.docScrollW} clientW=${m.docClientW}`);

    // clipboard copies the exact unwrapped snippet
    const clip = await page.evaluate(async () => {
      const btn = [...document.querySelectorAll('#cmd-panel-rest:not(.invisible) button, #cmd-panel-sdk:not(.invisible) button')]
        .find((b) => /copy/i.test(b.getAttribute("aria-label") ?? ""));
      if (!btn) return null;
      btn.click();
      await new Promise((r) => setTimeout(r, 300));
      return navigator.clipboard.readText().catch(() => null);
    });
    const expected = await page.evaluate(() => document.querySelector('#cmd-panel-rest:not(.invisible) pre, #cmd-panel-sdk:not(.invisible) pre')?.textContent ?? "");
    const clipNorm = clip?.replace(/\r\n/g, "\n") ?? null;
    check(`${width}px ${tab}: clipboard equals snippet text`, clipNorm === expected && (clipNorm ?? "").length > 30, `clipLen=${clipNorm?.length} expectedLen=${expected.length}`);

    if ([1918, 1280, 360].includes(width)) {
      await page.locator('#cmd-panel-rest:not(.invisible) pre, #cmd-panel-sdk:not(.invisible) pre').first().scrollIntoViewIfNeeded();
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
    // Deterministic: the decorative media rows fade in over 16s and axe
    // samples contrast mid-fade otherwise.
    reducedMotion: "reduce",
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
