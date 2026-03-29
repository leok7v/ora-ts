#!/bin/bash
set -e

echo "🐋 Building ORCA Tauri App locally..."

# Versioning
MARKETING=$(date +'%y.%m.%d')
echo "📦 Version: $MARKETING"

# Navigate to tauri-app
cd tauri-app

# Install frontend deps if needed
if [ ! -d "node_modules" ]; then
  echo "Installing frontend dependencies..."
  npm install
fi

# Update versions
echo "Injecting versions..."
sed -i.bak "s/\"version\": \"[^\"]*\"/\"version\": \"$MARKETING\"/" package.json
sed -i.bak "s/\"version\": \"[^\"]*\"/\"version\": \"$MARKETING\"/" src-tauri/tauri.conf.json

# Build
echo "Starting Tauri build..."
npm run tauri build

echo "--------------------------------------------------------"
echo "✅ Tauri build complete!"
echo "Find your installers in: tauri-app/src-tauri/target/release/bundle/"
echo "--------------------------------------------------------"
