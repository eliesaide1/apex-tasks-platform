import { useQuery } from "@tanstack/react-query";
import { GetLookups } from "@/Shared/SharedService";

export const lookupsKey = ["lookups"] as const;

/** Active people, departments, projects and clients for selectors. Invalidate `lookupsKey` after changing them. */
export function useLookups({ enabled = true }: { enabled?: boolean } = {}) {
  // Off for client accounts: the endpoint is staff-only, so asking would be refused and
  // the refusal is what the person would see.
  const q = useQuery({ queryKey: lookupsKey, queryFn: GetLookups, staleTime: 60_000, enabled });
  const data = q.data ?? { users: [], departments: [], projects: [], clients: [] };
  const userById = new Map(data.users.map((u) => [u.id, u]));
  return { ...q, ...data, userById };
}
