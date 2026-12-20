import clsx from "clsx";

export type Variant = "primary" | "secondary" | "inverse" | "ghost" | "dark";
export type Size = "lg" | "md" | "sm";

const variants: Record<Variant, string> = {
  /** Ink on paper in light mode, the accent in dark mode. */
  primary: "bg-primary text-primary-ink",
  secondary: "bg-transparent text-ink ring-1 ring-inset ring-[var(--divider)]",
  inverse: "bg-ink text-bg",
  ghost: "bg-transparent text-accent-text",
  /** The accent itself, for the one thing on a screen that should stand out. */
  dark: "bg-accent text-accent-ink",
};

const sizes: Record<Size, string> = {
  lg: "h-14 rounded-[14px] px-5 text-[16px]",
  md: "h-12 rounded-[12px] px-4 text-[15px]",
  sm: "h-11 rounded-full px-4 text-[15px]",
};

export function buttonClass({
  variant = "primary",
  size = "md",
  block = false,
}: { variant?: Variant; size?: Size; block?: boolean } = {}) {
  return clsx(
    "inline-flex select-none items-center justify-center gap-2 font-semibold transition active:scale-[.98] disabled:opacity-40",
    variants[variant],
    sizes[size],
    block && "w-full",
  );
}
