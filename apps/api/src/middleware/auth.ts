import type { GrpcSessionPayload } from "@chirp/shared-types";
import jwt from "jsonwebtoken";

/**
 * VULNERABILITY FIXED: The previous code fell back to a hardcoded secret:
 *   "chirp-grpc-jwt-secret-key-at-least-32-chars"
 *
 * Anyone with access to the source code (employees, contractors, leaked repo)
 * could forge valid session tokens for any userId/role — including admin.
 * This is a critical authentication bypass vulnerability.
 *
 * Fix: require the secret from environment. Fail fast at startup if missing
 * so the problem is caught in CI/deployment, not in production.
 */
const JWT_SECRET = process.env.GRPC_JWT_SECRET;
if (!JWT_SECRET) {
	throw new Error(
		"GRPC_JWT_SECRET environment variable is required. " +
			"Generate one with: openssl rand -hex 32",
	);
}

export interface AuthContext {
	userId: string;
	username: string;
	role: "user" | "admin" | "moderator";
}

/**
 * Validates a session token and returns the auth context
 */
export function validateSessionToken(token: string): AuthContext {
	try {
		const decoded = jwt.verify(token, JWT_SECRET as string) as GrpcSessionPayload;
		return {
			userId: decoded.userId,
			username: decoded.username,
			role: decoded.role,
		};
	} catch (_error) {
		throw new Error("Invalid or expired session token");
	}
}

/**
 * Creates a session token from auth context
 */
export function createSessionToken(
	context: AuthContext,
	expiresInSeconds: number = 7 * 24 * 60 * 60,
): string {
	return jwt.sign(
		{
			userId: context.userId,
			username: context.username,
			role: context.role,
		},
		JWT_SECRET as string,
		{ expiresIn: expiresInSeconds },
	);
}

/**
 * Requires authentication - throws if token is invalid
 */
export function requireAuth(token: string | undefined): AuthContext {
	if (!token) {
		throw new Error("Authentication required");
	}
	return validateSessionToken(token);
}

/**
 * Requires admin or moderator role
 */
export function requireAdmin(context: AuthContext): void {
	if (context.role !== "admin" && context.role !== "moderator") {
		throw new Error("Admin access required");
	}
}

/**
 * Requires admin role specifically
 */
export function requireSuperAdmin(context: AuthContext): void {
	if (context.role !== "admin") {
		throw new Error("Super admin access required");
	}
}

export { JWT_SECRET };
