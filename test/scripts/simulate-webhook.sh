#!/bin/bash
set -e

# Simulate a Linear webhook to the local server

SERVER_URL="${POLYAGENT_URL:-http://127.0.0.1:3001}"
WEBHOOK_SECRET="${LINEAR_WEBHOOK_SECRET:-test-webhook-secret}"

# Default ticket data
TICKET_ID="${1:-TEST-001}"
TICKET_TITLE="${2:-Add user authentication}"
TICKET_DESCRIPTION="${3:-Implement user login and registration functionality across the stack}"

# Create the payload
PAYLOAD=$(cat << EOF
{
  "action": "update",
  "type": "Issue",
  "data": {
    "id": "$TICKET_ID",
    "title": "$TICKET_TITLE",
    "description": "$TICKET_DESCRIPTION",
    "url": "https://linear.app/test/issue/$TICKET_ID",
    "state": {
      "name": "In Progress",
      "type": "started"
    },
    "labels": [
      { "name": "polyagent" }
    ],
    "assignee": {
      "id": "user-123",
      "name": "Test User"
    }
  }
}
EOF
)

# Calculate signature
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | cut -d' ' -f2)

echo "Sending webhook to $SERVER_URL/webhooks/linear"
echo "Ticket: $TICKET_ID - $TICKET_TITLE"
echo ""

# Send the request
RESPONSE=$(curl -s -w "\n%{http_code}" \
  -X POST "$SERVER_URL/webhooks/linear" \
  -H "Content-Type: application/json" \
  -H "linear-signature: $SIGNATURE" \
  -d "$PAYLOAD")

HTTP_CODE=$(echo "$RESPONSE" | tail -n1)
BODY=$(echo "$RESPONSE" | sed '$d')

echo "Response ($HTTP_CODE):"
echo "$BODY" | jq . 2>/dev/null || echo "$BODY"
