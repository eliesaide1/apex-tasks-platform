import { useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import type { PostPlatform, PostStatus } from "@/Shared/Types";
import { CreateContent } from "@/Shared/SharedService";
import { formValues } from "@/Shared/SharedFunctions";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useContent, CONTENT_KEYS } from "@/hooks/useContent";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useLookups } from "@/hooks/useLookups";
import { cn } from "@/Shared/format";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_Field } from "@/components/AP_Field";
import { AP_Input } from "@/components/AP_Input";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import {
  AP_PostRow,
  KIND_LABELS,
  PLATFORM_LABELS,
  POST_KINDS,
  POST_PLATFORMS,
  POST_STATUSES,
  STATUS_LABELS,
} from "@/components/AP_PostRow";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_Select } from "@/components/AP_Select";
import { AP_Textarea } from "@/components/AP_Textarea";

export default function ContentScreen() {
  useDocumentTitle("Content");
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [owner, setOwner] = useState("");
  const [adding, setAdding] = useState(false);
  const { users } = useLookups();

  const q = useContent({
    platform: platform || undefined,
    status: status || undefined,
    owner: owner || undefined,
  });
  const board = q.data;

  const create = useApiMutation((body: Record<string, unknown>) => CreateContent(body), {
    invalidate: [...CONTENT_KEYS],
  });

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    create.mutate(formValues(form), {
      onSuccess: () => {
        form.reset();
        setAdding(false);
      },
    });
  }

  const posts = board?.posts ?? [];

  return (
    <div className="max-w-5xl">
      <AP_PageHeader
        title="Content"
        count={board?.total}
        description={
          board?.scope === "all"
            ? "Everything marketing is putting out, per platform. Updates appear here within a few seconds."
            : "Your content plan. One row per platform — tick it along as it goes out."
        }
      />

      {board && (
        <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatus("")}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-left transition-colors",
              status === "" ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300",
            )}
          >
            <p className="text-lg font-bold text-slate-900">{board.total}</p>
            <p className="text-xs text-slate-500">All</p>
          </button>
          {POST_STATUSES.map((s: PostStatus) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(status === s ? "" : s)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                status === s ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300",
              )}
            >
              <p className="text-lg font-bold text-slate-900">{board.byStatus[s]}</p>
              <p className="text-xs text-slate-500">{STATUS_LABELS[s]}</p>
            </button>
          ))}
        </div>
      )}

      {/* Per-platform counts double as filters — the question is usually "what have we
          put on LinkedIn?" rather than "what is planned?". */}
      {board && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          {POST_PLATFORMS.filter((p) => board.byPlatform[p] > 0 || platform === p).map((p: PostPlatform) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(platform === p ? "" : p)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                platform === p
                  ? "border-brand-600 bg-brand-50 text-brand-800"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
              )}
            >
              {PLATFORM_LABELS[p]} <span className="text-slate-400">{board.byPlatform[p]}</span>
            </button>
          ))}
          {q.isFetching && (
            <span className="ml-1 inline-flex items-center gap-1 text-xs text-slate-400">
              <RefreshCw className="size-3 animate-spin" /> refreshing
            </span>
          )}
        </div>
      )}

      <AP_Card className="mb-5">
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex w-full items-center gap-2 px-5 py-3.5 text-sm font-semibold text-brand-700"
        >
          <Plus className="size-4" /> Add a video or post
        </button>
        {adding && (
          <form onSubmit={onCreate} className="grid gap-3 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
            <AP_Field label="Title" className="sm:col-span-2">
              <AP_Input name="title" required maxLength={200} autoFocus placeholder="What is going out?" />
            </AP_Field>
            <AP_Field label="Platform" hint="One row per platform">
              <AP_Select name="platform" defaultValue="INSTAGRAM">
                {POST_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_LABELS[p]}
                  </option>
                ))}
              </AP_Select>
            </AP_Field>
            <AP_Field label="Type">
              <AP_Select name="kind" defaultValue="POST">
                {POST_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </AP_Select>
            </AP_Field>
            <AP_Field label="Planned for">
              <AP_Input name="scheduledFor" type="date" />
            </AP_Field>
            <AP_Field label="Link" hint="Once it is live">
              <AP_Input name="url" type="url" maxLength={600} placeholder="https://" />
            </AP_Field>
            {board?.canAssign && (
              <AP_Field label="Owner" hint="Leave blank to keep it yourself">
                <AP_Select name="owner" defaultValue="">
                  <option value="">Me</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </AP_Select>
              </AP_Field>
            )}
            <AP_Field label="Caption or notes" className="sm:col-span-2">
              <AP_Textarea name="caption" rows={2} maxLength={3000} />
            </AP_Field>
            <div className="flex justify-end sm:col-span-2">
              <AP_Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add to the plan"}
              </AP_Button>
            </div>
          </form>
        )}
      </AP_Card>

      <AP_Card>
        <AP_CardHeader
          title={platform ? PLATFORM_LABELS[platform as PostPlatform] : "Everything"}
          action={
            board?.canAssign ? (
              <AP_Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-44">
                <option value="">Everyone</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </AP_Select>
            ) : undefined
          }
        />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          {posts.length === 0 ? (
            <AP_EmptyState
              title={platform || status || owner ? "Nothing matches that" : "Nothing planned yet"}
              description={
                platform || status || owner
                  ? "Clear the filters to see everything."
                  : "Add each video or post, one row per platform, and tick them along as they go live."
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {posts.map((p) => (
                <AP_PostRow key={p.id} post={p} showOwner={board?.scope === "all"} />
              ))}
            </ul>
          )}
        </AP_QueryState>
      </AP_Card>
    </div>
  );
}
