#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOCK_REPOS="$SCRIPT_DIR/../mock-repos"

echo "=============================================="
echo "Cross-Repo Test"
echo "=============================================="
echo ""

# Reset mock repos
echo "[1/3] Resetting mock repos..."
bash "$SCRIPT_DIR/setup-mock-repos.sh" > /dev/null
echo "  ✓ Mock repos ready"
echo ""

# Run Claude Code with cross-repo task
echo "[2/3] Running Claude Code (cross-repo task)..."
echo ""
echo "─────────────────────────────────────────────"
echo "Task: Add email field to users across repos"
echo "─────────────────────────────────────────────"
echo ""

cd "$MOCK_REPOS"

CLAUDE_CODE_USE_BEDROCK=1 claude --print \
  --dangerously-skip-permissions \
  --max-turns 30 \
  "You have access to three repositories:

- backend/: Node.js/Express API
- frontend/: React app
- shared/: Shared utilities

Task: Add email support to the user system:

1. In shared/src/types.js: Add 'email' to the User typedef
2. In shared/src/index.js: Add a validateEmail function
3. In backend/src/index.js: Add email field to the users array
4. In frontend/src/App.jsx: Display user emails in the list

Keep changes minimal and focused."

echo ""
echo "─────────────────────────────────────────────"
echo "[3/3] Checking changes..."
echo "─────────────────────────────────────────────"

for repo in backend frontend shared; do
  cd "$MOCK_REPOS/$repo"
  if ! git diff --quiet HEAD 2>/dev/null; then
    echo ""
    echo "=== $repo ==="
    git diff --stat
    echo ""
    git diff
  fi
done

echo ""
echo "=============================================="
echo "Test Complete!"
echo "=============================================="
