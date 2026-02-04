import { Hono } from "hono"
import { serve } from "@hono/node-server"
import { cors } from "hono/cors"
import { logger } from "hono/logger"
import type { Config } from "@polyagent/core"
import { createQueue } from "./queue.js"
import { createWebhookRoutes } from "./webhook.js"

export interface ServerOptions {
	config: Config
	dbPath?: string
}

export function createServer(options: ServerOptions) {
	const { config, dbPath } = options

	// Initialize queue
	const queue = createQueue({ dbPath })

	// Create main app
	const app = new Hono()

	// Middleware
	app.use("*", cors())
	app.use("*", logger())

	// Mount webhook routes
	const webhookRoutes = createWebhookRoutes({ queue, config })
	app.route("/", webhookRoutes)

	// Root endpoint
	app.get("/", (c) => {
		return c.json({
			name: "polyagent",
			version: "0.1.0",
			status: "running",
		})
	})

	return {
		app,
		queue,

		start() {
			const { port, host } = config.server

			console.log(`[server] Starting Polyagent server on ${host}:${port}`)

			serve({
				fetch: app.fetch,
				port,
				hostname: host,
			})

			console.log(`[server] Webhook endpoint: http://${host}:${port}/webhooks/linear`)
			console.log(`[server] Jobs API: http://${host}:${port}/jobs`)
		},
	}
}
