#!/usr/bin/env node

import { Command } from "commander"
import chalk from "chalk"
import ora from "ora"
import { loadConfig } from "./config.js"
import { createServer, createQueue } from "@polyagent/orchestration"
import { createWorker, runWorkerLoop, checkClaudeCodeInstalled, checkGitHubCLI } from "@polyagent/worker"

const program = new Command()

program
	.name("polyagent")
	.description("Polyrepo AI agent that works across multiple repositories")
	.version("0.1.0")

program
	.command("start")
	.description("Start the Polyagent server and worker")
	.option("-c, --config <path>", "Path to config file")
	.option("--server-only", "Only start the webhook server (no worker)")
	.option("--worker-only", "Only start the worker (no server)")
	.action(async (options) => {
		try {
			const config = loadConfig(options.config)

			if (!options.workerOnly) {
				// Start server
				const server = createServer({ config })
				server.start()
			}

			if (!options.serverOnly) {
				// Start worker
				const queue = createQueue()
				const worker = createWorker({ config, queue })
				await runWorkerLoop(worker, { config, queue })
			}
		} catch (error) {
			console.error(chalk.red("Error:"), error instanceof Error ? error.message : error)
			process.exit(1)
		}
	})

program
	.command("check")
	.description("Check if all dependencies are installed and configured")
	.action(async () => {
		console.log(chalk.bold("\nPolyagent Dependency Check\n"))

		// Check Claude Code CLI
		const spinner1 = ora("Checking Claude Code CLI...").start()
		const claudeInstalled = await checkClaudeCodeInstalled()
		if (claudeInstalled) {
			spinner1.succeed("Claude Code CLI installed")
		} else {
			spinner1.fail("Claude Code CLI not found")
			console.log(chalk.gray("  Install with: npm install -g @anthropic-ai/claude-code"))
		}

		// Check GitHub CLI
		const spinner2 = ora("Checking GitHub CLI...").start()
		const ghStatus = await checkGitHubCLI()
		if (ghStatus.installed && ghStatus.authenticated) {
			spinner2.succeed("GitHub CLI installed and authenticated")
		} else if (ghStatus.installed) {
			spinner2.warn("GitHub CLI installed but not authenticated")
			console.log(chalk.gray("  Authenticate with: gh auth login"))
		} else {
			spinner2.fail("GitHub CLI not found")
			console.log(chalk.gray("  Install from: https://cli.github.com/"))
		}

		// Check config file
		const spinner3 = ora("Checking config file...").start()
		try {
			loadConfig()
			spinner3.succeed("Config file found and valid")
		} catch (error) {
			spinner3.fail("Config file issue")
			console.log(chalk.gray(`  ${error instanceof Error ? error.message : error}`))
		}

		console.log()
	})

program
	.command("init")
	.description("Initialize Polyagent configuration")
	.action(async () => {
		console.log(chalk.bold("\nPolyagent Setup\n"))
		console.log("1. Copy the example config:")
		console.log(chalk.gray("   cp config/config.example.yaml config.yaml"))
		console.log()
		console.log("2. Fill in your credentials:")
		console.log(chalk.gray("   - LINEAR_API_KEY: Get from Linear Settings > API"))
		console.log(chalk.gray("   - ANTHROPIC_API_KEY: Get from console.anthropic.com"))
		console.log(chalk.gray("   - GITHUB_TOKEN or GitHub App credentials"))
		console.log()
		console.log("3. Configure your repositories in the config file")
		console.log()
		console.log("4. Run dependency check:")
		console.log(chalk.gray("   polyagent check"))
		console.log()
		console.log("5. Start the agent:")
		console.log(chalk.gray("   polyagent start"))
		console.log()
	})

program
	.command("enqueue")
	.description("Manually enqueue a job for testing")
	.requiredOption("--ticket-id <id>", "Ticket ID")
	.requiredOption("--ticket-url <url>", "Ticket URL")
	.requiredOption("--title <title>", "Ticket title")
	.option("--description <desc>", "Ticket description", "")
	.option("-c, --config <path>", "Path to config file")
	.action(async (options) => {
		try {
			const config = loadConfig(options.config)
			const queue = createQueue()

			const job = await queue.enqueue({
				ticketId: options.ticketId,
				ticketUrl: options.ticketUrl,
				ticketTitle: options.title,
				ticketDescription: options.description,
				repos: config.repos.map((r) => r.name),
			})

			console.log(chalk.green("Job enqueued:"))
			console.log(chalk.gray(`  ID: ${job.id}`))
			console.log(chalk.gray(`  Ticket: ${job.ticketId}`))
			console.log(chalk.gray(`  Status: ${job.status}`))
		} catch (error) {
			console.error(chalk.red("Error:"), error instanceof Error ? error.message : error)
			process.exit(1)
		}
	})

program
	.command("jobs")
	.description("List jobs in the queue")
	.option("--status <status>", "Filter by status (pending, running, success, failed)")
	.action(async (options) => {
		try {
			const queue = createQueue()
			const jobs = await queue.listJobs(options.status ? { status: options.status } : undefined)

			if (jobs.length === 0) {
				console.log(chalk.gray("No jobs found"))
				return
			}

			console.log(chalk.bold(`\nJobs (${jobs.length}):\n`))
			for (const job of jobs) {
				const statusColor =
					job.status === "success"
						? chalk.green
						: job.status === "failed"
							? chalk.red
							: job.status === "running"
								? chalk.yellow
								: chalk.gray

				console.log(`${statusColor(job.status.padEnd(10))} ${job.id.slice(0, 8)} - ${job.ticketTitle}`)
			}
			console.log()
		} catch (error) {
			console.error(chalk.red("Error:"), error instanceof Error ? error.message : error)
			process.exit(1)
		}
	})

program.parse()
