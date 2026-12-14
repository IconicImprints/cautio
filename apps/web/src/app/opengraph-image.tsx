import { ImageResponse } from "next/og";
import { OgCard, ogFonts } from "@/lib/og-card";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "Cautio: See who's attacking your login. Ban them from one place.";

export default function OpengraphImage() {
  return new ImageResponse(<OgCard />, {
    ...size,
    fonts: ogFonts,
  });
}
