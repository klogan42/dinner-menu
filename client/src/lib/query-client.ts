import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { LOAD_ERROR, SAVE_ERROR, reportError } from "./notify";

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: () => reportError(LOAD_ERROR) }),
    mutationCache: new MutationCache({ onError: () => reportError(SAVE_ERROR) }),
    defaultOptions: {
      // Refetching on focus picks up what others in the household changed.
      // Offline, still ask: the service worker answers with the last saved copy.
      queries: { staleTime: 30_000, refetchOnWindowFocus: true, networkMode: "offlineFirst" },
      // Offline, fail right away instead of queueing a change that a reload would lose.
      mutations: { networkMode: "always" },
    },
  });
}
