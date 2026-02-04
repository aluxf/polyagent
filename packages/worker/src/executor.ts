import { execa, type ExecaError } from "execa"
import type { Job, RepoConfig, ClaudeConfig } from "@polyagent/core"
import { buildImplementationPrompt } from "@polyagent/core"

export interface ExecutorResult {
	success: boolean
	output: string
	error?: string
	duration: number
}

export interface ExecutorOptions {
	timeout?: number
	onOutput?: (chunk: string) => void
}

/**
 * Build environment variables for Claude Code based on provider
 */
function buildClaudeEnv(config: ClaudeConfig): Record<string, string> {
	const env: Record<string, string> = {}

	switch (config.provider) {
		case "anthropic":
			env.ANTHROPIC_API_KEY = config.apiKey
			break

		case "bedrock":
			env.CLAUDE_CODE_USE_BEDROCK = "1"
			env.AWS_REGION = config.region
			// AWS credentials should come from environment or IAM role
			// AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN
			break

		case "vertex":
			env.CLAUDE_CODE_USE_VERTEX = "1"
			env.CLOUD_ML_PROJECT_ID = config.projectId
			env.CLOUD_ML_REGION = config.region
			// GCP credentials should come from environment or service account
			// GOOGLE_APPLICATION_CREDENTIALS
			break
	}

	return env
}

/**
 * Get the model string for Claude Code CLI (undefined if not specified)
 */
function getModelArg(config: ClaudeConfig): string | undefined {
	return config.model
}

/**
 * Execute Claude Code CLI with the given job context
 */
export async function executeClaudeCode(
	job: Job,
	repos: RepoConfig[],
	claudeConfig: ClaudeConfig,
	workspacePath: string,
	options: ExecutorOptions = {},
): Promise<ExecutorResult> {
	const { timeout = 1800000, onOutput } = options
	const startTime = Date.now()

	// Build the prompt
	const prompt = buildImplementationPrompt({ job, repos, workspacePath })

	// Prepare environment based on provider
	const providerEnv = buildClaudeEnv(claudeConfig)
	const env = {
		...process.env,
		...providerEnv,
	}

	// Build Claude Code arguments
	const modelArg = getModelArg(claudeConfig)
	const modelFlag = modelArg ? `--model ${JSON.stringify(modelArg)}` : ""

	// Escape the prompt for shell (use JSON.stringify to handle special chars)
	const escapedPrompt = JSON.stringify(prompt)

	// Build full command string for shell execution
	const command = `claude --print --dangerously-skip-permissions ${modelFlag} --max-turns 50 ${escapedPrompt}`

	console.log(`[executor] Using provider: ${claudeConfig.provider}`)
	console.log(`[executor] Model: ${claudeConfig.model}`)
	console.log(`[executor] Working directory: ${workspacePath}`)

	let output = ""

	try {
		// Use execa with shell to run the full command
		const subprocess = execa(command, {
			cwd: workspacePath,
			env,
			timeout,
			stdin: "ignore", // Don't wait for stdin
			stdout: "pipe",
			stderr: "pipe",
			shell: true,
			cleanup: true,
		})

		// Collect stdout
		subprocess.stdout?.on("data", (chunk: Buffer) => {
			const text = chunk.toString()
			output += text
			onOutput?.(text)
		})

		// Collect stderr
		subprocess.stderr?.on("data", (chunk: Buffer) => {
			const text = chunk.toString()
			output += text
			onOutput?.(text)
		})

		await subprocess

		return {
			success: true,
			output,
			duration: Date.now() - startTime,
		}
	} catch (error) {
		const execaError = error as ExecaError
		const errorMessage = execaError.message || "Unknown error"

		return {
			success: false,
			output,
			error: errorMessage,
			duration: Date.now() - startTime,
		}
	}
}

/**
 * Check if Claude Code CLI is installed and available
 */
export async function checkClaudeCodeInstalled(): Promise<boolean> {
	try {
		await execa("claude", ["--version"])
		return true
	} catch {
		return false
	}
}

/**
 * Get Claude Code CLI version
 */
export async function getClaudeCodeVersion(): Promise<string | null> {
	try {
		const { stdout } = await execa("claude", ["--version"])
		return stdout.trim()
	} catch {
		return null
	}
}
