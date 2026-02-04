import { basename, relative, resolve } from "node:path"
import type { Job, RepoConfig } from "./types.js"

export interface PromptContext {
	job: Job
	repos: RepoConfig[]
	workspacePath?: string
}

/**
 * Get display path for a repo (relative to workspace or just directory name)
 */
function getDisplayPath(repoPath: string, workspacePath?: string): string {
	if (workspacePath) {
		const relativePath = relative(resolve(workspacePath), resolve(repoPath))
		return relativePath || basename(repoPath)
	}
	return basename(repoPath)
}

/**
 * Builds the prompt for Claude Code to implement a ticket across multiple repos
 */
export function buildImplementationPrompt(ctx: PromptContext): string {
	const repoList = ctx.repos
		.map((r) => `- ${getDisplayPath(r.path, ctx.workspacePath)}/: ${r.description}`)
		.join("\n")

	return `Implement the following ticket across the available repositories.

## Ticket: ${ctx.job.ticketId}
**${ctx.job.ticketTitle}**

${ctx.job.ticketDescription}

## Repositories
${repoList}

## Instructions
- Make the necessary changes to implement this ticket
- Keep changes minimal and focused
- Do NOT create PRs or commits - just edit the files`
}

/**
 * Builds a summary prompt for after implementation
 */
export function buildSummaryPrompt(ctx: PromptContext): string {
	return `Summarize the changes you made to implement ticket ${ctx.job.ticketId}.

For each repository that was modified, provide:
1. A brief description of what was changed
2. List of files modified/created
3. Any notable decisions or trade-offs made

Keep the summary concise but informative - it will be used in pull request descriptions.`
}
