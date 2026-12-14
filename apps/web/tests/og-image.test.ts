import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PNG_PATH = join(__dirname, "..", "public", "og-image.png");

function pngSize(buf: Buffer): { width: number; height: number } {
  // PNG signature (8) + IHDR length/type (8) + width/height (8)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe("og-image.png", () => {
  const buf = readFileSync(PNG_PATH);

  it("is a valid PNG", () => {
    expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(buf.toString("ascii", 12, 16)).toBe("IHDR");
  });

  it("is 1200x630", () => {
    expect(pngSize(buf)).toEqual({ width: 1200, height: 630 });
  });

  it("is under 300 KB", () => {
    expect(buf.length).toBeLessThan(300 * 1024);
  });

  it("is not blank", () => {
    // IHDR is followed by IDAT compressed data; a fully uniform image
    // compresses to a tiny file. Require a minimum size as a smoke check.
    expect(buf.length).toBeGreaterThan(50 * 1024);
  });
});
