import type { UserLite } from "@/Shared/Types";
import { AP_Avatar } from "./AP_Avatar";

/**
 * Who is on something, in one line.
 *
 * Names in full up to `show`, then faces alone, then a count — because a row listing six
 * names is a row whose other columns have nowhere to go, and the question being asked of
 * it is usually "is this mine" rather than "who are all six".
 */
export function AP_People({
  people,
  size = 16,
  show = 2,
  empty = "Unassigned",
  className,
}: {
  people: UserLite[];
  size?: number;
  /** How many to name before the rest become faces. */
  show?: number;
  empty?: string | null;
  className?: string;
}) {
  if (!people.length) return empty ? <span className={`italic ${className ?? ""}`}>{empty}</span> : null;

  const named = people.slice(0, show);
  const rest = people.slice(show);
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className ?? ""}`} title={people.map((p) => p.name).join(", ")}>
      {named.map((p) => (
        <span key={p.id} className="inline-flex min-w-0 items-center gap-1">
          <AP_Avatar name={p.name} src={p.avatarUrl} size={size} />
          <span className="truncate">{p.name}</span>
        </span>
      ))}
      {rest.length > 0 && (
        <span className="inline-flex items-center gap-1">
          {rest.slice(0, 3).map((p) => (
            <AP_Avatar key={p.id} name={p.name} src={p.avatarUrl} size={size} />
          ))}
          {rest.length > 3 && <span className="text-[11px] font-medium">+{rest.length - 3}</span>}
        </span>
      )}
    </span>
  );
}
