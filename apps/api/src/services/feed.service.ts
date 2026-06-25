import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "../db";

const { posts, users, likes, comments, follows } = schema;

interface FeedOptions {
	limit?: number;
	offset?: number;
	userId?: string;
}

/**
 * Fetch like counts, comment counts, and isLiked status for a batch of
 * post IDs using 3 queries total, regardless of how many posts are fetched.
 *
 * ANTI-PATTERN FIXED: The previous getPostCounts() was called once per post
 * inside Promise.all(), issuing 3 queries × N posts = 3N+1 total queries.
 * For a feed of 10 posts: 31 queries. For 20 posts: 61 queries.
 *
 * This utility replaces that with:
 *   - 1 query for all like counts (GROUP BY post_id)
 *   - 1 query for all comment counts (GROUP BY post_id)
 *   - 1 query for user's liked posts (if authenticated)
 * Total: always 3 queries regardless of feed size.
 *
 * Export this as a shared utility so other services (posts, bookmarks)
 * can use the same pattern and the N+1 cannot be reintroduced.
 */
export async function getPostCountsBatch(
	postIds: string[],
	userId?: string,
): Promise<Map<string, { likeCount: number; commentCount: number; isLiked: boolean }>> {
	if (postIds.length === 0) return new Map();

	const [likeCounts, commentCounts, userLikes] = await Promise.all([
		db
			.select({ postId: likes.postId, count: sql<number>`count(*)` })
			.from(likes)
			.where(inArray(likes.postId, postIds))
			.groupBy(likes.postId),

		db
			.select({ postId: comments.postId, count: sql<number>`count(*)` })
			.from(comments)
			.where(inArray(comments.postId, postIds))
			.groupBy(comments.postId),

		userId
			? db
					.select({ postId: likes.postId })
					.from(likes)
					.where(and(inArray(likes.postId, postIds), eq(likes.userId, userId)))
			: Promise.resolve([]),
	]);

	const likedSet = new Set((userLikes as { postId: string | null }[]).map((r) => r.postId));
	const likeMap = new Map(likeCounts.map((r) => [r.postId, Number(r.count)]));
	const commentMap = new Map(commentCounts.map((r) => [r.postId, Number(r.count)]));

	return new Map(
		postIds.map((id) => [
			id,
			{
				likeCount: likeMap.get(id) ?? 0,
				commentCount: commentMap.get(id) ?? 0,
				isLiked: likedSet.has(id),
			},
		]),
	);
}

export async function getHomeFeed(userId: string, options: FeedOptions = {}) {
	const limit = options.limit || 20;
	const offset = options.offset || 0;

	// Get users that the current user follows
	const following = await db
		.select({ followingId: follows.followingId })
		.from(follows)
		.where(eq(follows.followerId, userId));

	const followingIds = following.map((f) => f.followingId);

	// Include the user's own posts
	const userIds = [...followingIds, userId];

	if (userIds.length === 0) {
		return [];
	}

	const result = await db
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
		.from(posts)
		.leftJoin(users, eq(posts.authorId, users.id))
		.where(inArray(posts.authorId, userIds))
		.orderBy(desc(posts.createdAt))
		.limit(limit)
		.offset(offset);

	// Batch fetch all counts in 3 queries instead of 3×N
	const countsMap = await getPostCountsBatch(
		result.map((p) => p.id),
		userId,
	);

	return result.map((post) => ({
		...post,
		...(countsMap.get(post.id) ?? { likeCount: 0, commentCount: 0, isLiked: false }),
	}));
}

export async function getExploreFeed(options: FeedOptions = {}) {
	const limit = options.limit || 20;
	const offset = options.offset || 0;

	const result = await db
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
		.from(posts)
		.leftJoin(users, eq(posts.authorId, users.id))
		.orderBy(desc(posts.createdAt))
		.limit(limit)
		.offset(offset);

	// Batch fetch all counts in 3 queries instead of 3×N
	const countsMap = await getPostCountsBatch(
		result.map((p) => p.id),
		options.userId,
	);

	return result.map((post) => ({
		...post,
		...(countsMap.get(post.id) ?? { likeCount: 0, commentCount: 0, isLiked: false }),
	}));
}
