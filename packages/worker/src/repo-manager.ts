import { simpleGit, type SimpleGit } from "simple-git"
import type { RepoConfig } from "@polyagent/core"
import { retry } from "@polyagent/core"
import { mkdir } from "node:fs/promises"
import { existsSync } from "node:fs"

export interface RepoManager {
	/**
	 * Initialize all repos - clone if not exists, fetch if exists
	 */
	initializeAll(): Promise<void>

	/**
	 * Sync a specific repo to latest default branch
	 */
	sync(repoName: string): Promise<void>

	/**
	 * Check if a repo has uncommitted changes
	 */
	hasChanges(repoName: string): Promise<boolean>

	/**
	 * Get list of changed files in a repo
	 */
	getChangedFiles(repoName: string): Promise<string[]>

	/**
	 * Create a branch in a repo
	 */
	createBranch(repoName: string, branchName: string): Promise<void>

	/**
	 * Commit all changes in a repo
	 */
	commit(repoName: string, message: string): Promise<string>

	/**
	 * Push branch to remote
	 */
	push(repoName: string, branchName: string): Promise<void>

	/**
	 * Get the git instance for a repo
	 */
	getGit(repoName: string): SimpleGit
}

export function createRepoManager(
	repos: RepoConfig[],
	options: {
		githubToken?: string
	} = {},
): RepoManager {
	const gitInstances = new Map<string, SimpleGit>()

	function getRepoConfig(repoName: string): RepoConfig {
		const config = repos.find((r) => r.name === repoName)
		if (!config) {
			throw new Error(`Unknown repo: ${repoName}`)
		}
		return config
	}

	function getGitUrl(repoName: string): string {
		if (options.githubToken) {
			return `https://x-access-token:${options.githubToken}@github.com/${repoName}.git`
		}
		return `https://github.com/${repoName}.git`
	}

	function getGit(repoName: string): SimpleGit {
		let git = gitInstances.get(repoName)
		if (!git) {
			const config = getRepoConfig(repoName)
			git = simpleGit(config.path)
			gitInstances.set(repoName, git)
		}
		return git
	}

	return {
		async initializeAll() {
			for (const repo of repos) {
				if (existsSync(repo.path)) {
					const git = getGit(repo.name)

					// Check if repo has a remote
					const remotes = await git.getRemotes()
					const hasOrigin = remotes.some((r) => r.name === "origin")

					if (hasOrigin) {
						// Repo has remote, fetch and reset
						console.log(`[repo-manager] Fetching ${repo.name}...`)
						await retry(() => git.fetch("origin"))
						await git.reset(["--hard", `origin/${repo.defaultBranch}`])
					} else {
						// Local repo only, just reset to HEAD and clean
						console.log(`[repo-manager] Resetting local repo ${repo.name}...`)
						await git.checkout(repo.defaultBranch)
						await git.reset(["--hard", "HEAD"])
					}
					await git.clean("f", ["-d"])
				} else {
					// Clone the repo
					console.log(`[repo-manager] Cloning ${repo.name}...`)
					await mkdir(repo.path, { recursive: true })
					const git = simpleGit()
					await retry(() =>
						git.clone(getGitUrl(repo.name), repo.path, [
							"--branch",
							repo.defaultBranch,
							"--single-branch",
						]),
					)
					gitInstances.set(repo.name, simpleGit(repo.path))
				}
			}
		},

		async sync(repoName: string) {
			const config = getRepoConfig(repoName)
			const git = getGit(repoName)

			// Check if repo has a remote
			const remotes = await git.getRemotes()
			const hasOrigin = remotes.some((r) => r.name === "origin")

			if (hasOrigin) {
				await retry(() => git.fetch("origin"))
				await git.checkout(config.defaultBranch)
				await git.reset(["--hard", `origin/${config.defaultBranch}`])
			} else {
				await git.checkout(config.defaultBranch)
				await git.reset(["--hard", "HEAD"])
			}
			await git.clean("f", ["-d"])
		},

		async hasChanges(repoName: string) {
			const git = getGit(repoName)
			const status = await git.status()
			return !status.isClean()
		},

		async getChangedFiles(repoName: string) {
			const git = getGit(repoName)
			const status = await git.status()
			return [
				...status.not_added,
				...status.created,
				...status.deleted,
				...status.modified,
				...status.renamed.map((r) => r.to),
			]
		},

		async createBranch(repoName: string, branchName: string) {
			const git = getGit(repoName)
			// Delete existing branch if it exists
			try {
				await git.branch(["-D", branchName])
			} catch {
				// Branch doesn't exist, ignore
			}
			await git.checkoutLocalBranch(branchName)
		},

		async commit(repoName: string, message: string) {
			const git = getGit(repoName)
			await git.add("-A")
			const result = await git.commit(message)
			return result.commit
		},

		async push(repoName: string, branchName: string) {
			const git = getGit(repoName)
			const url = getGitUrl(repoName)
			// Force push since we own these feature branches
			await retry(() => git.push(url, branchName, ["--set-upstream", "--force"]))
		},

		getGit,
	}
}
