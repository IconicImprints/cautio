import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", ".screenshots");
mkdirSync(outDir, { recursive: true });

const widths = [360, 768, 1280, 1920];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });

for (const width of widths) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
  });
  await page.goto(base, { waitUntil: "networkidle" });
  // let reveal animations finish
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: join(outDir, `home-${width}.png`),
    fullPage: true,
  });
  // horizontal scroll check
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  console.log(`width ${width}: horizontal overflow = ${overflow}px`);
  await page.close();
}

await browser.close();
console.log("done");
