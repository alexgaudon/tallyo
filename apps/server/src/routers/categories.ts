import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { category, transaction } from "@/db/schema";
import { db } from "../db";
import { getCategoryParentError } from "../lib/category-hierarchy";
import { logger } from "../lib/logger";
import { protectedProcedure } from "../lib/orpc";

/** Load a single category in the same shape returned by getUserCategories
 *  (all category columns plus the parentCategory relation).
 */
async function getCategoryWithParent(userId: string, id: string) {
  return db.query.category.findFirst({
    where: and(eq(category.id, id), eq(category.userId, userId)),
    with: {
      parentCategory: true,
    },
  });
}

export const categoriesRouter = {
  getUserCategories: protectedProcedure.handler(async ({ context }) => {
    try {
      const userCategories = await db.query.category.findMany({
        with: {
          parentCategory: true,
        },
        where: eq(category.userId, context.session?.user?.id),
        orderBy: [asc(category.name)],
      });

      return {
        categories: userCategories,
      };
    } catch (error) {
      logger.error(
        `Error fetching categories for user ${context.session?.user?.id}:`,
        {
          error,
          metadata: { userId: context.session?.user?.id },
        },
      );
      throw error;
    }
  }),
  getCategoryUsage: protectedProcedure.handler(async ({ context }) => {
    try {
      const usage = await db
        .select({
          categoryId: category.id,
          name: category.name,
          transactionCount: count(transaction.id),
          totalAmount: sql<number>`COALESCE(SUM(ABS(${transaction.amount})), 0)`,
          lastTransactionDate: sql<string | null>`MAX(${transaction.date})`,
        })
        .from(category)
        .leftJoin(
          transaction,
          and(
            eq(transaction.categoryId, category.id),
            eq(transaction.userId, category.userId),
          ),
        )
        .where(eq(category.userId, context.session?.user?.id))
        .groupBy(category.id, category.name)
        .orderBy(desc(count(transaction.id)));

      return usage.map((row) => ({
        categoryId: row.categoryId,
        name: row.name,
        transactionCount: Number(row.transactionCount ?? 0),
        totalAmount: Number(row.totalAmount ?? 0),
        lastTransactionDate: row.lastTransactionDate ?? null,
      }));
    } catch (error) {
      logger.error(
        `Error fetching category usage for user ${context.session?.user?.id}:`,
        {
          error,
          metadata: { userId: context.session?.user?.id },
        },
      );
      throw error;
    }
  }),
  deleteCategory: protectedProcedure
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .handler(async ({ input, context }) => {
      try {
        const deletedCategory = await db
          .delete(category)
          .where(
            and(
              eq(category.id, input.id),
              eq(category.userId, context.session?.user?.id),
            ),
          )
          .returning();

        if (!deletedCategory || deletedCategory.length === 0) {
          logger.error(`Category ${input.id} not found or already deleted`, {
            metadata: {
              userId: context.session?.user?.id,
              categoryId: input.id,
            },
          });
          throw new Error("Category not found or already deleted");
        }

        return {
          category: deletedCategory[0],
        };
      } catch (error) {
        logger.error(`Error deleting category ${input.id}:`, {
          error,
          metadata: {
            userId: context.session?.user?.id,
            categoryId: input.id,
          },
        });
        if (error instanceof Error) {
          throw new Error(`Failed to delete category: ${error.message}`);
        }
        throw new Error("An unexpected error occurred while deleting category");
      }
    }),
  createCategory: protectedProcedure
    .input(
      z.object({
        name: z.string(),
        parentCategoryId: z.string().nullable().optional(),
        icon: z.string().optional(),
        treatAsIncome: z.boolean().optional(),
        hideFromInsights: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      try {
        // Check if category with same name exists (edge case)
        const existingCategory = await db.query.category.findFirst({
          where: (category) =>
            eq(category.userId, context.session.user.id) &&
            eq(category.name, input.name),
        });

        if (existingCategory) {
          throw new Error("Category with this name already exists");
        }

        // Validate the parent category exists and belongs to this user
        if (input.parentCategoryId) {
          const parentCategory = await db.query.category.findFirst({
            where: and(
              eq(category.id, input.parentCategoryId),
              eq(category.userId, context.session.user.id),
            ),
          });

          if (!parentCategory) {
            throw new Error("Parent category not found");
          }
        }

        const newCategory = await db
          .insert(category)
          .values({
            name: input.name,
            userId: context.session.user.id,
            parentCategoryId: input.parentCategoryId,
            icon: input.icon,
            treatAsIncome: input.treatAsIncome,
            hideFromInsights: input.hideFromInsights,
          })
          .returning();

        if (!newCategory || newCategory.length === 0) {
          logger.error(`Failed to create category "${input.name}"`, {
            metadata: {
              userId: context.session?.user?.id,
              categoryName: input.name,
            },
          });
          throw new Error("Failed to create category. Please try again.");
        }

        const enrichedCategory = await getCategoryWithParent(
          context.session.user.id,
          newCategory[0].id,
        );

        if (!enrichedCategory) {
          throw new Error("Failed to load created category");
        }

        return {
          category: enrichedCategory,
        };
      } catch (error) {
        logger.error(`Error creating category "${input.name}":`, {
          error,
          metadata: {
            userId: context.session?.user?.id,
            categoryName: input.name,
          },
        });
        if (error instanceof Error) {
          throw new Error(`Failed to create category: ${error.message}`);
        }
        throw new Error("An unexpected error occurred while creating category");
      }
    }),
  updateCategory: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        name: z.string().optional(),
        parentCategoryId: z.string().nullable().optional(),
        icon: z.string().optional(),
        treatAsIncome: z.boolean().optional(),
        hideFromInsights: z.boolean().optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      try {
        // Validate any parent change against the user's complete category graph
        // so a category can never be moved under itself or a descendant.
        if (input.parentCategoryId) {
          const hierarchy = await db
            .select({
              id: category.id,
              parentCategoryId: category.parentCategoryId,
            })
            .from(category)
            .where(eq(category.userId, context.session?.user?.id));

          const parentError = getCategoryParentError({
            categoryId: input.id,
            parentCategoryId: input.parentCategoryId,
            categories: hierarchy,
          });

          if (parentError) {
            logger.error("Invalid category parent on update", {
              metadata: {
                userId: context.session?.user?.id,
                categoryId: input.id,
                parentCategoryId: input.parentCategoryId,
                reason: parentError,
              },
            });
            throw new Error(parentError);
          }
        }

        const { id, ...updateData } = input;

        const updatedCategory = await db
          .update(category)
          .set({
            ...updateData,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(category.id, id),
              eq(category.userId, context.session?.user?.id),
            ),
          )
          .returning();

        if (!updatedCategory || updatedCategory.length === 0) {
          logger.error(`Category ${input.id} not found or update failed`, {
            metadata: {
              userId: context.session?.user?.id,
              categoryId: input.id,
            },
          });
          throw new Error("Category not found or update failed");
        }

        const enrichedCategory = await getCategoryWithParent(
          context.session.user.id,
          updatedCategory[0].id,
        );

        if (!enrichedCategory) {
          throw new Error("Failed to load updated category");
        }

        return {
          category: enrichedCategory,
        };
      } catch (error) {
        logger.error(`Error updating category ${input.id}:`, {
          error,
          metadata: {
            userId: context.session?.user?.id,
            categoryId: input.id,
          },
        });
        if (error instanceof Error) {
          throw new Error(`Failed to update category: ${error.message}`);
        }
        throw new Error("An unexpected error occurred while updating category");
      }
    }),
};
