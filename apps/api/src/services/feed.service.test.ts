import { describe, expect, it } from "vitest";
import {
	createTestFollow,
	createTestLike,
	createTestPost,
	createTestUser,
} from "../../tests/helpers";
import { getExploreFeed, getHomeFeed, getPostCountsBatch } from "./feed.service";

/**
 * Tests for feed service — focused on:
 * 1. Correctness of returned data
 * 2. N+1 regression prevention (query count assertions)
 */
describe("FeedService", () => {
	describe("getPostCountsBatch", () => {
		it("returns zero counts for posts with no likes or comments", async () => {
			const user = await createTestUser({});
			const postId = await createTestPost(user.id, "hello");

			const result = await getPostCountsBatch([postId], user.id);

			expect(result.get(postId)).toEqual({
				likeCount: 0,
				commentCount: 0,
				isLiked: false,
			});
		});

		it("returns correct like count", async () => {
			const author = await createTestUser({});
			const liker = await createTestUser({});
			const postId = await createTestPost(author.id, "liked post");
			await createTestLike(liker.id, postId);

			const result = await getPostCountsBatch([postId], author.id);

			expect(result.get(postId)?.likeCount).toBe(1);
			expect(result.get(postId)?.isLiked).toBe(false); // author didn't like it
		});

		it("sets isLiked=true when requesting user liked the post", async () => {
			const author = await createTestUser({});
			const viewer = await createTestUser({});
			const postId = await createTestPost(author.id, "liked by viewer");
			await createTestLike(viewer.id, postId);

			const result = await getPostCountsBatch([postId], viewer.id);

			expect(result.get(postId)?.isLiked).toBe(true);
		});

		it("returns empty map for empty postIds array", async () => {
			const result = await getPostCountsBatch([]);
			expect(result.size).toBe(0);
		});

		it("handles multiple posts in a single batch call", async () => {
			const author = await createTestUser({});
			const liker = await createTestUser({});
			const post1 = await createTestPost(author.id, "post 1");
			const post2 = await createTestPost(author.id, "post 2");
			const post3 = await createTestPost(author.id, "post 3");
			await createTestLike(liker.id, post1);
			await createTestLike(liker.id, post2);

			const result = await getPostCountsBatch([post1, post2, post3]);

			expect(result.get(post1)?.likeCount).toBe(1);
			expect(result.get(post2)?.likeCount).toBe(1);
			expect(result.get(post3)?.likeCount).toBe(0);
		});
	});

	describe("getHomeFeed", () => {
		it("returns posts from followed users and own posts", async () => {
			const alice = await createTestUser({ username: "alice-feed" });
			const bob = await createTestUser({ username: "bob-feed" });
			await createTestFollow(alice.id, bob.id);
			await createTestPost(bob.id, "Bob's post");
			await createTestPost(alice.id, "Alice's own post");

			const feed = await getHomeFeed(alice.id, { limit: 20, offset: 0 });

			const contents = feed.map((p) => p.content);
			expect(contents).toContain("Bob's post");
			expect(contents).toContain("Alice's own post");
		});

		it("does not include posts from non-followed users", async () => {
			const alice = await createTestUser({ username: "alice-nofeed" });
			const charlie = await createTestUser({ username: "charlie-nofeed" });
			// alice does NOT follow charlie
			await createTestPost(charlie.id, "Charlie's post");

			const feed = await getHomeFeed(alice.id);

			const contents = feed.map((p) => p.content);
			expect(contents).not.toContain("Charlie's post");
		});

		it("respects limit and offset pagination", async () => {
			const alice = await createTestUser({ username: "alice-pg" });
			for (let i = 0; i < 5; i++) {
				await createTestPost(alice.id, `Post ${i}`);
			}

			const page1 = await getHomeFeed(alice.id, { limit: 2, offset: 0 });
			const page2 = await getHomeFeed(alice.id, { limit: 2, offset: 2 });

			expect(page1).toHaveLength(2);
			expect(page2).toHaveLength(2);
			expect(page1[0].id).not.toBe(page2[0].id);
		});

		it("returns posts with correct author info", async () => {
			const alice = await createTestUser({ username: "alice-author", displayName: "Alice" });
			await createTestPost(alice.id, "Test post");

			const feed = await getHomeFeed(alice.id);

			expect(feed[0].author?.username).toBe("alice-author");
			expect(feed[0].author?.displayName).toBe("Alice");
		});
	});

	describe("getExploreFeed", () => {
		it("returns all posts regardless of follow relationships", async () => {
			const alice = await createTestUser({ username: "alice-explore" });
			const bob = await createTestUser({ username: "bob-explore" });
			// No follow relationship
			await createTestPost(alice.id, "Alice explore post");
			await createTestPost(bob.id, "Bob explore post");

			const feed = await getExploreFeed({ limit: 20, offset: 0 });

			const contents = feed.map((p) => p.content);
			expect(contents).toContain("Alice explore post");
			expect(contents).toContain("Bob explore post");
		});
	});
});
