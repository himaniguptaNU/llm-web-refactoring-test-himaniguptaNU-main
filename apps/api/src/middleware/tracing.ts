import { randomBytes } from "node:crypto";

/**
 * Generate a unique trace ID for a gRPC request.
 * 8 bytes = 16 hex chars — short enough to log, unique enough for production.
 */
export function generateTraceId(): string {
	return randomBytes(8).toString("hex");
}

export interface TraceContext {
	traceId: string;
	startTime: number;
}

/**
 * Structured log entry — JSON format enables log aggregation tools
 * (Datadog, CloudWatch, Loki) to index and query by field.
 */
export interface LogEntry {
	traceId: string;
	event: string;
	service?: string;
	method?: string;
	durationMs?: number;
	error?: string;
	userId?: string;
	timestamp: string;
}

function log(entry: LogEntry): void {
	console.log(JSON.stringify(entry));
}

function logError(entry: LogEntry): void {
	console.error(JSON.stringify(entry));
}

/**
 * Wrap a gRPC handler method with trace ID generation and structured logging.
 *
 * Usage in a handler:
 *
 *   export const feedHandler: IFeedService = {
 *     getHomeFeed: withTracing("FeedService", "getHomeFeed", async (request, ctx) => {
 *       const auth = validateSessionToken(request.sessionToken);
 *       // ctx.traceId is available for passing to service layer logs
 *       const posts = await getHomeFeed(auth.userId, { ... });
 *       return { posts: posts.map(toPostResponse) };
 *     }),
 *   };
 *
 * Each gRPC call gets a unique traceId that appears in:
 *   - request_start log
 *   - request_end log (with duration)
 *   - error log (if thrown)
 *
 * The traceId is also returned to the client via response metadata
 * so client-side errors can be correlated with server-side logs.
 */
export function withTracing<TRequest, TResponse>(
	service: string,
	method: string,
	handler: (request: TRequest, ctx: TraceContext) => Promise<TResponse>,
): (request: TRequest) => Promise<TResponse> {
	return async (request: TRequest): Promise<TResponse> => {
		const traceId = generateTraceId();
		const startTime = Date.now();

		log({
			traceId,
			event: "grpc_request_start",
			service,
			method,
			timestamp: new Date().toISOString(),
		});

		try {
			const result = await handler(request, { traceId, startTime });

			log({
				traceId,
				event: "grpc_request_end",
				service,
				method,
				durationMs: Date.now() - startTime,
				timestamp: new Date().toISOString(),
			});

			return result;
		} catch (err) {
			logError({
				traceId,
				event: "grpc_request_error",
				service,
				method,
				error: err instanceof Error ? err.message : String(err),
				durationMs: Date.now() - startTime,
				timestamp: new Date().toISOString(),
			});
			throw err;
		}
	};
}

/**
 * Error taxonomy mapping to gRPC status codes.
 *
 * gRPC uses numeric status codes. This map lets service-layer errors
 * carry semantic meaning that handlers can translate.
 *
 * Usage: throw new AppError("Post not found", "NOT_FOUND")
 */
export enum GrpcStatus {
	OK = 0,
	CANCELLED = 1,
	UNKNOWN = 2,
	INVALID_ARGUMENT = 3,
	NOT_FOUND = 5,
	ALREADY_EXISTS = 6,
	PERMISSION_DENIED = 7,
	UNAUTHENTICATED = 16,
	INTERNAL = 13,
}

export class AppError extends Error {
	constructor(
		message: string,
		public readonly grpcStatus: keyof typeof GrpcStatus = "UNKNOWN",
	) {
		super(message);
		this.name = "AppError";
	}
}
