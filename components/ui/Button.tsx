import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "danger" | "secondary" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

const variantClass: Record<ButtonVariant, string> = {
  primary: "bg-gradient-to-br from-brand-from to-brand-to text-white shadow-sm hover:from-brand-from-hover hover:to-brand-to-hover",
  danger: "bg-gradient-to-br from-danger-from to-danger-to text-white shadow-sm hover:from-danger-from-hover hover:to-danger-to-hover",
  secondary: "border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
  ghost: "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
};

const sizeClass: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1 text-xs [&_svg]:h-3.5 [&_svg]:w-3.5",
  md: "px-4 py-2 text-sm [&_svg]:h-4 [&_svg]:w-4",
  lg: "w-full px-4 py-2 text-sm [&_svg]:h-4 [&_svg]:w-4",
};

export default function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none [&_svg]:shrink-0",
        variantClass[variant],
        sizeClass[size],
        className
      )}
      {...props}
    />
  );
}
