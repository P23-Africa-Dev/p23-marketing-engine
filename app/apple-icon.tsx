import { ImageResponse } from "next/og";
import { readFileSync } from "node:fs";
import path from "node:path";

export const runtime = "nodejs";
export const contentType = "image/png";
export const size = {
  width: 180,
  height: 180,
};

function getP23LogoDataUri(): string {
  const filePath = path.join(process.cwd(), "public", "brand", "p23-africa-logo.png");
  const base64 = readFileSync(filePath).toString("base64");
  return `data:image/png;base64,${base64}`;
}

export default function AppleIcon() {
  const src = getP23LogoDataUri();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#081e24",
          borderRadius: "40px",
          padding: "16px",
          overflow: "hidden",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="P23 Africa"
          width={148}
          height={74}
          style={{ objectFit: "contain" }}
        />
      </div>
    ),
    size,
  );
}
