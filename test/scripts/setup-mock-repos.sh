#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOCK_REPOS_DIR="$SCRIPT_DIR/../mock-repos"

echo "Setting up mock repos in $MOCK_REPOS_DIR"

# Clean up existing mock repos
rm -rf "$MOCK_REPOS_DIR/backend" "$MOCK_REPOS_DIR/frontend" "$MOCK_REPOS_DIR/shared"

# ============================================================================
# Backend repo
# ============================================================================
echo "Creating backend repo..."
mkdir -p "$MOCK_REPOS_DIR/backend/src"
cd "$MOCK_REPOS_DIR/backend"
git init

cat > package.json << 'EOF'
{
  "name": "mock-backend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/index.js",
    "test": "echo 'No tests yet'"
  },
  "dependencies": {
    "express": "^4.18.0"
  }
}
EOF

cat > src/index.js << 'EOF'
import express from 'express'

const app = express()
const port = process.env.PORT || 3000

app.get('/', (req, res) => {
  res.json({ message: 'Hello from backend!' })
})

app.get('/api/users', (req, res) => {
  res.json([
    { id: 1, name: 'Alice' },
    { id: 2, name: 'Bob' }
  ])
})

app.listen(port, () => {
  console.log(`Backend running on port ${port}`)
})
EOF

cat > README.md << 'EOF'
# Mock Backend

A simple Express.js backend for testing Polyagent.

## API Endpoints

- `GET /` - Health check
- `GET /api/users` - List users
EOF

git add -A
git commit -m "Initial commit"

# ============================================================================
# Frontend repo
# ============================================================================
echo "Creating frontend repo..."
mkdir -p "$MOCK_REPOS_DIR/frontend/src"
cd "$MOCK_REPOS_DIR/frontend"
git init

cat > package.json << 'EOF'
{
  "name": "mock-frontend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "echo 'Dev server would start here'",
    "build": "echo 'Build would run here'",
    "test": "echo 'No tests yet'"
  },
  "dependencies": {
    "react": "^18.0.0",
    "react-dom": "^18.0.0"
  }
}
EOF

cat > src/App.jsx << 'EOF'
import React, { useState, useEffect } from 'react'

function App() {
  const [users, setUsers] = useState([])

  useEffect(() => {
    fetch('/api/users')
      .then(res => res.json())
      .then(data => setUsers(data))
  }, [])

  return (
    <div>
      <h1>Mock Frontend</h1>
      <h2>Users</h2>
      <ul>
        {users.map(user => (
          <li key={user.id}>{user.name}</li>
        ))}
      </ul>
    </div>
  )
}

export default App
EOF

cat > README.md << 'EOF'
# Mock Frontend

A simple React frontend for testing Polyagent.

## Features

- Displays list of users from backend API
EOF

git add -A
git commit -m "Initial commit"

# ============================================================================
# Shared repo
# ============================================================================
echo "Creating shared repo..."
mkdir -p "$MOCK_REPOS_DIR/shared/src"
cd "$MOCK_REPOS_DIR/shared"
git init

cat > package.json << 'EOF'
{
  "name": "mock-shared",
  "version": "1.0.0",
  "type": "module",
  "main": "src/index.js",
  "scripts": {
    "test": "echo 'No tests yet'"
  }
}
EOF

cat > src/index.js << 'EOF'
// Shared types and utilities

export const USER_ROLES = {
  ADMIN: 'admin',
  USER: 'user',
  GUEST: 'guest'
}

export function formatUserName(user) {
  return `${user.name} (${user.id})`
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}
EOF

cat > src/types.js << 'EOF'
// Type definitions (JSDoc style)

/**
 * @typedef {Object} User
 * @property {number} id
 * @property {string} name
 * @property {string} email
 * @property {string} role
 */

/**
 * @typedef {Object} ApiResponse
 * @property {boolean} success
 * @property {any} data
 * @property {string} [error]
 */
EOF

cat > README.md << 'EOF'
# Mock Shared

Shared types and utilities for testing Polyagent.

## Exports

- `USER_ROLES` - Role constants
- `formatUserName()` - Format user display name
- `validateEmail()` - Email validation
EOF

git add -A
git commit -m "Initial commit"

echo ""
echo "Mock repos created successfully!"
echo ""
echo "Repos:"
echo "  - $MOCK_REPOS_DIR/backend"
echo "  - $MOCK_REPOS_DIR/frontend"
echo "  - $MOCK_REPOS_DIR/shared"
