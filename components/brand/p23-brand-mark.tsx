import Image from "next/image";

type P23BrandMarkProps = {
  /** Rendered height in pixels (wordmark has a 2:1 aspect ratio). */
  height?: number;
  /** Backwards-compatible alias for `height`. */
  size?: number;
  className?: string;
};

export function P23BrandMark({
  height,
  size,
  className = "",
}: P23BrandMarkProps) {
  const resolvedHeight = height ?? size ?? 32;
  const resolvedWidth = Math.round(resolvedHeight * 2);

  return (
    <Image
      src="/brand/p23-africa-logo.png"
      alt="P23 Africa"
      width={resolvedWidth}
      height={resolvedHeight}
      unoptimized
      priority
      className={`object-contain select-none ${className}`}
      style={{ height: resolvedHeight, width: "auto" }}
    />
  );
}
