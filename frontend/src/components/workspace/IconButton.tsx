import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/primitives";
import "./shell.css";

export type IconButtonProps = Omit<ComponentProps<typeof Button>, "children"> & {
  label: string;
  children: ReactNode;
};

/** Keep the accessible action name alongside the compact visual control. */
export function IconButton({
  label,
  children,
  className = "",
  variant = "ghost",
  ...rest
}: IconButtonProps) {
  return (
    <Button
      type="button"
      variant={variant}
      {...rest}
      aria-label={label}
      title={rest.title ?? label}
      className={`ws-icon-button ${className}`}
    >
      <span aria-hidden="true" className="ws-icon-button__glyph">{children}</span>
    </Button>
  );
}
