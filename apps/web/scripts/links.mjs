import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage();
await page.goto(base, { waitUntil: "networkidle" });

// collect internal links + anchors
const links = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (href && !href.startsWith("mailto:")) out.push(href);
  });
  return [...new Set(out)];
});

let failures = 0;
const seen = new Set();
for (const href of links) {
  if (href.startsWith("#")) {
    const id = href.slice(1);
    const ok = await page.evaluate(
      (i) => !!document.getElementById(i),
      id,
    );
    console.log(`anchor ${href}: ${ok ? "ok" : "MISSING"}`);
    if (!ok) failures++;
    continue;
  }
  const url = new URL(href, base);
  if (url.origin === new URL(base).origin) {
    const path = url.pathname;
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await page.request.get(base + path);
    console.log(`internal ${path}: ${res.status()}`);
    if (!res.ok()) failures++;
    if (url.hash) {
      const target = await page.evaluate(
        async ({ p, h }) => {
          const r = await fetch(p);
          const html = await r.text();
          const doc = new DOMParser().parseFromString(html, "text/html");
          return !!doc.getElementById(h.slice(1));
        },
        { p: path, h: url.hash },
      );
      console.log(`  anchor ${url.hash}: ${target ? "ok" : "MISSING"}`);
      if (!target) failures++;
    }
  } else {
    const res = await page.request.get(url.href, { timeout: 15000 });
    console.log(`external ${url.href}: ${res.status()}`);
    if (res.status() !== 200) failures++;
  }
}

// also check /login and /signup pages' links
for (const route of ["/login", "/signup"]) {
  await page.goto(base + route, { waitUntil: "networkidle" });
  const sub = await page.evaluate(() =>
    [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
  );
  for (const href of sub) {
    const url = new URL(href, base + route);
    if (url.origin === new URL(base).origin) {
      const res = await page.request.get(url.href.split("#")[0]);
      console.log(`${route} link ${href}: ${res.status()}`);
      if (!res.ok()) failures++;
    }
  }
}

await browser.close();
console.log(failures === 0 ? "LINKS PASS" : `LINKS FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
