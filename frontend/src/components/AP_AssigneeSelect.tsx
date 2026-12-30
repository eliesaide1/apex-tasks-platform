import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AssignTask } from "@/Shared/SharedService";
import type { TeamPerson, UserLite } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { TASK_KEYS } from "@/hooks/useTasks";
import { cn } from "@/Shared/format";
import { AP_Button } from "./AP_Button";
import { AP_People } from "./AP_People";
import { AP_PeoplePicker } from "./AP_PeoplePicker";

/**
 * Hands a task to one person or several, from the row itself.
 *
 * Saved on Done rather than on each tick: a shared task is picked a person at a time, and
 * saving per tick would send an email to the first person while the second was still
 * being chosen.
 */
export function AP_AssigneeSelect({
  taskId,
  current,
  team,
  className,
}: {
  taskId: string;
  current: UserLite[];
  team: TeamPerson[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(() => current.map((p) => p.id));
  const box = useRef<HTMLDivElement>(null);

  // Somebody else may reassign it while this is on screen.
  useEffect(() => {
    if (!open) setPicked(current.map((p) => p.id));
  }, [current, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const save = useApiMutation(() => AssignTask(taskId, picked), {
    invalidate: [...TASK_KEYS],
    onSuccess: () => setOpen(false),
  });

  return (
    <span ref={box} className={cn("relative inline-flex", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-xs hover:bg-slate-50"
        aria-label="Who is on this task"
      >
        <AP_People people={current} size={16} show={1} empty="Assign to…" />
        <ChevronDown className="size-3 shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-20 mt-1 w-[min(17rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <AP_PeoplePicker name="assignees" people={team} value={picked} onChange={setPicked} />
          <div className="mt-2 flex justify-end gap-2">
            <AP_Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </AP_Button>
            <AP_Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate(undefined)}>
              {save.isPending ? "Saving…" : "Done"}
            </AP_Button>
          </div>
        </div>
      )}
    </span>
  );
}
