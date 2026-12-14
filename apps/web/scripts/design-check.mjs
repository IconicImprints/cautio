import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const W = 1918;
const H = 958;

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? "chrome",
});
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
const page = await ctx.newPage();
await page.goto(base, { waitUntil: "networkidle" });
await page.waitForTimeout(800);

let failures = 0;
function check(name, actual, expected, tol = 2) {
  const ok =
    typeof expected === "string"
      ? actual === expected
      : Math.abs(actual - expected) <= tol;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${name}: expected ${expected}, got ${actual}`,
  );
  if (!ok) failures++;
}
function checkRange(name, actual, min, max) {
  const ok = actual >= min && actual <= max;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: expected ${min}-${max}, got ${actual}`);
  if (!ok) failures++;
}

const m = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => [...document.querySelectorAll(s)];

  // announcement bar
  const barA = q("a[href*='github']");
  const barEl = barA?.parentElement;

  const nav = q("header nav");
  const h1 = q("h1");
  const h1spans = h1 ? [...h1.querySelectorAll("span")] : [];
  const firstH2 = qa("h2").find((h) => h.className.includes("clamp"));
  const ctaH2 = [...qa("h2")].find((h) => h.textContent.includes("Try Cautio"));

  // wide container: hero inner div
  const heroInner = q("main > section > div");

  // feature cards
  const articles = qa("#features article, main article");
  const featCards = articles.filter((a) => a.querySelector(".bg-raised, .bg-tint"));
  const row1Cards = featCards.filter((c) => c.querySelector(".min-h-\\[380px\\]"));

  // timeline
  const tl = q("#how-it-works ol");
  const tlLine = tl?.querySelector("span.absolute");
  const tlDots = tl ? qa("#how-it-works li span.bg-fg") : [];
  const tlRows = qa("#how-it-works li.tl-row");
  const aligns = tlRows.map((r) => {
    // position of the text block relative to the central line
    const text = r.querySelector(".md\\:grid > div");
    const line = tlLine?.getBoundingClientRect();
    if (!text || !line) return "?";
    const tr = text.getBoundingClientRect();
    const tc = tr.left + tr.width / 2;
    const lc = line.left + line.width / 2;
    return tc < lc ? "left" : "right";
  });

  const footer = q("footer");
  const bodyBg = getComputedStyle(document.body).backgroundColor;

  // learn-more links
  const learnLinks = qa("a").filter((a) => a.textContent.includes("See how it works"));
  const learnOk = learnLinks.map((a) => {
    const href = a.getAttribute("href");
    return href && document.getElementById(href.slice(1)) ? true : href;
  });

  return {
    barH: barEl ? barEl.getBoundingClientRect().height : null,
    barBg: barEl ? getComputedStyle(barEl).backgroundColor : null,
    navH: nav ? nav.getBoundingClientRect().height : null,
    navLinkCount: qa("header ul li a").length,
    navCenterX: (() => {
      const links = qa("header ul");
      if (!links.length) return null;
      const ul = links[0].closest("ul");
      const ur = ul.getBoundingClientRect();
      return ur.left + ur.width / 2;
    })(),
    viewportCenter: window.innerWidth / 2,
    navLinkColor: qa("header ul li a")[0]
      ? getComputedStyle(qa("header ul li a")[0]).color
      : null,
    h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null,
    h1Colors: h1spans.map((s) => getComputedStyle(s).color),
    sectionH2Size: firstH2 ? parseFloat(getComputedStyle(firstH2).fontSize) : null,
    sectionH2Colors: firstH2
      ? [...firstH2.querySelectorAll("span")].map((s) => getComputedStyle(s).color)
      : [],
    ctaSize: ctaH2 ? parseFloat(getComputedStyle(ctaH2).fontSize) : null,
    ctaColor: ctaH2 ? getComputedStyle(ctaH2).color : null,
    heroInnerW: heroInner ? heroInner.getBoundingClientRect().width : null,
    featCardCount: featCards.length,
    row1Count: row1Cards.length,
    row1Height: row1Cards[0] ? row1Cards[0].getBoundingClientRect().height : null,
    cardRadius: featCards[0] ? getComputedStyle(featCards[0]).borderRadius : null,
    cardBorderW: featCards[0] ? getComputedStyle(featCards[0]).borderTopWidth : null,
    cardGap: (() => {
      const grid = featCards[0]?.closest(".sm\\:grid, .grid");
      return grid ? getComputedStyle(grid).columnGap : null;
    })(),
    bodyBg,
    footerBg: footer ? getComputedStyle(footer).backgroundColor : null,
    bodyFont: getComputedStyle(document.body).fontFamily.slice(0, 40),
    tlLineX: (() => {
      if (!tlLine) return null;
      const r = tlLine.getBoundingClientRect();
      const ol = tl.getBoundingClientRect();
      return { lineCenter: r.left + r.width / 2, olCenter: ol.left + ol.width / 2 };
    })(),
    tlDotCount: tlDots.length,
    tlAligns: aligns,
    learnLinks: learnOk,
    docScrollW: document.documentElement.scrollWidth,
    docClientW: document.documentElement.clientWidth,
  };
});

console.log(JSON.stringify(m, null, 1));

// assertions
check("announcement bar height", m.barH, 44);
check("announcement bar bg", m.barBg, "rgb(255, 255, 255)");
checkRange("nav height", m.navH, 50, 54);
check("nav links centered (x diff px)", Math.abs(m.navCenterX - m.viewportCenter), 0, 8);
check("nav link color", m.navLinkColor, "rgb(237, 236, 228)");
check("h1 font-size", m.h1Size, 36, 1);
check("h1 two-tone colors differ", m.h1Colors[0] !== m.h1Colors[1] ? 1 : 0, 1);
check("section h2 font-size", m.sectionH2Size, 36, 1);
check("section h2 two-tone colors differ", m.sectionH2Colors.length === 2 && m.sectionH2Colors[0] !== m.sectionH2Colors[1] ? 1 : 0, 1);
check("closing h2 font-size", m.ctaSize, 72, 1);
check("wide container max-width", m.heroInnerW <= 1320 ? m.heroInnerW : 9999, m.heroInnerW <= 1320 ? m.heroInnerW : 0, 0.1);
console.log(`  (hero inner width = ${m.heroInnerW}px, must be <= 1320)`);
if (m.heroInnerW > 1320) failures++;
check("feature card count", m.featCardCount >= 6 ? 6 : m.featCardCount, 6);
console.log(`  row1 cards: ${m.row1Count}`);
checkRange("row1 card height >= 480", m.row1Height, 480, 9999);
check("card radius", parseFloat(m.cardRadius), 8, 0.5);
check("card border width", parseFloat(m.cardBorderW), 1, 0.1);
check("card gap", parseFloat(m.cardGap), 12, 2);
check("page bg", m.bodyBg, "rgb(18, 17, 12)");
check("footer bg", m.footerBg, "rgb(26, 25, 18)");
check("body font is Geist", m.bodyFont.includes("Geist") ? 1 : 0, 1);
if (m.tlLineX) {
  check("timeline line centered", Math.abs(m.tlLineX.lineCenter - m.tlLineX.olCenter), 0, 4);
} else {
  console.log("FAIL timeline line not found");
  failures++;
}
checkRange("timeline dots >= 5", m.tlDotCount, 5, 99);
check("timeline sides alternate L/R/L/R/L", JSON.stringify(m.tlAligns), JSON.stringify(["left", "right", "left", "right", "left"]));
check("learn-more links resolve", m.learnLinks.every((x) => x === true) ? 1 : 0, 1);
check("no horizontal scroll @1918", m.docScrollW - m.docClientW, 0, 1);

// overflow at other widths
for (const w of [360, 768, 1280]) {
  await page.setViewportSize({ width: w, height: 900 });
  await page.waitForTimeout(300);
  const ov = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  console.log(`${ov === 0 ? "PASS" : "FAIL"} no horizontal scroll @${w}: overflow=${ov}px`);
  if (ov !== 0) failures++;
}

await browser.close();
console.log(failures === 0 ? "DESIGN CHECK PASS" : `DESIGN CHECK FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
