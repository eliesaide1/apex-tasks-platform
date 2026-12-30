import { type ReactNode } from "react";
import { cn } from "@/Shared/format";

export function AP_Field({
  label,
  hint,
  children,
  className,
  group = false,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  /**
   * The field holds several controls of its own — a set of checkboxes, say.
   *
   * It is then a heading over a group rather than a label for one input, and it must not
   * be a <label>: a label wrapping several controls points at the first of them, so a
   * click meant for the third person in a list ticks the first. Nested labels are invalid
   * HTML for exactly this reason, and browsers resolve them by guessing.
   */
  group?: boolean;
}) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className={cn("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </Tag>
  );
}
