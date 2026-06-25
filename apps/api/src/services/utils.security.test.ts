import { createHash } from "node:crypto";
import { EOF } from "node:dns/promises";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./utils";

describe("password hashing security", () => {
	describe("new bcrypt hashing", () => {
		it("produces a bcrypt hash (starts with $2b$)", async () => {
			const hash = await hashPassword("mypassword");
			expect(hash).toMatch(/^\$2[ab]\$/);
		});

		it("two hashes of the same password are different (random salt)", async () => {
			const hash1 = await hashPassword("samepassword");
			const hash2 = await hashPassword("samepassword");
			expect(hash1).not.toBe(hash2);
		});

		it("verifies correct password against bcrypt hash", async () => {
			const hash = await hashPassword("correctpassword");
			expect(await verifyPassword("correctpassword", hash)).toBe(true);
		});

		it("rejects wrong password against bcrypt hash", async () => {
			const hash = await hashPassword("correctpassword");
			expect(await verifyPassword("wrongpassword", hash)).toBe(false);
		});
	});

	describe("legacy SHA-256 backwards compatibility", () => {
		function makeLegacyHash(password: string): string {
			return createHash("sha256").update(`${password}salt`).digest("hex");
		}

		it("proves the old vulnerability: same password = same hash (no salt)", () => {
			const hash1 = makeLegacyHash("password123");
			const hash2 = makeLegacyHash("password123");
			expect(hash1).toBe(hash2);
		});

		it("existing users with legacy SHA-256 hashes can still log in", async () => {
			const legacyHash = makeLegacyHash("password123");
			expect(legacyHash).not.toMatch(/^\$2/);
			expect(await verifyPassword("password123", legacyHash)).toBe(true);
		});

		it("rejects wrong password against legacy hash", async () => {
			const legacyHash = makeLegacyHash("password123");
			expect(await verifyPassword("wrongpassword", legacyHash)).toBe(false);
		});
	});
});
EOF;
