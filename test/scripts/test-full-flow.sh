#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/../.."

echo "=============================================="
echo "Full Flow Test (Server + Worker)"
echo "=============================================="
echo ""

# Reset mock repos (only if they don't have a remote)
echo "[1/5] Resetting mock repos..."
BACKEND_DIR="$SCRIPT_DIR/../mock-repos/backend"
if [ -d "$BACKEND_DIR/.git" ]; then
  cd "$BACKEND_DIR"
  if git remote get-url origin >/dev/null 2>&1; then
    # Has remote - sync with GitHub
    echo "  Syncing with GitHub..."
    git fetch origin
    git checkout main
    git reset --hard origin/main
    git clean -fd
  else
    # No remote - recreate
    bash "$SCRIPT_DIR/setup-mock-repos.sh" > /dev/null
  fi
else
  # No repo - create
  bash "$SCRIPT_DIR/setup-mock-repos.sh" > /dev/null
fi
echo "  ✓ Mock repos ready"
echo ""

# Clean up old db and processes
rm -f "$PROJECT_DIR/polyagent.db" 2>/dev/null || true
pkill -f "polyagent.*start" 2>/dev/null || true
sleep 1

# Start server + worker
echo "[2/5] Starting server + worker..."
cd "$PROJECT_DIR"
CLAUDE_CODE_USE_BEDROCK=1 node packages/cli/dist/index.js start --config test/config.test.yaml &
AGENT_PID=$!
sleep 5

# Check if running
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
    "ticketId": "FLOW-001",
    "ticketUrl": "https://linear.app/test/FLOW-001",
    "ticketTitle": "Add version endpoint",
    "ticketDescription": "Add a GET /version endpoint to the backend that returns { version: \"1.0.0\", name: \"mock-backend\" }"
  }')

JOB_ID=$(echo "$RESPONSE" | jq -r '.id')
echo "  ✓ Job created: $JOB_ID"
echo ""

# Wait for job to complete
echo "[4/5] Waiting for job to complete..."
for i in {1..60}; do
  STATUS=$(curl -s "http://127.0.0.1:3001/jobs/$JOB_ID" | jq -r '.status')
  if [ "$STATUS" = "success" ]; then
    echo "  ✓ Job completed successfully!"
    break
  elif [ "$STATUS" = "failed" ]; then
    echo "  ✗ Job failed"
    curl -s "http://127.0.0.1:3001/jobs/$JOB_ID" | jq .
    break
  fi
  echo "  ... status: $STATUS (attempt $i/60)"
  sleep 5
done
echo ""

# Check results
echo "[5/5] Checking results..."
echo ""

cd "$PROJECT_DIR/test/mock-repos/backend"
if ! git diff --quiet HEAD 2>/dev/null; then
  echo "Backend changes:"
  git diff
else
  echo "No changes in backend"
fi
echo ""

# Cleanup
echo "Cleaning up..."
kill $AGENT_PID 2>/dev/null || true
echo ""

echo "=============================================="
echo "Test Complete!"
echo "=============================================="
