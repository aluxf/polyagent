# Polyagent Architecture

Polyagent is a self-hosted polyrepo AI agent that implements tickets across multiple repositories using Claude Code.

## Overview

```mermaid
flowchart TB
    subgraph External["External Services"]
        Linear[Linear]
        GitHub[GitHub]
    end

    subgraph Polyagent["Polyagent Server"]
        Webhook[Webhook Handler]
        API[REST API]
        Queue[(SQLite Queue)]
        Worker[Worker Loop]
    end

    subgraph Execution["Execution Layer"]
        RepoManager[Repo Manager]
        Executor[Claude Code Executor]
        PRCreator[PR Creator]
    end

    subgraph Repos["Local Repositories"]
        Repo1[backend/]
        Repo2[frontend/]
        Repo3[shared/]
    end

    Linear -->|Webhook| Webhook
    Webhook --> Queue
    API --> Queue
    Queue --> Worker
    Worker --> RepoManager
    Worker --> Executor
    Worker --> PRCreator
    RepoManager --> Repos
    Executor -->|Claude Code CLI| Repos
    PRCreator -->|gh CLI| GitHub
    PRCreator -.->|Link PR| Linear
```

## Components

### 1. Orchestration Layer (`packages/orchestration`)

#### Webhook Handler
Receives Linear webhooks when issues are created or updated with specific labels/states.

```mermaid
sequenceDiagram
    participant Linear
    participant Webhook
    participant Queue

    Linear->>Webhook: POST /webhooks/linear
    Webhook->>Webhook: Validate signature
    Webhook->>Webhook: Parse issue data
    Webhook->>Queue: Enqueue job
    Webhook->>Linear: 200 OK
```

#### Job Queue
SQLite-based persistent queue for reliability. Jobs have states: `pending` → `running` → `success`/`failed`.

```typescript
interface Job {
  id: string
  ticketId: string
  ticketUrl: string
  ticketTitle: string
  ticketDescription: string
  repos: string[]
  status: 'pending' | 'running' | 'success' | 'failed'
  workerId: string | null
  pullRequests: PullRequest[]
  error: string | null
}
```

#### HTTP Server
Hono-based server exposing:
- `POST /webhooks/linear` - Linear webhook endpoint
- `GET /jobs` - List all jobs
- `POST /jobs` - Manually enqueue a job
- `GET /jobs/:id` - Get job status

### 2. Worker Layer (`packages/worker`)

#### Worker Loop
Polls the queue for pending jobs and processes them sequentially.

```mermaid
flowchart LR
    A[Poll Queue] --> B{Job?}
    B -->|Yes| C[Claim Job]
    B -->|No| D[Sleep]
    D --> A
    C --> E[Sync Repos]
    E --> F[Run Claude]
    F --> G[Create PRs]
    G --> H[Mark Complete]
    H --> A
```

#### Repo Manager
Manages local git repositories:
- Clones repos if not present
- Fetches and resets to latest main branch
- Creates feature branches
- Commits and pushes changes

#### Executor
Runs Claude Code CLI as a subprocess:

```typescript
const command = `claude --print --dangerously-skip-permissions --max-turns 50 "${prompt}"`

execa(command, {
  cwd: workspacePath,
  env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-east-1' },
  stdin: 'ignore',  // Critical: prevents hanging
  shell: true,
})
```

#### PR Creator
Creates pull requests using `gh` CLI:
- One PR per modified repository
- Links back to original ticket
- Same branch name across all repos for easy tracking

### 3. Core Layer (`packages/core`)

Shared types, utilities, and prompt building:

```typescript
// Prompt sent to Claude Code
`Implement the following ticket across the available repositories.

## Ticket: ${ticketId}
**${ticketTitle}**

${ticketDescription}

## Repositories
- backend/: Backend API (Node.js/Express)
- frontend/: Frontend app (React)
- shared/: Shared types and utilities

## Instructions
- Make the necessary changes to implement this ticket
- Keep changes minimal and focused
- Do NOT create PRs or commits - just edit the files`
```

## Data Flow

```mermaid
flowchart TB
    subgraph Input
        A[Linear Ticket]
    end

    subgraph Processing
        B[Parse Ticket]
        C[Build Prompt]
        D[Claude Code]
        E[Detect Changes]
    end

    subgraph Output
        F[PR: backend]
        G[PR: frontend]
        H[PR: shared]
    end

    A --> B
    B --> C
    C --> D
    D --> E
    E -->|Changes in backend| F
    E -->|Changes in frontend| G
    E -->|Changes in shared| H
```

## Configuration

```yaml
# config.yaml
linear:
  apiKey: ${LINEAR_API_KEY}
  teamId: "TEAM-ID"
  webhookSecret: ${LINEAR_WEBHOOK_SECRET}

github:
  token: ${GITHUB_TOKEN}

claude:
  provider: bedrock  # or: anthropic, vertex
  region: us-east-1

repos:
  - name: org/backend
    path: ./repos/backend
    description: "Backend API"
    defaultBranch: main

  - name: org/frontend
    path: ./repos/frontend
    description: "Frontend app"
    defaultBranch: main

worker:
  mode: local
  pollInterval: 5000
  timeout: 300000
  workspacePath: ./repos
```

## Supported Claude Providers

| Provider | Environment Variables | Config |
|----------|----------------------|--------|
| Anthropic | `ANTHROPIC_API_KEY` | `provider: anthropic` |
| AWS Bedrock | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | `provider: bedrock` |
| Google Vertex | `GOOGLE_APPLICATION_CREDENTIALS` | `provider: vertex` |

## Deployment Options

### Local Development
```bash
pnpm install
pnpm build
pnpm start --config config.yaml
```

### Docker
```bash
docker build -t polyagent .
docker run -v ./config.yaml:/app/config.yaml polyagent
```

### Production (VM)
1. Deploy to VM with Docker
2. Configure Linear webhook to point to server
3. Set up GitHub App or PAT for PR creation
4. Configure Claude provider credentials

## Security Considerations

- **Claude Code runs with `--dangerously-skip-permissions`** - only run on trusted infrastructure
- GitHub token needs `repo` scope for PR creation
- Linear webhook secret validates incoming requests
- All credentials should be injected via environment variables

## Future Enhancements

- [ ] Parallel job processing
- [ ] PR review automation
- [ ] Managed cloud deployment
- [ ] Web dashboard for monitoring
- [ ] Support for more issue trackers (Jira, GitHub Issues)
- [ ] Automatic PR merging after approval
