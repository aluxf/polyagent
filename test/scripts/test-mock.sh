#!/bin/bash
# Test Claude Code execution with mock repos (no GitHub)
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/../.."

echo "=============================================="
echo "Mock Test (Claude Code Only)"
echo "=============================================="
echo ""

# Always recreate mock repos for clean state
echo "[1/5] Setting up mock repos..."
bash "$SCRIPT_DIR/setup-mock-repos.sh" > /dev/null
echo "  ✓ Mock repos ready"
echo ""

# Clean up
rm -f "$PROJECT_DIR/polyagent.db" 2>/dev/null || true
pkill -f "polyagent.*start" 2>/dev/null || true
sleep 1

# Start server + worker
echo "[2/5] Starting server + worker..."
cd "$PROJECT_DIR"
CLAUDE_CODE_USE_BEDROCK=1 node packages/cli/dist/index.js start --config test/config.mock.yaml &
AGENT_PID=$!
sleep 5

if ! kill -0 $AGENT_PID 2>/dev/null; then
  echo "  ✗ Failed to start"
  exit 1
fi
echo "  ✓ Running (PID: $AGENT_PID)"
echo ""

# Enqueue a job
echo "[3/5] Enqueueing test job..."
RESPONSE=$(curl -s -X POST http://127.0.0.1:3001/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "ticketId": "MOCK-001",
    "ticketUrl": "https://linear.app/test/MOCK-001",
    "ticketTitle": "Add health endpoint",
    "ticketDescription": "Add a GET /health endpoint to backend that returns { status: \"ok\" }"
  }')

JOB_ID=$(echo "$RESPONSE" | jq -r '.id')
echo "  ✓ Job created: $JOB_ID"
echo ""

# Wait for job (will fail on PR creation but that's expected)
echo "[4/5] Waiting for Claude Code to complete..."
for i in {1..60}; do
  JOB=$(curl -s "http://127.0.0.1:3001/jobs/$JOB_ID")
  STATUS=$(echo "$JOB" | jq -r '.status')

  if [ "$STATUS" = "success" ] || [ "$STATUS" = "failed" ]; then
    ERROR=$(echo "$JOB" | jq -r '.error // empty')
    if [ -z "$ERROR" ]; then
      echo "  ✓ Job completed!"
    elif [[ "$ERROR" == *"Failed to create PRs"* ]]; then
      echo "  ✓ Claude Code completed (PR creation skipped - expected for mock)"
    else
      echo "  ✗ Job failed: $ERROR"
    fi
    break
  fi
  echo "  ... status: $STATUS (attempt $i/60)"
  sleep 2
done
echo ""

# Check results
echo "[5/5] Checking changes..."
cd "$PROJECT_DIR/test/mock-repos/backend"
if ! git diff --quiet HEAD 2>/dev/null; then
  echo "  ✓ Backend modified:"
  git diff --stat
  echo ""
  git diff
else
  echo "  ✗ No changes in backend"
fi

# Cleanup
echo ""
echo "Cleaning up..."
kill $AGENT_PID 2>/dev/null || true

echo ""
echo "=============================================="
echo "Mock Test Complete!"
echo "=============================================="
