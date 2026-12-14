// Playwright checks for the /design showcase page.
// Requires a server on BASE_URL with DESIGN_PAGE_ENABLED=true (dev or prod).
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const outDir = fileURLToPath(new URL("../.screenshots/", import.meta.url));
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? "chrome",
});

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

// --- screenshots at 4 widths ---
for (const w of [360, 768, 1280, 1918]) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  await page.goto(`${base}/design`, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check(`no horizontal scroll @${w}`, overflow <= 0, `overflow=${overflow}px`);
  await page.screenshot({
    path: `${outDir}design-${w}.png`,
    fullPage: true,
  });
  await page.close();
}

// --- axe on /design ---
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/design`, { waitUntil: "networkidle" });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  check(
    "axe /design serious/critical",
    serious.length === 0,
    serious.map((v) => v.id).join(", ") || `${results.violations.length} total violations`,
  );
  await context.close();
}

// --- keyboard walkthrough ---
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${base}/design`, { waitUntil: "networkidle" });

  // Tab to first tab in Tabs demo and use arrow keys
  const tab = page.getByRole("tab", { name: "First" }).first();
  await tab.focus();
  await page.keyboard.press("ArrowRight");
  const second = page.getByRole("tab", { name: "Second" }).first();
  check(
    "tabs ArrowRight moves selection",
    (await second.getAttribute("aria-selected")) === "true",
  );

  // Dialog: open via keyboard
  const dialogBtn = page.getByRole("button", { name: "Open dialog" }).first();
  await dialogBtn.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  check("dialog opens", (await dialog.count()) > 0);
  const focusInside = await page.evaluate(() => {
    const d = document.querySelector("dialog[open]");
    return d ? d.contains(document.activeElement) : false;
  });
  check("dialog focus moves inside", focusInside);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check(
    "dialog Esc closes",
    (await page.getByRole("dialog").count()) === 0,
  );
  const focusBack = await page.evaluate(() => document.activeElement?.textContent);
  check("focus returns to trigger", focusBack === "Open dialog", `got "${focusBack}"`);

  // AppShell drawer button exists (desktop hides it; check aria on mobile width instead)
  await page.close();

  const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mob.goto(`${base}/design`, { waitUntil: "networkidle" });
  const navBtn = mob.locator('button[aria-controls="app-drawer"]').first();
  check("app drawer toggle present", (await navBtn.count()) > 0);
  if ((await navBtn.count()) > 0) {
    await navBtn.click();
    check(
      "drawer aria-expanded true",
      (await navBtn.getAttribute("aria-expanded")) === "true",
    );
    await mob.keyboard.press("Escape");
    await mob.waitForTimeout(200);
    check(
      "drawer Esc closes",
      (await navBtn.getAttribute("aria-expanded")) === "false",
    );
  }
  await mob.close();
}

// --- reduced motion: no infinite animations running on /design ---
{
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  await page.goto(`${base}/design`, { waitUntil: "networkidle" });
  const animating = await page.evaluate(() => {
    let count = 0;
    document.querySelectorAll("*").forEach((el) => {
      const a = getComputedStyle(el).animationName;
      if (a && a !== "none") count++;
    });
    return count;
  });
  // skeleton pulse is allowed but should be disabled under reduced motion
  check("reduced-motion: no running animations", animating === 0, `${animating} animating`);
  await page.close();
}

await browser.close();
console.log(failures === 0 ? "DESIGN PAGE CHECKS PASS" : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
