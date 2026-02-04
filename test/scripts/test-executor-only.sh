#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/../.."
MOCK_REPOS="$SCRIPT_DIR/../mock-repos"

echo "=============================================="
echo "Polyagent Executor Test (Claude Only)"
echo "=============================================="
echo ""

# Check AWS credentials (for Bedrock)
echo "[1/4] Checking AWS credentials..."
if aws sts get-caller-identity > /dev/null 2>&1; then
  IDENTITY=$(aws sts get-caller-identity --query 'Arn' --output text)
  echo "  ✓ AWS authenticated as: $IDENTITY"
else
  echo "  ✗ AWS credentials not configured"
  echo "  Run: aws configure or set AWS_PROFILE"
  exit 1
fi
echo ""

# Check Claude Code CLI
echo "[2/4] Checking Claude Code CLI..."
if command -v claude &> /dev/null; then
  VERSION=$(claude --version 2>/dev/null || echo "unknown")
  echo "  ✓ Claude Code CLI installed: $VERSION"
else
  echo "  ✗ Claude Code CLI not found"
  echo "  Run: npm install -g @anthropic-ai/claude-code"
  exit 1
fi
echo ""

# Reset mock repos
echo "[3/4] Resetting mock repos..."
bash "$SCRIPT_DIR/setup-mock-repos.sh" > /dev/null
echo "  ✓ Mock repos ready"
echo ""

# Run Claude Code directly on mock repos
echo "[4/4] Running Claude Code on mock repos..."
echo ""
echo "─────────────────────────────────────────────"
echo "Prompt: Add a /health endpoint to the backend"
echo "─────────────────────────────────────────────"
echo ""

cd "$MOCK_REPOS"

# Run Claude Code with Bedrock
CLAUDE_CODE_USE_BEDROCK=1 claude --print \
  --dangerously-skip-permissions \
  --max-turns 20 \
  "You have access to three repositories in this directory:

- backend/: A Node.js/Express API
- frontend/: A React application
- shared/: Shared utilities

Task: Add a GET /health endpoint to the backend that returns:
{ status: 'ok', timestamp: Date.now(), version: '1.0.0' }

Only modify the backend. Keep changes minimal."

echo ""
echo "─────────────────────────────────────────────"
echo "Checking for changes..."
echo "─────────────────────────────────────────────"

# Check what changed
for repo in backend frontend shared; do
  cd "$MOCK_REPOS/$repo"
  if ! git diff --quiet HEAD 2>/dev/null; then
    echo ""
    echo "Changes in $repo:"
    git diff --stat
  fi
done

echo ""
echo "=============================================="
echo "Test Complete!"
echo "=============================================="
