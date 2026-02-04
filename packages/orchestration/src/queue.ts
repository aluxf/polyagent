import Database from "better-sqlite3"
import type { Job, JobStatus, QueueInterface, CreateJobInput } from "@polyagent/core"
import { generateId } from "@polyagent/core"

export interface QueueOptions {
	dbPath?: string
}

export function createQueue(options: QueueOptions = {}): QueueInterface {
	const { dbPath = "./polyagent.db" } = options

	const db = new Database(dbPath)

	// Initialize schema
	db.exec(`
		CREATE TABLE IF NOT EXISTS jobs (
			id TEXT PRIMARY KEY,
			ticket_id TEXT NOT NULL,
			ticket_url TEXT NOT NULL,
			ticket_title TEXT NOT NULL,
			ticket_description TEXT NOT NULL,
			repos TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			worker_id TEXT,
			created_at TEXT NOT NULL,
			started_at TEXT,
			completed_at TEXT,
			error TEXT
		);

		CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
		CREATE INDEX IF NOT EXISTS idx_jobs_ticket_id ON jobs(ticket_id);
	`)

	const insertStmt = db.prepare(`
		INSERT INTO jobs (id, ticket_id, ticket_url, ticket_title, ticket_description, repos, status, created_at)
		VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
	`)

	const claimStmt = db.prepare(`
		UPDATE jobs
		SET status = 'running', worker_id = ?, started_at = ?
		WHERE id = (
			SELECT id FROM jobs
			WHERE status = 'pending'
			ORDER BY created_at ASC
			LIMIT 1
		)
		RETURNING *
	`)

	const updateStatusStmt = db.prepare(`
		UPDATE jobs
		SET status = ?, error = ?, completed_at = CASE WHEN ? IN ('success', 'failed', 'cancelled') THEN ? ELSE completed_at END
		WHERE id = ?
	`)

	const getJobStmt = db.prepare(`SELECT * FROM jobs WHERE id = ?`)
	const listJobsStmt = db.prepare(`SELECT * FROM jobs ORDER BY created_at DESC`)
	const listJobsByStatusStmt = db.prepare(`SELECT * FROM jobs WHERE status = ? ORDER BY created_at DESC`)

	function rowToJob(row: Record<string, unknown>): Job {
		return {
			id: row.id as string,
			ticketId: row.ticket_id as string,
			ticketUrl: row.ticket_url as string,
			ticketTitle: row.ticket_title as string,
			ticketDescription: row.ticket_description as string,
			repos: JSON.parse(row.repos as string) as string[],
			status: row.status as JobStatus,
			workerId: row.worker_id as string | undefined,
			createdAt: new Date(row.created_at as string),
			startedAt: row.started_at ? new Date(row.started_at as string) : undefined,
			completedAt: row.completed_at ? new Date(row.completed_at as string) : undefined,
			error: row.error as string | undefined,
		}
	}

	return {
		async enqueue(input: CreateJobInput): Promise<Job> {
			const id = generateId()
			const createdAt = new Date().toISOString()

			insertStmt.run(
				id,
				input.ticketId,
				input.ticketUrl,
				input.ticketTitle,
				input.ticketDescription,
				JSON.stringify(input.repos),
				createdAt,
			)

			const job = await this.getJob(id)
			if (!job) throw new Error("Failed to create job")

			console.log(`[queue] Enqueued job ${id} for ticket ${input.ticketId}`)
			return job
		},

		async dequeue(workerId: string): Promise<Job | null> {
			const now = new Date().toISOString()
			const row = claimStmt.get(workerId, now) as Record<string, unknown> | undefined

			if (!row) return null

			return rowToJob(row)
		},

		async updateStatus(jobId: string, status: JobStatus, error?: string): Promise<void> {
			const now = new Date().toISOString()
			updateStatusStmt.run(status, error || null, status, now, jobId)
		},

		async getJob(jobId: string): Promise<Job | null> {
			const row = getJobStmt.get(jobId) as Record<string, unknown> | undefined
			return row ? rowToJob(row) : null
		},

		async listJobs(filter?: { status?: JobStatus }): Promise<Job[]> {
			const rows = filter?.status
				? (listJobsByStatusStmt.all(filter.status) as Record<string, unknown>[])
				: (listJobsStmt.all() as Record<string, unknown>[])

			return rows.map(rowToJob)
		},
	}
}
