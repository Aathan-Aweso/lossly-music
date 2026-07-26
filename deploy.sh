#!/bin/bash
# Build and run the app directly on a host (no Docker).
# Expects JWT_SECRET, SESSION_SECRET, MONGODB_URI and CLIENT_URL in the
# environment; it will not invent them.

set -euo pipefail

echo "🚀 Starting deployment process..."

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

# Fail early and by name rather than booting with placeholder secrets.
missing=()
for var in JWT_SECRET SESSION_SECRET MONGODB_URI; do
  if [ -z "${!var:-}" ]; then missing+=("$var"); fi
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "❌ Missing required environment variable(s): ${missing[*]}"
  echo "   Generate a secret with:"
  echo "   node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
  exit 1
fi

echo "📦 Building client..."
cd client
npm ci
CI=false npm run build
cd "$REPO_ROOT"

# Server dependencies live in the root package.json, not server/.
echo "📦 Installing server dependencies..."
npm ci --omit=dev

echo "🔧 Writing production environment file..."
cat > .env << EOL
PORT=${PORT:-5001}
HOST=${HOST:-0.0.0.0}
NODE_ENV=production
MONGODB_URI=${MONGODB_URI}
JWT_SECRET=${JWT_SECRET}
SESSION_SECRET=${SESSION_SECRET}
CLIENT_URL=${CLIENT_URL:-http://localhost:5001}
MAX_FILE_SIZE=${MAX_FILE_SIZE:-100000000}
UPLOAD_DIR=${UPLOAD_DIR:-uploads}
EOL
chmod 600 .env

mkdir -p "${UPLOAD_DIR:-uploads}/songs" "${UPLOAD_DIR:-uploads}/covers"

echo "✅ Build complete. Starting server..."
npm start
