import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures++;
};

// 1. Reduced motion: no running animations, all content visible
{
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  const anim = await page.evaluate(() => {
    const els = [...document.querySelectorAll("*")];
    return els.filter((el) => {
      const s = getComputedStyle(el);
      return (
        s.animationName !== "none" &&
        s.animationDuration !== "0s" &&
        el.getAnimations().length > 0
      );
    }).length;
  });
  check("reduced-motion: no active animations", anim === 0, `${anim} animating`);
  const hidden = await page.evaluate(() => {
    // .step-panel is an interaction-reveal (hover/focus), not scroll-reveal
    // content; it is verified separately via focus. Check animated content only.
    const els = [...document.querySelectorAll(".reveal, .hero-row")];
    return els.filter((el) => {
      const s = getComputedStyle(el);
      return parseFloat(s.opacity) < 0.99;
    }).length;
  });
  check("reduced-motion: all content visible", hidden === 0, `${hidden} hidden`);
  const panelsReachable = await page.evaluate(() => {
    const li = document.querySelector("#how-it-works li[tabindex]");
    li?.focus();
    const panel = li?.querySelector(".step-panel");
    return panel ? parseFloat(getComputedStyle(panel).opacity) : 0;
  });
  check(
    "reduced-motion: step panel reveals on focus",
    panelsReachable > 0.99,
    `opacity=${panelsReachable}`,
  );
  await ctx.close();
}

// 2. JS disabled: content visible
{
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "load" });
  const visible = await page.evaluate(() => {
    const h1 = document.querySelector("h1");
    const sections = document.querySelectorAll("section").length;
    return h1 && h1.offsetParent !== null && sections >= 7;
  });
  check("js-disabled: content rendered", !!visible);
  const htmlClass = await page.evaluate(() => document.documentElement.className);
  check("js-disabled: no .js class", !htmlClass.includes(" js"), htmlClass);
  await ctx.close();
}

// 3. Keyboard: tab order, Esc closes drawer
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base, { waitUntil: "networkidle" });
  const focusLog = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    focusLog.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        return `${el.tagName}${el.getAttribute("aria-label") ? `(${el.getAttribute("aria-label")})` : ""}:${(el.textContent || "").trim().slice(0, 30)}`;
      }),
    );
  }
  console.log("tab order:", focusLog.join(" | "));
  check(
    "keyboard: reaches interactive elements",
    focusLog.some((f) => f.includes("button") || f.includes("A")),
  );

  // open mobile menu
  await page.getByRole("button", { name: "Open menu" }).click();
  const expanded = await page
    .getByRole("button", { name: "Close menu" })
    .getAttribute("aria-expanded");
  check("keyboard: menu aria-expanded", expanded === "true");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  const closed = await page
    .getByRole("button", { name: "Open menu" })
    .count();
  check("keyboard: Esc closes drawer", closed === 1);

  // tabs widget keyboard
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('[role="tab"]').first().focus();
  await page.keyboard.press("ArrowRight");
  const sdkSelected = await page
    .locator('#tab-sdk')
    .getAttribute("aria-selected");
  check("keyboard: tab arrow nav", sdkSelected === "true");

  // step rows focusable
  const stepFocus = await page.evaluate(() => {
    const li = document.querySelector("#how-it-works li[tabindex]");
    if (!li) return false;
    li.focus();
    return document.activeElement === li;
  });
  check("keyboard: step rows focusable", stepFocus);

  await page.close();
}

await browser.close();
console.log(failures === 0 ? "CHECKS PASS" : `CHECKS FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
