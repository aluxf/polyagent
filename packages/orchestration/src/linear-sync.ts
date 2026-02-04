import { LinearClient } from "@linear/sdk"
import type { JobResult, Job, LinearConfig } from "@polyagent/core"

export interface LinearSyncOptions {
	config: LinearConfig
}

export function createLinearSync(options: LinearSyncOptions) {
	const client = new LinearClient({ apiKey: options.config.apiKey })

	return {
		/**
		 * Post a comment on the Linear issue with PR links
		 */
		async postPRLinks(job: Job, result: JobResult): Promise<void> {
			if (result.pullRequests.length === 0) {
				return
			}

			const prList = result.pullRequests
				.map((pr) => `- [${pr.repo}#${pr.number}](${pr.url})`)
				.join("\n")

			const body = `## Polyagent PRs Created

The following pull requests were created for this ticket:

${prList}

---
*Automated by Polyagent*`

			try {
				await client.createComment({
					issueId: job.ticketId,
					body,
				})
				console.log(`[linear-sync] Posted PR links to issue ${job.ticketId}`)
			} catch (error) {
				console.error(`[linear-sync] Failed to post comment:`, error)
			}
		},

		/**
		 * Post an error comment if the job failed
		 */
		async postError(job: Job, error: string): Promise<void> {
			const body = `## Polyagent Failed

Failed to implement this ticket automatically.

**Error:** ${error}

Please review the ticket and try again, or implement manually.

---
*Automated by Polyagent*`

			try {
				await client.createComment({
					issueId: job.ticketId,
					body,
				})
				console.log(`[linear-sync] Posted error to issue ${job.ticketId}`)
			} catch (err) {
				console.error(`[linear-sync] Failed to post error comment:`, err)
			}
		},

		/**
		 * Update issue status (e.g., move to "In Review")
		 */
		async updateIssueState(issueId: string, stateName: string): Promise<void> {
			try {
				// Get the issue to find its team
				const issue = await client.issue(issueId)
				const team = await issue.team

				if (!team) {
					console.warn(`[linear-sync] Could not find team for issue ${issueId}`)
					return
				}

				// Find the target state
				const states = await team.states()
				const targetState = states.nodes.find(
					(s) => s.name.toLowerCase() === stateName.toLowerCase()
				)

				if (!targetState) {
					console.warn(`[linear-sync] State "${stateName}" not found for team`)
					return
				}

				// Update the issue
				await client.updateIssue(issueId, {
					stateId: targetState.id,
				})

				console.log(`[linear-sync] Updated issue ${issueId} to state "${stateName}"`)
			} catch (error) {
				console.error(`[linear-sync] Failed to update issue state:`, error)
			}
		},

		/**
		 * Add a label to an issue
		 */
		async addLabel(issueId: string, labelName: string): Promise<void> {
			try {
				const issue = await client.issue(issueId)
				const team = await issue.team

				if (!team) return

				// Find or create the label
				const labels = await team.labels()
				let label = labels.nodes.find(
					(l) => l.name.toLowerCase() === labelName.toLowerCase()
				)

				if (!label) {
					// Create the label
					const result = await client.createIssueLabel({
						teamId: team.id,
						name: labelName,
					})
					const createdLabel = await result.issueLabel
					if (createdLabel) {
						label = createdLabel
					}
				}

				if (label) {
					// Get current labels
					const currentLabels = await issue.labels()
					const labelIds = [...currentLabels.nodes.map((l) => l.id), label.id]

					await client.updateIssue(issueId, {
						labelIds,
					})

					console.log(`[linear-sync] Added label "${labelName}" to issue ${issueId}`)
				}
			} catch (error) {
				console.error(`[linear-sync] Failed to add label:`, error)
			}
		},
	}
}
