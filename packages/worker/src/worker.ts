import type {
	Job,
	JobResult,
	QueueInterface,
	WorkerInterface,
	Config,
} from "@polyagent/core"
import { generateId, sleep, formatDuration } from "@polyagent/core"
import { createRepoManager } from "./repo-manager.js"
import { executeClaudeCode, checkClaudeCodeInstalled } from "./executor.js"
import { createPullRequests, checkGitHubCLI } from "./pr-creator.js"

export interface WorkerOptions {
	config: Config
	queue: QueueInterface
	onProgress?: (jobId: string, message: string) => void
}

export function createWorker(options: WorkerOptions): WorkerInterface {
	const { config, queue, onProgress } = options
	const id = `worker-${generateId().slice(0, 8)}`

	// Extract GitHub token from config
	const githubToken = "token" in config.github ? config.github.token : undefined

	// Create repo manager
	const repoManager = createRepoManager(config.repos, { githubToken })

	async function processJob(job: Job): Promise<JobResult> {
		const startTime = Date.now()
		console.log(`[${id}] Processing job ${job.id} for ticket ${job.ticketId}`)

		try {
			// Step 1: Initialize/sync repos
			onProgress?.(job.id, "Syncing repositories...")
			await repoManager.initializeAll()

			// Step 2: Execute Claude Code
			onProgress?.(job.id, "Running Claude Code...")
			const executorResult = await executeClaudeCode(
				job,
				config.repos,
				config.claude,
				config.worker.workspacePath,
				{
					timeout: config.worker.timeout,
					onOutput: (chunk) => {
						// Could stream to progress updates if needed
						process.stdout.write(chunk)
					},
				},
			)

			if (!executorResult.success) {
				return {
					success: false,
					pullRequests: [],
					error: executorResult.error,
					logs: executorResult.output,
					duration: Date.now() - startTime,
				}
			}

			// Step 3: Create PRs for repos with changes
			onProgress?.(job.id, "Creating pull requests...")
			const prResult = await createPullRequests(job, config.repos, repoManager, {
				githubToken,
			})

			if (prResult.errors.length > 0 && prResult.pullRequests.length === 0) {
				return {
					success: false,
					pullRequests: [],
					error: `Failed to create PRs: ${prResult.errors.map((e) => `${e.repo}: ${e.error}`).join(", ")}`,
					logs: executorResult.output,
					duration: Date.now() - startTime,
				}
			}

			return {
				success: true,
				pullRequests: prResult.pullRequests,
				logs: executorResult.output,
				duration: Date.now() - startTime,
			}
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : String(error)
			return {
				success: false,
				pullRequests: [],
				error: errorMessage,
				duration: Date.now() - startTime,
			}
		}
	}

	return {
		id,

		async claimJob() {
			return queue.dequeue(id)
		},

		async reportProgress(jobId: string, message: string) {
			console.log(`[${id}] Job ${jobId}: ${message}`)
			onProgress?.(jobId, message)
		},

		async reportResult(jobId: string, result: JobResult) {
			const status = result.success ? "success" : "failed"
			await queue.updateStatus(jobId, status, result.error)

			console.log(
				`[${id}] Job ${jobId} ${status} in ${formatDuration(result.duration || 0)}`,
			)

			if (result.pullRequests.length > 0) {
				console.log(`[${id}] Created PRs:`)
				for (const pr of result.pullRequests) {
					console.log(`  - ${pr.repo}: ${pr.url}`)
				}
			}

			if (result.error) {
				console.error(`[${id}] Error: ${result.error}`)
			}
		},
	}
}

/**
 * Run the worker loop
 */
export async function runWorkerLoop(worker: WorkerInterface, options: WorkerOptions): Promise<void> {
	const { config, queue } = options

	console.log(`[${worker.id}] Starting worker loop...`)

	// Preflight checks
	const claudeInstalled = await checkClaudeCodeInstalled()
	if (!claudeInstalled) {
		throw new Error("Claude Code CLI is not installed. Run: npm install -g @anthropic-ai/claude-code")
	}

	const ghStatus = await checkGitHubCLI()
	if (!ghStatus.installed) {
		throw new Error("GitHub CLI (gh) is not installed. See: https://cli.github.com/")
	}
	if (!ghStatus.authenticated) {
		console.warn(`[${worker.id}] Warning: GitHub CLI not authenticated. Run: gh auth login`)
	}

	while (true) {
		try {
			// Try to claim a job
			const job = await worker.claimJob()

			if (job) {
				// Process the job
				await queue.updateStatus(job.id, "running")

				const result = await processJobWithWorker(worker, job, options)
				await worker.reportResult(job.id, result)
			} else {
				// No job available, wait before polling again
				await sleep(config.worker.pollInterval)
			}
		} catch (error) {
			console.error(`[${worker.id}] Error in worker loop:`, error)
			await sleep(config.worker.pollInterval)
		}
	}
}

async function processJobWithWorker(
	worker: WorkerInterface,
	job: Job,
	options: WorkerOptions,
): Promise<JobResult> {
	const { config } = options
	const startTime = Date.now()

	const githubToken = "token" in config.github ? config.github.token : undefined
	const repoManager = createRepoManager(config.repos, { githubToken })

	try {
		// Step 1: Initialize/sync repos
		await worker.reportProgress(job.id, "Syncing repositories...")
		await repoManager.initializeAll()

		// Step 2: Execute Claude Code
		await worker.reportProgress(job.id, "Running Claude Code...")
		const executorResult = await executeClaudeCode(
			job,
			config.repos,
			config.claude,
			config.worker.workspacePath,
			{
				timeout: config.worker.timeout,
				onOutput: (chunk) => process.stdout.write(chunk),
			},
		)

		if (!executorResult.success) {
			return {
				success: false,
				pullRequests: [],
				error: executorResult.error,
				logs: executorResult.output,
				duration: Date.now() - startTime,
			}
		}

		// Step 3: Create PRs
		await worker.reportProgress(job.id, "Creating pull requests...")
		const prResult = await createPullRequests(job, config.repos, repoManager, {
			githubToken,
		})

		if (prResult.errors.length > 0 && prResult.pullRequests.length === 0) {
			return {
				success: false,
				pullRequests: [],
				error: `Failed to create PRs: ${prResult.errors.map((e) => `${e.repo}: ${e.error}`).join(", ")}`,
				logs: executorResult.output,
				duration: Date.now() - startTime,
			}
		}

		return {
			success: true,
			pullRequests: prResult.pullRequests,
			logs: executorResult.output,
			duration: Date.now() - startTime,
		}
	} catch (error) {
		return {
			success: false,
			pullRequests: [],
			error: error instanceof Error ? error.message : String(error),
			duration: Date.now() - startTime,
		}
	}
}
