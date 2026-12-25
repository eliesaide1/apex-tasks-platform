import { ArrowUpRight, Check, Trash2, Undo2 } from "lucide-react";
import type { ContentPost, PostKind, PostPlatform, PostStatus } from "@/Shared/Types";
import { DeleteContent, SetContentStatus } from "@/Shared/SharedService";
import { useApiMutation } from "@/hooks/useApiMutation";
import { CONTENT_KEYS } from "@/hooks/useContent";
import { cn } from "@/Shared/format";
import { formatShortDate } from "@/Shared/format";
import { AP_Badge, type BadgeTone } from "./AP_Badge";
import { AP_Button } from "./AP_Button";

export const POST_PLATFORMS: PostPlatform[] = ["INSTAGRAM", "LINKEDIN", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "OTHER"];
export const PLATFORM_LABELS: Record<PostPlatform, string> = {
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  X: "X",
  OTHER: "Other",
};

export const POST_KINDS: PostKind[] = ["VIDEO", "REEL", "POST", "STORY", "ARTICLE", "OTHER"];
export const KIND_LABELS: Record<PostKind, string> = {
  VIDEO: "Video",
  REEL: "Reel",
  POST: "Post",
  STORY: "Story",
  ARTICLE: "Article",
  OTHER: "Other",
};

export const POST_STATUSES: PostStatus[] = ["PLANNED", "IN_PROGRESS", "PUBLISHED"];
export const STATUS_LABELS: Record<PostStatus, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In production",
  PUBLISHED: "Published",
};
const STATUS_TONES: Record<PostStatus, BadgeTone> = { PLANNED: "slate", IN_PROGRESS: "amber", PUBLISHED: "green" };

/** Each platform gets its own colour so a mixed list is scannable at a glance. */
const PLATFORM_TONES: Record<PostPlatform, BadgeTone> = {
  INSTAGRAM: "purple",
  LINKEDIN: "blue",
  FACEBOOK: "blue",
  TIKTOK: "slate",
  YOUTUBE: "red",
  X: "slate",
  OTHER: "slate",
};

function nextStatus(status: PostStatus): PostStatus | null {
  if (status === "PLANNED") return "IN_PROGRESS";
  if (status === "IN_PROGRESS") return "PUBLISHED";
  return null;
}
const NEXT_LABEL: Partial<Record<PostStatus, string>> = {
  PLANNED: "Start producing",
  IN_PROGRESS: "Mark published",
};

export function AP_PostRow({ post, showOwner }: { post: ContentPost; showOwner: boolean }) {
  const move = useApiMutation((status: string) => SetContentStatus(post.id, status), { invalidate: [...CONTENT_KEYS] });
  const remove = useApiMutation(() => DeleteContent(post.id), { invalidate: [...CONTENT_KEYS] });
  const busy = move.isPending || remove.isPending;
  const next = nextStatus(post.status);
  const published = post.status === "PUBLISHED";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
      <button
        type="button"
        disabled={busy || !next}
        title={next ? NEXT_LABEL[post.status] : "Already published"}
        onClick={() => next && move.mutate(next)}
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
          published ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 hover:border-brand-600 hover:bg-brand-50",
          !next && "cursor-not-allowed opacity-60",
        )}
      >
        {published && <Check className="size-3.5" />}
      </button>

      <div className="min-w-0 flex-1 sm:min-w-48">
        <p className="text-sm font-semibold text-slate-900">
          {post.title}
          {post.url && (
            <a
              href={post.url}
              target="_blank"
              rel="noreferrer noopener"
              title="Open the live post"
              className="ml-1.5 inline-flex text-brand-700 hover:text-brand-800"
            >
              <ArrowUpRight className="size-3.5" />
            </a>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
          <span>{KIND_LABELS[post.kind]}</span>
          {post.scheduledFor && !published && <span>· planned {formatShortDate(post.scheduledFor)}</span>}
          {post.publishedAt && <span>· published {formatShortDate(post.publishedAt)}</span>}
        </p>
        {post.caption && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{post.caption}</p>}
      </div>

      {showOwner && <span className="text-xs text-slate-500">{post.owner?.name ?? "Unassigned"}</span>}

      <AP_Badge tone={PLATFORM_TONES[post.platform]}>{PLATFORM_LABELS[post.platform]}</AP_Badge>
      <AP_Badge tone={STATUS_TONES[post.status]}>{STATUS_LABELS[post.status]}</AP_Badge>

      <div className="flex items-center gap-1.5">
        {next && (
          <AP_Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => move.mutate(next)}>
            {NEXT_LABEL[post.status]}
          </AP_Button>
        )}
        {published && (
          <AP_Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            title="Put it back in production"
            onClick={() => move.mutate("IN_PROGRESS")}
          >
            <Undo2 className="size-3.5" /> Reopen
          </AP_Button>
        )}
        <button
          type="button"
          disabled={busy}
          title="Remove from the plan"
          onClick={() => remove.mutate(undefined)}
          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </li>
  );
}
