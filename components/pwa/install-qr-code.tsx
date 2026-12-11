"use client";

import { QRCodeSVG } from "qrcode.react";

export function InstallQrCode({ value, size = 200 }: { value: string; size?: number }) {
  return (
    <div className="inline-flex rounded-2xl bg-white p-3 shadow-lg">
      <QRCodeSVG value={value} size={size} level="M" marginSize={1} />
    </div>
  );
}
