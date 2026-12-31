import type { ImgHTMLAttributes } from "react";

type BrandProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & { tone?: "primary" | "reverse" };

// The enclosing link supplies the accessible product name. Artwork is decorative.
export function BrandMark({ tone = "reverse", width = 28, height = 28, ...props }: BrandProps) {
  return <img {...props} src={`/branding/icon-${tone}.svg`} alt="" width={width} height={height} />;
}

export function BrandWordmark({ tone = "reverse", width = 112, height = 32, ...props }: BrandProps) {
  return <img {...props} src={`/branding/logo-horizontal${tone === "reverse" ? "-reverse" : ""}.svg`} alt="" width={width} height={height} />;
}
