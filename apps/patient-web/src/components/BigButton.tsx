import type { ButtonHTMLAttributes } from "react";

export function BigButton({
  tone = "neutral",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "yes" | "no" | "neutral" | "primary" }) {
  return <button className={`big-button tone-${tone} ${className}`} {...rest} />;
}
