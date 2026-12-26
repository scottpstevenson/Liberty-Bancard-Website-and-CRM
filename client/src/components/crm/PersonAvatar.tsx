import { cn } from "@/lib/utils";

const SIZE = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-16 w-16 text-xl" } as const;

/** First letters of the first and last word. An email or an empty name falls back to one letter, or a dash. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "").split("@")[0].split(/[\s._-]+/).filter(word => /[\p{L}\p{N}]/u.test(word));
  if (!words.length) return "–";
  return [words[0], ...(words.length > 1 ? [words[words.length - 1]] : [])].map(word => Array.from(word.replace(/^[^\p{L}\p{N}]+/u, ""))[0]).join("").toUpperCase();
}

/** Navy circle with initials. The name is always written next to it, so screen readers skip it. */
export function PersonAvatar({ name, size = "md", className }: { name: string | null | undefined; size?: keyof typeof SIZE; className?: string }) {
  return <span aria-hidden="true" data-testid="person-avatar" className={cn("grid shrink-0 select-none place-items-center rounded-full bg-[#14284B] font-semibold leading-none text-white", SIZE[size], className)}>{initialsOf(name)}</span>;
}
