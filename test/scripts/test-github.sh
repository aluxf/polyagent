#!/bin/bash
# Test full flow with GitHub PR creation
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/../.."
BACKEND_DIR="$SCRIPT_DIR/../mock-repos/backend"

echo "=============================================="
echo "GitHub PR Test"
echo "=============================================="
echo ""

# Check for GitHub token
if [ -z "$GITHUB_TOKEN" ]; then
  echo "Error: GITHUB_TOKEN not set"
  echo "Run: export GITHUB_TOKEN=\$(gh auth token)"
  exit 1
fi

# Sync all repos with GitHub
echo "[1/6] Syncing with GitHub..."
REPOS_DIR="$SCRIPT_DIR/../mock-repos"
for repo in backend frontend shared; do
  REPO_DIR="$REPOS_DIR/$repo"
  if [ -d "$REPO_DIR/.git" ]; then
    cd "$REPO_DIR"
    if git remote get-url origin >/dev/null 2>&1; then
      git fetch origin
      git checkout main
      git reset --hard origin/main
      git clean -fd
      git branch | grep -v "main" | xargs -r git branch -D 2>/dev/null || true
      echo "  ✓ $repo synced"
    else
      echo "  ✗ $repo: No remote configured"
    fi
  fi
done
echo ""

# Generate unique ticket ID
TICKET_ID="GH-$(date +%s)"

# Clean up existing PR/branch if any
echo "[2/6] Cleaning up old branches..."
BRANCH_NAME="polyagent/${TICKET_ID}-add-health-check"
gh api -X DELETE "repos/aluxf/polyagent-test-backend/git/refs/heads/$BRANCH_NAME" 2>/dev/null || true
echo "  ✓ Ready"
echo ""

# Clean up and start
rm -f "$PROJECT_DIR/polyagent.db" 2>/dev/null || true
pkill -f "polyagent.*start" 2>/dev/null || true
sleep 1

echo "[3/6] Starting server + worker..."
cd "$PROJECT_DIR"
CLAUDE_CODE_USE_BEDROCK=1 node packages/cli/dist/index.js start --config test/config.github.yaml &
AGENT_PID=$!
sleep 5

if ! kill -0 $AGENT_PID 2>/dev/null; then
  echo "  ✗ Failed to start"
  exit 1
fi
echo "  ✓ Running (PID: $AGENT_PID)"
echo ""

# Enqueue job
echo "[4/6] Enqueueing test job ($TICKET_ID)..."
RESPONSE=$(curl -s -X POST http://127.0.0.1:3001/jobs \
  -H "Content-Type: application/json" \
  -d "{
    \"ticketId\": \"$TICKET_ID\",
    \"ticketUrl\": \"https://linear.app/test/$TICKET_ID\",
    \"ticketTitle\": \"Add health check\",
    \"ticketDescription\": \"Add a GET /health endpoint to the backend that returns { status: 'healthy', timestamp: Date.now() }\"
  }")

JOB_ID=$(echo "$RESPONSE" | jq -r '.id')
echo "  ✓ Job created: $JOB_ID"
echo ""

# Wait for completion
echo "[5/6] Waiting for job to complete..."
for i in {1..90}; do
  JOB=$(curl -s "http://127.0.0.1:3001/jobs/$JOB_ID")
  STATUS=$(echo "$JOB" | jq -r '.status')

  if [ "$STATUS" = "success" ]; then
    echo "  ✓ Job completed successfully!"
    PR_URL=$(echo "$JOB" | jq -r '.pullRequests[0].url // empty')
    if [ -n "$PR_URL" ]; then
      echo "  ✓ PR created: $PR_URL"
    fi
    break
  elif [ "$STATUS" = "failed" ]; then
    echo "  ✗ Job failed"
    echo "$JOB" | jq .
    break
  fi
  echo "  ... status: $STATUS (attempt $i/90)"
  sleep 2
done
echo ""

# Show PR
echo "[6/6] Results..."
gh pr list --repo aluxf/polyagent-test-backend --state open

# Cleanup
echo ""
echo "Cleaning up..."
kill $AGENT_PID 2>/dev/null || true

echo ""
echo "=============================================="
echo "GitHub Test Complete!"
echo "=============================================="
