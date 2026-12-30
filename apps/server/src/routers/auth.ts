import {
  deleteSession,
  generateState,
  getDiscordAuthUrl,
  hasUsers,
} from "../lib/auth";
import { parseSessionToken } from "../lib/cookies";
import { publicProcedure } from "../lib/orpc";
import { readUserMeta } from "./meta";
import { readUserSettings } from "./settings";

export const authRouter = {
  hasUsers: publicProcedure.handler(async () => {
    const usersExist = await hasUsers();
    return { hasUsers: usersExist };
  }),

  getSession: publicProcedure.handler(async ({ context }) => {
    // Parse session token from request headers
    // Note: We need to access the raw request to get cookies
    // Since context already has session, we can use that
    if (!context.session) {
      return { session: null };
    }

    return {
      session: {
        user: context.session.user,
        expiresAt: context.session.expiresAt.toISOString(),
      },
    };
  }),

  bootstrap: publicProcedure.handler(async ({ context }) => {
    if (!context.session) return null;

    const { user, expiresAt } = context.session;
    const [settings, meta] = await Promise.all([
      readUserSettings(user.id),
      readUserMeta(user.id),
    ]);

    return { user, expiresAt: expiresAt.toISOString(), settings, meta };
  }),

  signOut: publicProcedure.handler(async ({ context }) => {
    const sessionToken = parseSessionToken(context.cookieHeader);

    if (sessionToken) {
      await deleteSession(sessionToken);
    }

    return { success: true };
  }),

  getDiscordAuthUrl: publicProcedure.handler(async () => {
    const state = generateState();
    const authUrl = getDiscordAuthUrl(state);
    return { url: authUrl, state };
  }),
};
