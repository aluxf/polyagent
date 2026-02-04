#!/bin/bash

SERVER_URL="${POLYAGENT_URL:-http://127.0.0.1:3001}"
STATUS="${1:-}"

if [ -n "$STATUS" ]; then
  URL="$SERVER_URL/jobs?status=$STATUS"
else
  URL="$SERVER_URL/jobs"
fi

echo "Fetching jobs from $URL"
echo ""

curl -s "$URL" | jq .
