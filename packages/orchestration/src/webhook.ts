import { Hono } from "hono"
import { createHmac } from "node:crypto"
import type { QueueInterface, LinearWebhookPayload, Config, Job } from "@polyagent/core"

/**
 * Sanitize a string to remove control characters that break JSON parsing
 */
function sanitizeString(str: string | undefined | null): string | null {
	if (str == null) return null
	// Remove control characters except \n, \r, \t which JSON.stringify handles
	return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
}

/**
 * Serialize a job to a JSON-safe object (handles Date objects and ensures proper string escaping)
 */
function serializeJob(job: Job): Record<string, unknown> {
	return {
		id: job.id,
		ticketId: job.ticketId,
		ticketUrl: job.ticketUrl,
		ticketTitle: sanitizeString(job.ticketTitle),
		ticketDescription: sanitizeString(job.ticketDescription),
		repos: job.repos,
		status: job.status,
		workerId: job.workerId ?? null,
		createdAt: job.createdAt instanceof Date ? job.createdAt.toISOString() : job.createdAt,
		startedAt: job.startedAt instanceof Date ? job.startedAt.toISOString() : job.startedAt ?? null,
		completedAt: job.completedAt instanceof Date ? job.completedAt.toISOString() : job.completedAt ?? null,
		error: sanitizeString(job.error),
	}
}

export interface WebhookOptions {
	queue: QueueInterface
	config: Config
}

/**
 * Create webhook routes for handling Linear events
 */
export function createWebhookRoutes(options: WebhookOptions): Hono {
	const { queue, config } = options
	const app = new Hono()

	// Health check
	app.get("/health", (c) => {
		return c.json({ status: "ok", timestamp: new Date().toISOString() })
	})

	// Linear webhook endpoint
	app.post("/webhooks/linear", async (c) => {
		// Verify webhook signature if secret is configured
		if (config.linear.webhookSecret) {
			const signature = c.req.header("linear-signature")
			const body = await c.req.text()

			if (!verifyLinearSignature(body, signature, config.linear.webhookSecret)) {
				console.warn("[webhook] Invalid Linear signature")
				return c.json({ error: "Invalid signature" }, 401)
			}

			// Re-parse body since we consumed it
			const payload = JSON.parse(body) as LinearWebhookPayload
			return handleLinearWebhook(payload, queue, config, c)
		}

		const payload = await c.req.json<LinearWebhookPayload>()
		return handleLinearWebhook(payload, queue, config, c)
	})

	// Manual job creation endpoint (for testing)
	app.post("/jobs", async (c) => {
		const body = await c.req.json<{
			ticketId: string
			ticketUrl: string
			ticketTitle: string
			ticketDescription: string
		}>()

		const job = await queue.enqueue({
			ticketId: body.ticketId,
			ticketUrl: body.ticketUrl,
			ticketTitle: body.ticketTitle,
			ticketDescription: body.ticketDescription,
			repos: config.repos.map((r) => r.name),
		})

		return c.json(serializeJob(job), 201)
	})

	// List jobs endpoint
	app.get("/jobs", async (c) => {
		const status = c.req.query("status") as "pending" | "running" | "success" | "failed" | undefined
		const jobs = await queue.listJobs(status ? { status } : undefined)
		return c.json(jobs.map(serializeJob))
	})

	// Get job by ID
	app.get("/jobs/:id", async (c) => {
		const job = await queue.getJob(c.req.param("id"))
		if (!job) {
			return c.json({ error: "Job not found" }, 404)
		}
		return c.json(serializeJob(job))
	})

	return app
}

async function handleLinearWebhook(
	payload: LinearWebhookPayload,
	queue: QueueInterface,
	config: Config,
	c: { json: (data: unknown, status?: number) => Response },
): Promise<Response> {
	console.log(`[webhook] Received Linear webhook: ${payload.action} ${payload.type}`)

	// Check if this is an issue event we care about
	if (payload.type !== "Issue") {
		return c.json({ status: "ignored", reason: "Not an issue event" })
	}

	// Determine if we should process this issue
	const shouldProcess = shouldProcessIssue(payload, config)
	if (!shouldProcess.process) {
		return c.json({ status: "ignored", reason: shouldProcess.reason })
	}

	// Create a job for this issue
	const job = await queue.enqueue({
		ticketId: payload.data.id,
		ticketUrl: payload.data.url || `https://linear.app/issue/${payload.data.id}`,
		ticketTitle: payload.data.title || "Untitled",
		ticketDescription: payload.data.description || "",
		repos: config.repos.map((r) => r.name),
	})

	console.log(`[webhook] Created job ${job.id} for issue ${payload.data.id}`)
	return c.json({ status: "queued", jobId: job.id }, 201)
}

function shouldProcessIssue(
	payload: LinearWebhookPayload,
	_config: Config,
): { process: boolean; reason: string } {
	// Process if:
	// 1. Issue has a specific label (e.g., "polyagent")
	// 2. Issue is assigned to a specific user/bot
	// 3. Issue state changed to "In Progress" (configurable)

	const labels = payload.data.labels || []
	const hasPolyagentLabel = labels.some(
		(l) => l.name.toLowerCase() === "polyagent" || l.name.toLowerCase() === "ai"
	)

	if (hasPolyagentLabel) {
		return { process: true, reason: "Has polyagent/ai label" }
	}

	// Check for assignment (could be to a bot user)
	if (payload.action === "update" && payload.data.assignee) {
		// Could check if assigned to a specific bot user
		// For now, don't auto-process on assignment
	}

	return { process: false, reason: "No trigger condition met" }
}

function verifyLinearSignature(
	body: string,
	signature: string | undefined,
	secret: string,
): boolean {
	if (!signature) return false

	const hmac = createHmac("sha256", secret)
	hmac.update(body)
	const expectedSignature = hmac.digest("hex")

	return signature === expectedSignature
}
