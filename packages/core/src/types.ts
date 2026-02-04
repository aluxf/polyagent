import { z } from "zod"

// ============================================================================
// Job Types
// ============================================================================

export const JobStatus = z.enum(["pending", "running", "success", "failed", "cancelled"])
export type JobStatus = z.infer<typeof JobStatus>

export const Job = z.object({
	id: z.string(),
	ticketId: z.string(),
	ticketUrl: z.string().url(),
	ticketTitle: z.string(),
	ticketDescription: z.string(),
	repos: z.array(z.string()), // ["org/repo-a", "org/repo-b"]
	status: JobStatus,
	workerId: z.string().optional(),
	createdAt: z.coerce.date(),
	startedAt: z.coerce.date().optional(),
	completedAt: z.coerce.date().optional(),
	error: z.string().optional(),
})
export type Job = z.infer<typeof Job>

export const CreateJobInput = Job.pick({
	ticketId: true,
	ticketUrl: true,
	ticketTitle: true,
	ticketDescription: true,
	repos: true,
})
export type CreateJobInput = z.infer<typeof CreateJobInput>

// ============================================================================
// Job Result Types
// ============================================================================

export const PullRequest = z.object({
	repo: z.string(),
	url: z.string().url(),
	branch: z.string(),
	number: z.number(),
	title: z.string(),
})
export type PullRequest = z.infer<typeof PullRequest>

export const JobResult = z.object({
	success: z.boolean(),
	pullRequests: z.array(PullRequest),
	error: z.string().optional(),
	logs: z.string().optional(),
	duration: z.number().optional(), // ms
})
export type JobResult = z.infer<typeof JobResult>

// ============================================================================
// Config Types
// ============================================================================

export const RepoConfig = z.object({
	name: z.string(), // "org/repo-name"
	path: z.string(), // "/workspace/repo-name"
	description: z.string(),
	defaultBranch: z.string().default("main"),
})
export type RepoConfig = z.infer<typeof RepoConfig>

export const LinearConfig = z.object({
	apiKey: z.string(),
	teamId: z.string(),
	webhookSecret: z.string().optional(),
})
export type LinearConfig = z.infer<typeof LinearConfig>

export const GitHubAppConfig = z.object({
	appId: z.number(),
	privateKey: z.string(),
	installationId: z.number(),
})

export const GitHubTokenConfig = z.object({
	token: z.string(),
})

export const GitHubConfig = z.union([GitHubAppConfig, GitHubTokenConfig])
export type GitHubConfig = z.infer<typeof GitHubConfig>

// Claude provider configs
export const AnthropicDirectConfig = z.object({
	provider: z.literal("anthropic").default("anthropic"),
	apiKey: z.string(),
	model: z.string().default("claude-sonnet-4-20250514"),
})

export const BedrockConfig = z.object({
	provider: z.literal("bedrock"),
	region: z.string().default("us-east-1"),
	model: z.string().optional(), // If not specified, uses Claude Code's configured default
	// AWS credentials come from environment (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)
	// or IAM role / credential chain
})

export const VertexConfig = z.object({
	provider: z.literal("vertex"),
	projectId: z.string(),
	region: z.string().default("us-east5"),
	model: z.string().default("claude-sonnet-4@20250514"),
})

export const ClaudeConfig = z.discriminatedUnion("provider", [
	AnthropicDirectConfig,
	BedrockConfig,
	VertexConfig,
])
export type ClaudeConfig = z.infer<typeof ClaudeConfig>

// Legacy alias for backwards compatibility
export const AnthropicConfig = AnthropicDirectConfig
export type AnthropicConfig = z.infer<typeof AnthropicDirectConfig>

export const WorkerConfig = z.object({
	mode: z.enum(["local", "managed"]).default("local"),
	pollInterval: z.number().default(5000),
	timeout: z.number().default(1800000), // 30 minutes
	workspacePath: z.string().default("/workspace"),
})
export type WorkerConfig = z.infer<typeof WorkerConfig>

export const ServerConfig = z.object({
	port: z.number().default(3000),
	host: z.string().default("0.0.0.0"),
})
export type ServerConfig = z.infer<typeof ServerConfig>

export const Config = z.object({
	linear: LinearConfig,
	github: GitHubConfig,
	claude: ClaudeConfig,
	repos: z.array(RepoConfig),
	worker: WorkerConfig.default({}),
	server: ServerConfig.default({}),
})
export type Config = z.infer<typeof Config>

// ============================================================================
// Worker Interface
// ============================================================================

export interface WorkerInterface {
	id: string
	claimJob(): Promise<Job | null>
	reportProgress(jobId: string, message: string): Promise<void>
	reportResult(jobId: string, result: JobResult): Promise<void>
}

// ============================================================================
// Queue Interface
// ============================================================================

export interface QueueInterface {
	enqueue(input: CreateJobInput): Promise<Job>
	dequeue(workerId: string): Promise<Job | null>
	updateStatus(jobId: string, status: JobStatus, error?: string): Promise<void>
	getJob(jobId: string): Promise<Job | null>
	listJobs(filter?: { status?: JobStatus }): Promise<Job[]>
}

// ============================================================================
// Linear Webhook Types
// ============================================================================

export const LinearWebhookPayload = z.object({
	action: z.string(),
	type: z.string(),
	data: z.object({
		id: z.string(),
		title: z.string().optional(),
		description: z.string().optional(),
		url: z.string().url().optional(),
		state: z
			.object({
				name: z.string(),
				type: z.string(),
			})
			.optional(),
		labels: z
			.array(
				z.object({
					name: z.string(),
				}),
			)
			.optional(),
		assignee: z
			.object({
				id: z.string(),
				name: z.string(),
			})
			.optional(),
	}),
})
export type LinearWebhookPayload = z.infer<typeof LinearWebhookPayload>
