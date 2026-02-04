# Polyagent

Self-hosted polyrepo AI agent that implements tickets across multiple repositories using Claude Code.

## Features

- Receives tickets from Linear webhooks or manual API calls
- Spawns Claude Code to implement changes across multiple repos
- Creates pull requests in each modified repository
- Links PRs back to the original ticket

## Quick Start

```bash
# Install dependencies
pnpm install

# Build
pnpm build

# Configure (copy and edit)
cp config/config.example.yaml config.yaml

# Run
pnpm start --config config.yaml
```

## Configuration

```yaml
linear:
  apiKey: ${LINEAR_API_KEY}
  webhookSecret: ${LINEAR_WEBHOOK_SECRET}

github:
  token: ${GITHUB_TOKEN}

claude:
  provider: bedrock  # or: anthropic, vertex
  region: us-east-1

repos:
  - name: org/backend
    path: ./repos/backend
    defaultBranch: main

  - name: org/frontend
    path: ./repos/frontend
    defaultBranch: main

worker:
  timeout: 300000
  workspacePath: ./repos
```

## API

```bash
# Enqueue a job manually
curl -X POST http://localhost:3001/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "ticketId": "TICKET-123",
    "ticketUrl": "https://linear.app/team/TICKET-123",
    "ticketTitle": "Add feature X",
    "ticketDescription": "Implement feature X across backend and frontend"
  }'

# Check job status
curl http://localhost:3001/jobs/JOB_ID

# List all jobs
curl http://localhost:3001/jobs
```

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed architecture documentation.

## License

MIT
