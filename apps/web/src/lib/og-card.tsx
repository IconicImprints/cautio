import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Shared Open Graph / Twitter card design (1200x630).
// Uses the same Geist faces as the site, loaded from the installed
// geist package — no network font fetches.

function findGeistSansDir(): string {
  // geist is an npm-workspace dependency; its location in node_modules
  // depends on hoisting, so walk up from cwd until we find it.
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(
      dir,
      "node_modules",
      "geist",
      "dist",
      "fonts",
      "geist-sans",
    );
    if (existsSync(path.join(candidate, "Geist-Regular.ttf"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error("geist-sans fonts not found in node_modules");
}

const geistSansDir = findGeistSansDir();

export const ogFonts = [
  {
    name: "Geist",
    data: readFileSync(path.join(geistSansDir, "Geist-Regular.ttf")),
    weight: 400 as const,
    style: "normal" as const,
  },
  {
    name: "Geist",
    data: readFileSync(path.join(geistSansDir, "Geist-Medium.ttf")),
    weight: 500 as const,
    style: "normal" as const,
  },
];

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#f2542d" stroke-width="2" stroke-linecap="round" stroke-dasharray="44 13" transform="rotate(38 12 12)"/><circle cx="12" cy="12" r="2.6" fill="#f2542d"/></svg>`;
const LOGO_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString("base64")}`;

export function OgCard() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "84px",
        background: "#12110C",
        color: "#EDECE4",
        fontFamily: "Geist",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_DATA_URI} width={46} height={46} alt="" />
        <div style={{ fontSize: 38, fontWeight: 500, letterSpacing: "-0.02em" }}>
          Cautio
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          fontSize: 84,
          fontWeight: 400,
          lineHeight: 1.12,
          letterSpacing: "-0.02em",
          maxWidth: 1040,
        }}
      >
        <div style={{ color: "#EDECE4" }}>See who&apos;s attacking your login.</div>
        <div style={{ color: "#8A887D" }}>Ban them from one place.</div>
      </div>

      <div
        style={{
          display: "flex",
          fontSize: 26,
          color: "#8A887D",
        }}
      >
        Free and open source · cautio.dev
      </div>
    </div>
  );
}
