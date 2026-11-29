import { useQuery } from "@tanstack/react-query";
import { GetLeads } from "@/Shared/SharedService";

/** Refreshed after any change to a prospect. */
export const LEAD_KEYS = [["leads"], ["dashboard"]] as const;

/**
 * The sales board.
 *
 * Polled every 12 seconds, and again whenever the tab regains focus, so a tick the
 * salesperson makes shows up on the CEO's and CTO's screens within a few seconds without
 * anyone refreshing. That is deliberately polling rather than a live socket: the app has
 * no socket layer, a pipeline changes a handful of times an hour rather than continuously,
 * and one small request every twelve seconds is far less to go wrong than a connection
 * that has to survive sleeping laptops and a proxy in front of it.
 */
export function useLeads(params: { stage?: string; owner?: string; search?: string }) {
  return useQuery({
    queryKey: ["leads", params],
    queryFn: () => GetLeads(params),
    refetchInterval: 12_000,
    refetchOnWindowFocus: true,
    // Keep the previous board on screen while a filter change loads, so the list doesn't
    // blink empty on every keystroke in the search box.
    placeholderData: (prev) => prev,
  });
}
