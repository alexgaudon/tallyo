import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.hoisted(() => {
  process.env.DISCORD_CLIENT_ID ||= "test-client-id";
  process.env.DISCORD_CLIENT_SECRET ||= "test-client-secret";
  process.env.CORS_ORIGIN ||= "http://localhost:3001";
});

import { db } from "@/db";
import { session, user } from "@/db/schema";
import { deleteSession, getSession } from "./auth";

describe.skipIf(!process.env.DATABASE_URL)("session lookup", () => {
  const sessionUser = {
    id: randomUUID(),
    name: "Session lookup test",
    email: `${randomUUID()}@example.test`,
    image: null,
  };

  beforeAll(async () => {
    const now = new Date();
    await db.insert(user).values({
      ...sessionUser,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await db.delete(user).where(eq(user.id, sessionUser.id));
  });

  async function addSession(expiresAt: Date) {
    const id = randomUUID();
    const token = randomUUID();
    const now = new Date();
    await db.insert(session).values({
      id,
      token,
      userId: sessionUser.id,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });
    return { id, token };
  }

  it("returns the session and its user until sign-out revokes the token", async () => {
    const expiresAt = new Date(Date.now() + 86_400_000);
    const { id, token } = await addSession(expiresAt);

    await expect(getSession(token)).resolves.toEqual({
      user: sessionUser,
      session: { id, expiresAt },
    });
    await deleteSession(token);
    await expect(getSession(token)).resolves.toBeNull();
  });

  it("rejects and removes an expired session", async () => {
    const { token } = await addSession(new Date(Date.now() - 60_000));

    await expect(getSession(token)).resolves.toBeNull();
    await expect(
      db.select().from(session).where(eq(session.token, token)),
    ).resolves.toEqual([]);
  });

  it("returns null for a missing or unknown token", async () => {
    await expect(getSession(null)).resolves.toBeNull();
    await expect(getSession(randomUUID())).resolves.toBeNull();
  });
});
