import { randomUUID } from "node:crypto"

/**
 * Generate a unique ID
 */
export function generateId(): string {
	return randomUUID()
}

/**
 * Sleep for a given number of milliseconds
 */
export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Retry a function with exponential backoff
 */
export async function retry<T>(
	fn: () => Promise<T>,
	options: {
		maxAttempts?: number
		initialDelay?: number
		maxDelay?: number
		factor?: number
	} = {},
): Promise<T> {
	const { maxAttempts = 3, initialDelay = 1000, maxDelay = 30000, factor = 2 } = options

	let lastError: Error | undefined
	let delay = initialDelay

	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			return await fn()
		} catch (error) {
			lastError = error instanceof Error ? error : new Error(String(error))

			if (attempt === maxAttempts) {
				break
			}

			await sleep(delay)
			delay = Math.min(delay * factor, maxDelay)
		}
	}

	throw lastError
}

/**
 * Extract repo name from full path (e.g., "org/repo" from "/workspace/repo")
 */
export function extractRepoName(path: string, repos: Array<{ name: string; path: string }>): string | undefined {
	const repo = repos.find((r) => r.path === path || path.startsWith(r.path))
	return repo?.name
}

/**
 * Sanitize branch name from ticket title
 */
export function sanitizeBranchName(ticketId: string, title: string): string {
	const sanitized = title
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, "")
		.replace(/\s+/g, "-")
		.slice(0, 50)

	return `polyagent/${ticketId}-${sanitized}`
}

/**
 * Format duration in human readable form
 */
export function formatDuration(ms: number): string {
	if (ms < 1000) return `${ms}ms`
	if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
	if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`
	return `${(ms / 3600000).toFixed(1)}h`
}

/**
 * Parse environment variable with fallback
 */
export function env(key: string, fallback?: string): string {
	const value = process.env[key]
	if (value !== undefined) return value
	if (fallback !== undefined) return fallback
	throw new Error(`Missing required environment variable: ${key}`)
}
