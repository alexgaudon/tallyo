import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

vi.mock("./jev", () => ({
  isJevEnabled: vi.fn(() => true),
  suggestForTransactions: vi.fn(),
}));

import { db } from "@/db";
import { category, suggestionJob, transaction, user } from "@/db/schema";
import { isJevEnabled, suggestForTransactions } from "@/lib/jev";
import {
  type SuggestionEvent,
  subscribeToSuggestions,
} from "@/lib/suggestion-events";
import {
  enqueueSuggestionJobs,
  runSuggestionBatchOnce,
} from "@/lib/suggestion-queue";

// Integration: needs a real database. Read/write, but every row it creates is
// removed afterwards.
const run = describe.skipIf(!process.env.DATABASE_URL);

run("suggestion queue", () => {
  const userId = `suggestion-queue-test-${randomUUID()}`;
  const categoryId = randomUUID();

  beforeAll(async () => {
    const now = new Date();
    await db.insert(user).values({
      id: userId,
      name: "Suggestion queue test",
      email: `${userId}@example.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db
      .insert(category)
      .values({ id: categoryId, userId, name: "Test category" });
  });

  afterEach(async () => {
    // Deleting the transaction also deletes its jobs so the next test starts
    // with none of this suite's previous work queued.
    await db.delete(transaction).where(eq(transaction.userId, userId));
  });

  afterAll(async () => {
    await db.delete(category).where(eq(category.id, categoryId));
    await db.delete(user).where(eq(user.id, userId));
  });

  async function createTransaction(
    overrides: Partial<typeof transaction.$inferInsert> = {},
  ) {
    const [created] = await db
      .insert(transaction)
      .values({
        userId,
        amount: -1999,
        date: "2026-01-15",
        transactionDetails: `JEV TEST ${Date.now()}-${Math.random().toString(36).slice(2)}`,
        ...overrides,
      })
      .returning();
    return created;
  }

  async function enqueueDueSuggestion(transactionId: string) {
    await enqueueSuggestionJobs([transactionId], userId);
    // Postgres sets the default runAt; the worker compares it to the JS clock.
    await db
      .update(suggestionJob)
      .set({ runAt: new Date(0) })
      .where(eq(suggestionJob.transactionId, transactionId));
  }

  it("does not enqueue when Jev is disabled", async () => {
    vi.mocked(isJevEnabled).mockReturnValueOnce(false);

    const created = await createTransaction();
    await enqueueSuggestionJobs([created.id], userId);

    const jobs = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(jobs).toHaveLength(0);
  });

  it("enqueues one job per transaction, idempotently", async () => {
    const created = await createTransaction();
    await enqueueSuggestionJobs([created.id], userId);
    await enqueueSuggestionJobs([created.id], userId);

    const jobs = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe("pending");
  });

  it("writes the suggestion, completes the job, and publishes an event", async () => {
    const created = await createTransaction();
    await enqueueDueSuggestion(created.id);
    vi.mocked(suggestForTransactions).mockResolvedValue(
      new Map([[created.id, { categoryId, categoryConfidence: 0.91 }]]),
    );

    const events: SuggestionEvent[] = [];
    const unsubscribe = subscribeToSuggestions(userId, (event) =>
      events.push(event),
    );
    await runSuggestionBatchOnce();
    unsubscribe();

    const [updated] = await db
      .select()
      .from(transaction)
      .where(eq(transaction.id, created.id));
    expect(updated.suggestedCategoryId).toBe(categoryId);
    expect(updated.suggestedCategoryConfidence).toBeCloseTo(0.91);

    const [job] = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(job.status).toBe("done");
    expect(
      events.some(
        (event) =>
          event.transactionId === created.id &&
          event.suggestedCategoryId === categoryId,
      ),
    ).toBe(true);
  });

  it("does not overwrite a category assigned in the meantime", async () => {
    const created = await createTransaction({ categoryId });
    await enqueueDueSuggestion(created.id);
    vi.mocked(suggestForTransactions).mockResolvedValue(
      new Map([[created.id, { categoryId, categoryConfidence: 0.99 }]]),
    );

    await runSuggestionBatchOnce();

    const [updated] = await db
      .select()
      .from(transaction)
      .where(eq(transaction.id, created.id));
    expect(updated.suggestedCategoryId).toBeNull();

    const [job] = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(job.status).toBe("done");
  });

  it("reschedules a failure with backoff, then gives up at the max attempts", async () => {
    const created = await createTransaction();
    await enqueueDueSuggestion(created.id);
    vi.mocked(suggestForTransactions).mockRejectedValue(
      new Error("provider down"),
    );

    await runSuggestionBatchOnce();

    let [job] = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(job.status).toBe("pending");
    expect(job.attempts).toBe(1);
    expect(job.lastError).toContain("provider down");
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now());

    // Pretend it has already failed twice; the next failure is terminal.
    await db
      .update(suggestionJob)
      .set({ attempts: 2, runAt: new Date(Date.now() - 1000) })
      .where(eq(suggestionJob.id, job.id));

    await runSuggestionBatchOnce();

    [job] = await db
      .select()
      .from(suggestionJob)
      .where(eq(suggestionJob.transactionId, created.id));
    expect(job.status).toBe("failed");
    expect(job.attempts).toBe(3);
  });
});
