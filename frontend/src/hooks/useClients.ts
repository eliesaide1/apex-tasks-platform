import { useQuery } from "@tanstack/react-query";
import { GetClients } from "@/Shared/SharedService";
import { lookupsKey } from "./useLookups";

/** Anything that changes a client changes the name shown on every request. */
export const CLIENT_KEYS = [["clients"], lookupsKey, ["tasks"]] as const;

export function useClients() {
  return useQuery({ queryKey: ["clients"], queryFn: GetClients });
}
