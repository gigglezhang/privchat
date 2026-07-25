import { cn } from "@/lib/utils";

export default function IconButton({
  icon,
  title,
  danger,
  badge,
  active,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: React.ReactNode;
  title: string;
  danger?: boolean;
  badge?: number;
  active?: boolean;
}) {
  return (
    <button
      title={title}
      aria-label={title}
      className={cn(
        "relative rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 [&_svg]:h-4.5 [&_svg]:w-4.5",
        danger && "hover:text-red-500 dark:hover:text-red-400",
        active && "text-blue-500 dark:text-blue-400",
        className
      )}
      {...props}
    >
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-medium text-white">
          {badge}
        </span>
      )}
    </button>
  );
}
