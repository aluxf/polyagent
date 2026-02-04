#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/../.."
TEST_DIR="$SCRIPT_DIR/.."

echo "=============================================="
echo "Polyagent E2E Test"
echo "=============================================="
echo ""

# Step 1: Setup mock repos
echo "[1/5] Setting up mock repos..."
bash "$SCRIPT_DIR/setup-mock-repos.sh"
echo ""

# Step 2: Start server in background
echo "[2/5] Starting Polyagent server..."
cd "$PROJECT_DIR"

# Kill any existing server
pkill -f "polyagent.*start" 2>/dev/null || true
sleep 1

# Start server with test config
node packages/cli/dist/index.js start --config test/config.test.yaml --server-only &
SERVER_PID=$!

# Wait for server to start
sleep 3

# Check if server is running
if ! curl -s http://127.0.0.1:3001/health > /dev/null; then
  echo "ERROR: Server failed to start"
  kill $SERVER_PID 2>/dev/null || true
  exit 1
fi

echo "Server started (PID: $SERVER_PID)"
echo ""

# Step 3: Enqueue a test job
echo "[3/5] Enqueueing test job..."
bash "$SCRIPT_DIR/manual-enqueue.sh" "E2E-TEST-001" "Add health check endpoint" "Add a /health endpoint to the backend that returns system status"
echo ""

# Step 4: Check job was created
echo "[4/5] Verifying job creation..."
sleep 2
bash "$SCRIPT_DIR/check-jobs.sh"
echo ""

# Step 5: Cleanup
echo "[5/5] Cleaning up..."
kill $SERVER_PID 2>/dev/null || true
echo "Server stopped"
echo ""

echo "=============================================="
echo "E2E Test Complete!"
echo "=============================================="
echo ""
echo "To run the full worker flow (with Claude Code):"
echo "  1. Set ANTHROPIC_API_KEY and GITHUB_TOKEN"
echo "  2. Run: node packages/cli/dist/index.js start --config test/config.test.yaml"
echo "  3. In another terminal: bash test/scripts/manual-enqueue.sh"
echo ""
