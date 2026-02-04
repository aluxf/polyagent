import { readFileSync, existsSync } from "node:fs"
import { resolve, dirname } from "node:path"
import YAML from "yaml"
import type { Config } from "@polyagent/core"
import { Config as ConfigSchema } from "@polyagent/core"

/**
 * Load and validate config from file
 */
export function loadConfig(configPath?: string): Config {
	const paths = configPath
		? [configPath]
		: [
				"./config.yaml",
				"./config.yml",
				"./config/config.yaml",
				"./config/config.yml",
			]

	let foundPath: string | undefined
	for (const p of paths) {
		const resolved = resolve(p)
		if (existsSync(resolved)) {
			foundPath = resolved
			break
		}
	}

	if (!foundPath) {
		throw new Error(
			`Config file not found. Looked in: ${paths.join(", ")}\n` +
			`Copy config/config.example.yaml to config.yaml and fill in your values.`
		)
	}

	console.log(`[config] Loading config from ${foundPath}`)

	const configDir = dirname(foundPath)
	const content = readFileSync(foundPath, "utf-8")
	const expanded = expandEnvVariables(content)
	const parsed = YAML.parse(expanded)

	// Validate with zod
	const result = ConfigSchema.safeParse(parsed)
	if (!result.success) {
		const errors = result.error.errors
			.map((e) => `  - ${e.path.join(".")}: ${e.message}`)
			.join("\n")
		throw new Error(`Invalid config:\n${errors}`)
	}

	const config = result.data

	// Resolve relative paths in config relative to config file location
	config.worker.workspacePath = resolve(configDir, config.worker.workspacePath)
	config.repos = config.repos.map((repo) => ({
		...repo,
		path: resolve(configDir, repo.path),
	}))

	console.log(`[config] Workspace path: ${config.worker.workspacePath}`)

	return config
}

/**
 * Expand ${VAR} patterns in config with environment variables
 */
function expandEnvVariables(content: string): string {
	return content.replace(/\$\{([^}]+)\}/g, (match, varName) => {
		const value = process.env[varName]
		if (value === undefined) {
			console.warn(`[config] Warning: Environment variable ${varName} not set`)
			return match
		}
		return value
	})
}
