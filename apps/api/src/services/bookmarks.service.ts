import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { getPostCountsBatch } from "./feed.service";
import { generateId } from "./utils";

const { bookmarks, posts, users } = schema;

/**
 * Toggle bookmark for a post (create if not exists, delete if exists)
 */
export async function toggleBookmark(postId: string, userId: string) {
	// Verify post exists
	const post = await db.select().from(posts).where(eq(posts.id, postId)).get();

	if (!post) {
		throw new Error("Post not found");
	}

	// Check if already bookmarked
	const existingBookmark = await db
		.select()
		.from(bookmarks)
		.where(and(eq(bookmarks.postId, postId), eq(bookmarks.userId, userId)))
		.get();

	if (existingBookmark) {
		await db.delete(bookmarks).where(eq(bookmarks.id, existingBookmark.id));
		return { bookmarked: false };
	} else {
		await db.insert(bookmarks).values({
			id: generateId(),
			postId,
			userId,
		});
		return { bookmarked: true };
	}
}

/**
 * Get bookmark status for a single post
 */
export async function getBookmarkStatus(postId: string, userId: string) {
	const bookmark = await db
		.select()
		.from(bookmarks)
		.where(and(eq(bookmarks.postId, postId), eq(bookmarks.userId, userId)))
		.get();

	return { bookmarked: !!bookmark };
}

/**
 * Get all bookmarked posts for a user with pagination.
 *
 * ANTI-PATTERN FIXED: The previous implementation fetched each post
 * individually inside a loop:
 *
 *   for each bookmark:
 *     SELECT post + author  (1 query)
 *     SELECT like count     (1 query)
 *     SELECT comment count  (1 query)
 *     SELECT is liked       (1 query)
 *   → 4N queries for N bookmarks (40 queries for 10 bookmarks)
 *
 * Fixed approach:
 *   1 JOIN query for all posts + authors
 *   3 batch queries for counts (via getPostCountsBatch)
 *   → Always 4 queries regardless of page size.
 */
export async function getBookmarkedPosts(
	userId: string,
	requesterId?: string,
	limit = 20,
	offset = 0,
) {
	// Single JOIN query replaces the per-post fetch loop
	const results = await db
		.select({
			id: posts.id,
			content: posts.content,
			createdAt: posts.createdAt,
			updatedAt: posts.updatedAt,
			author: {
				id: users.id,
				username: users.username,
				displayName: users.displayName,
				avatarUrl: users.avatarUrl,
			},
		})
		.from(bookmarks)
		.innerJoin(posts, eq(bookmarks.postId, posts.id))
		.leftJoin(users, eq(posts.authorId, users.id))
		.where(eq(bookmarks.userId, userId))
		.orderBy(desc(bookmarks.createdAt))
		.limit(limit)
		.offset(offset);

	if (results.length === 0) return [];

	// Batch fetch counts — reuses the same utility as feed/posts services
	const countsMap = await getPostCountsBatch(
		results.map((r) => r.id),
		requesterId,
	);

	return results.map((post) => ({
		...post,
		...(countsMap.get(post.id) ?? { likeCount: 0, commentCount: 0, isLiked: false }),
	}));
}
