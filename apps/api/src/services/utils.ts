import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";

const BCRYPT_ROUNDS = 12;

/**
 * Generate a cryptographically random ID.
 * Replaces the insecure Date.now() + Math.random() approach which
 * could produce collisions under load and is not cryptographically random.
 */
export function generateId(): string {
	return randomBytes(16).toString("hex");
}

/**
 * Hash a password using bcrypt (12 rounds).
 *
 * VULNERABILITY FIXED: The previous implementation used SHA-256 with a
 * hardcoded static salt ("salt"). SHA-256 is a fast hash — an attacker
 * with the database can try billions of guesses per second using a GPU.
 * Bcrypt is specifically designed to be slow and includes a random salt
 * per hash, making both brute-force and rainbow table attacks infeasible.
 */
export async function hashPassword(password: string): Promise<string> {
	return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verify a password against a stored hash.
 *
 * Supports both new bcrypt hashes and legacy SHA-256 hashes for
 * backwards-compatible migration. Existing seeded users can still log in
 * without requiring a password reset. On next login the legacy check
 * passes, and new passwords going forward will always be bcrypt.
 *
 * Migration path: after all users have logged in at least once since
 * the upgrade, the legacy branch can be removed. Alternatively, a
 * background migration job can re-hash all stored passwords.
 */
export async function verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
	// Bcrypt hashes always start with $2b$ or $2a$
	if (hashedPassword.startsWith("$2")) {
		return bcrypt.compare(password, hashedPassword);
	}

	// Legacy SHA-256 fallback for existing seeded users
	// (no plaintext passwords are stored — only the old hash format)
	const legacyHash = createHash("sha256").update(`${password}salt`).digest("hex");
	return legacyHash === hashedPassword;
}

/**
 * Convert Date to protobuf Timestamp
 */
export function toProtoTimestamp(date: Date): { seconds: bigint; nanos: number } {
	const ms = date.getTime();
	return {
		seconds: BigInt(Math.floor(ms / 1000)),
		nanos: (ms % 1000) * 1000000,
	};
}

/**
 * Convert protobuf Timestamp to Date
 */
export function fromProtoTimestamp(timestamp: { seconds: bigint; nanos: number }): Date {
	return new Date(Number(timestamp.seconds) * 1000 + timestamp.nanos / 1000000);
}
