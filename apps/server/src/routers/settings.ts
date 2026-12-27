import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { settings } from "../db/schema/app";
import { createOrUpdateAuthToken, deleteAuthToken } from "../lib/auth-token";
import { protectedProcedure } from "../lib/orpc";

export async function readUserSettings(userId: string) {
  const findSettings = () =>
    db.query.settings.findFirst({
      where: eq(settings.userId, userId),
      columns: {
        displayName: true,
        isDevMode: true,
        isPrivacyMode: true,
        webhookUrls: true,
        payAnchorDate: true,
      },
    });

  let userSettings = await findSettings();
  if (!userSettings) {
    await db.insert(settings).values({ userId }).onConflictDoNothing({
      target: settings.userId,
    });
    userSettings = await findSettings();
  }

  if (!userSettings) {
    throw new Error("Failed to initialize user settings.");
  }

  return {
    displayName: userSettings.displayName ?? null,
    isDevMode: userSettings.isDevMode,
    isPrivacyMode: userSettings.isPrivacyMode,
    webhookUrls: userSettings.webhookUrls ?? [],
    payAnchorDate: userSettings.payAnchorDate ?? null,
  };
}

export const settingsRouter = {
  getUserSettings: protectedProcedure.handler(async ({ context }) => {
    return { settings: await readUserSettings(context.session.user.id) };
  }),
  updateSettings: protectedProcedure
    .input(
      z.object({
        displayName: z.string().trim().max(50).nullable().optional(),
        isDevMode: z.boolean(),
        isPrivacyMode: z.boolean(),
        webhookUrls: z.array(z.url()).optional(),
        // A single known pay day (YYYY-MM-DD); clearing it turns the pay day
        // countdown off.
        payAnchorDate: z.iso.date().nullable().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      try {
        const updateData: {
          displayName?: string | null;
          isDevMode: boolean;
          isPrivacyMode: boolean;
          webhookUrls?: string[];
          payAnchorDate?: string | null;
          updatedAt: Date;
        } = {
          isDevMode: input.isDevMode,
          isPrivacyMode: input.isPrivacyMode,
          updatedAt: new Date(),
        };

        if (input.displayName !== undefined) {
          // An empty value clears the display name; null means not set.
          updateData.displayName =
            input.displayName === "" ? null : input.displayName;
        }

        if (input.webhookUrls !== undefined) {
          updateData.webhookUrls = input.webhookUrls;
        }

        if (input.payAnchorDate !== undefined) {
          updateData.payAnchorDate = input.payAnchorDate;
        }

        const updatedSettings = await db
          .update(settings)
          .set(updateData)
          .where(eq(settings.userId, context.session.user.id))
          .returning();

        if (!updatedSettings || updatedSettings.length === 0) {
          throw new Error("Settings not found or update failed");
        }

        return {
          settings: updatedSettings[0],
        };
      } catch (error) {
        if (error instanceof Error) {
          throw new Error(`Failed to update settings: ${error.message}`);
        }
        throw new Error("An unexpected error occurred while updating settings");
      }
    }),
  generateAuthToken: protectedProcedure.handler(async ({ context }) => {
    try {
      const token = await createOrUpdateAuthToken(context.session.user.id);
      return {
        token,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to generate auth token: ${error.message}`);
      }
      throw new Error(
        "An unexpected error occurred while generating auth token",
      );
    }
  }),
  deleteAuthToken: protectedProcedure.handler(async ({ context }) => {
    try {
      await deleteAuthToken(context.session.user.id);
      return {
        success: true,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Failed to delete auth token: ${error.message}`);
      }
      throw new Error("An unexpected error occurred while deleting auth token");
    }
  }),
};
