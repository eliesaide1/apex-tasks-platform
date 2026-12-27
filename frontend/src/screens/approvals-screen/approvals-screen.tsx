import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Undo2 } from "lucide-react";
import { GetApprovals, ReopenRequest, SignOffRequest } from "@/Shared/SharedService";
import { confirmAction } from "@/Shared/SharedFunctions";
import type { TreeRequest } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_RequestTreeNode } from "@/components/AP_RequestTreeNode";

const KEY = ["approvals"] as const;

/**
 * Delivered work, waiting for somebody to actually try it.
 *
 * Finalising a request says the work is done. It does not say anybody has looked at it,
 * and those are two different claims made by two different people — a request that closes
 * on the first of them is the one the client finds the bugs in. So delivery moves it here
 * instead of ending it: out of the task tree, in front of an admin, until it is either
 * signed off or sent back.
 *
 * It is the task tree's own rows, deliberately. Testing something means reading the same
 * request and the same tasks the people who built it were reading, and a second way of
 * drawing them is a second thing to keep true.
 */
export default function ApprovalsScreen() {
  useDocumentTitle("Approval tasks");
  const client = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: GetApprovals });
  const [now] = useState(() => new Date());

  const refresh = () => client.invalidateQueries();
  const requests = q.data?.requests ?? [];

  return (
    <div className="max-w-5xl">
      <AP_PageHeader
        title="Approval tasks"
        count={q.data ? requests.length : undefined}
        description="Delivered and waiting to be tested. Sign one off when it holds up, or raise a bug on it and it goes back to the team."
      />
      <AP_QueryState isLoading={q.isLoading} error={q.error}>
        {requests.length === 0 ? (
          <AP_EmptyState title="Nothing waiting" description="Requests appear here when their delivery is finalised." />
        ) : (
          <div className="space-y-4">
            {requests.map((r) => (
              <Row key={r.id} r={r} now={now} onDone={refresh} />
            ))}
          </div>
        )}
      </AP_QueryState>
    </div>
  );
}

function Row({ r, now, onDone }: { r: TreeRequest; now: Date; onDone: () => void }) {
  const signOff = useApiMutation(() => SignOffRequest(r.number), { invalidate: [[...KEY]], onSuccess: onDone });
  const reopen = useApiMutation(() => ReopenRequest(r.number), { invalidate: [[...KEY]], onSuccess: onDone });
  const busy = signOff.isPending || reopen.isPending;

  return (
    <AP_Card className="p-4">
      <ul>
        <AP_RequestTreeNode r={r} now={now} showProject showClient doneHidden={0} />
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <AP_Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() =>
            confirmAction({
              title: `Sign off #${r.number}?`,
              message: "It is finished for good and leaves this page. Do this once you have tried it.",
              confirmLabel: "Sign it off",
              onConfirm: () => signOff.mutate(undefined),
            })
          }
        >
          <Check className="size-3.5" /> {signOff.isPending ? "Signing off…" : "Tested — sign off"}
        </AP_Button>
        <AP_Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() =>
            confirmAction({
              title: `Send #${r.number} back?`,
              message: "It reopens on the tasks page for the team to pick up again.",
              confirmLabel: "Send it back",
              onConfirm: () => reopen.mutate(undefined),
            })
          }
        >
          <Undo2 className="size-3.5" /> Send it back
        </AP_Button>
        {/* The usual way back is a bug: open the request, report what went wrong, and it
            reopens on its own. Said here because the button above looks like the only way. */}
        <span className="ml-auto text-xs text-slate-500">
          Found something wrong? Open the request and report a bug — that sends it back on its own.
        </span>
      </div>
    </AP_Card>
  );
}
