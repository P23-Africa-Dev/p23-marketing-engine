import Image from "next/image";

type P23BrandMarkProps = {
  size?: number;
  className?: string;
};

export function P23BrandMark({ size = 38, className = "" }: P23BrandMarkProps) {
  return (
    <Image
      src="/brand/p23-africa-mark-v2.png"
      alt="P23 Africa"
      width={size}
      height={size}
      unoptimized
      priority
      className={`object-contain ${className}`}
    />
  );
}
