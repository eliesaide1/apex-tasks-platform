import { useQuery } from "@tanstack/react-query";
import { GetContent } from "@/Shared/SharedService";

/** Refreshed after any change to a piece of content. */
export const CONTENT_KEYS = [["content"], ["dashboard"]] as const;

/**
 * The content calendar, polled on the same cadence as the sales board so the CEO and CTO
 * see a post go live within a few seconds of it being marked published.
 */
export function useContent(params: { platform?: string; status?: string; owner?: string }) {
  return useQuery({
    queryKey: ["content", params],
    queryFn: () => GetContent(params),
    refetchInterval: 12_000,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  });
}
