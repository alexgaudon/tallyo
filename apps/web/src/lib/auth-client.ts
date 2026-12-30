import { queryOptions, useQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { orpc, queryClient } from "@/utils/orpc";

const sessionQueryKey = ["session"] as const;
export type Session = NonNullable<
  Awaited<ReturnType<typeof orpc.auth.bootstrap.call>>
>;

/**
 * Check if users exist in the system
 */
export async function hasUsers(): Promise<boolean> {
  const result = await orpc.auth.hasUsers.call();
  return result.hasUsers || false;
}

/**
 * Sign out
 */
export async function signOut(): Promise<void> {
  await orpc.auth.signOut.call();
  await queryClient.cancelQueries();
  queryClient.setQueryData(sessionQueryKey, null);
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== sessionQueryKey[0],
  });
  queryClient.getMutationCache().clear();
}

/**
 * Initiate Discord OAuth flow
 */
export async function initiateDiscordAuth(): Promise<void> {
  const result = await orpc.auth.getDiscordAuthUrl.call();
  // Redirect to REST endpoint that sets cookie and redirects to Discord
  window.location.href = `/api/auth/discord/authorize?state=${result.state}`;
}

export const sessionQueryOptions = () =>
  queryOptions({
    queryKey: sessionQueryKey,
    queryFn: ({ signal }) => orpc.auth.bootstrap.call(undefined, { signal }),
    staleTime: (query) => {
      const expiresAt = query.state.data?.expiresAt;
      return expiresAt
        ? Math.max(
            0,
            Math.min(10_000, Date.parse(expiresAt) - query.state.dataUpdatedAt),
          )
        : 10_000;
    },
    refetchOnWindowFocus: "always",
  });

export const useSession = () => useQuery(sessionQueryOptions());

export const ensureSession = (isAuthenticated: boolean, from = "/") => {
  if (!isAuthenticated) {
    throw redirect({ to: "/signin", search: { from } });
  }
};
