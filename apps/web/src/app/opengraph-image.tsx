import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Cautio — security monitoring and user moderation for developers";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#12110C",
          color: "#EDECE4",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 9999,
              border: "2px solid #6EE7B7",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: 9999,
                background: "#6EE7B7",
              }}
            />
          </div>
          <div style={{ fontSize: 40, fontWeight: 500 }}>Cautio</div>
        </div>
        <div
          style={{
            marginTop: 40,
            fontSize: 56,
            fontWeight: 500,
            lineHeight: 1.1,
            letterSpacing: "-0.03em",
            maxWidth: 900,
          }}
        >
          Security monitoring and moderation for developers
        </div>
        <div style={{ marginTop: 24, fontSize: 28, color: "#8A887D" }}>
          See who&apos;s attacking your login. Ban them from one place.
        </div>
      </div>
    ),
    size,
  );
}
