#!/bin/bash
# Script to start PostgreSQL database with Docker

echo "🐘 Starting PostgreSQL database..."

# Check if container already exists
if docker ps -a | grep -q prpht-db; then
  echo "📦 Container exists, starting it..."
  docker start prpht-db
else
  echo "📦 Creating new container..."
  docker run -d \
    --name prpht-db \
    -e POSTGRES_USER=prpht_user \
    -e POSTGRES_PASSWORD=prpht_password \
    -e POSTGRES_DB=prpht_dev \
    -p 5432:5432 \
    postgres:15
fi

echo "⏳ Waiting for database to be ready..."
sleep 3

# Verify it's running
if docker ps | grep -q prpht-db; then
  echo "✅ Database is running!"
  echo ""
  echo "Next steps:"
  echo "1. Run: cd prpht-app && npm run db:push"
  echo "2. Run: npm run db:seed"
  echo "3. Create admin account using the API endpoint"
else
  echo "❌ Failed to start database. Check Docker logs:"
  echo "   docker logs prpht-db"
fi

