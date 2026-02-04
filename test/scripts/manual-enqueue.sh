#!/bin/bash
set -e

# Manually enqueue a job via the API (bypasses webhook signature verification)

SERVER_URL="${POLYAGENT_URL:-http://127.0.0.1:3001}"

TICKET_ID="${1:-TEST-001}"
TICKET_TITLE="${2:-Add user authentication}"
TICKET_DESCRIPTION="${3:-Implement user login and registration functionality across the stack. This should include:
- Backend: Add /api/auth/login and /api/auth/register endpoints
- Frontend: Create login and registration forms
- Shared: Add user types and validation utilities}"

echo "Enqueueing job to $SERVER_URL/jobs"
echo "Ticket: $TICKET_ID - $TICKET_TITLE"
echo ""

RESPONSE=$(curl -s -w "\n%{http_code}" \
  -X POST "$SERVER_URL/jobs" \
  -H "Content-Type: application/json" \
  -d "{
    \"ticketId\": \"$TICKET_ID\",
    \"ticketUrl\": \"https://linear.app/test/issue/$TICKET_ID\",
    \"ticketTitle\": \"$TICKET_TITLE\",
    \"ticketDescription\": \"$TICKET_DESCRIPTION\"
  }")

HTTP_CODE=$(echo "$RESPONSE" | tail -n1)
BODY=$(echo "$RESPONSE" | sed '$d')

echo "Response ($HTTP_CODE):"
echo "$BODY" | jq . 2>/dev/null || echo "$BODY"
