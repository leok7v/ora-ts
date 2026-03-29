#!/bin/bash
set -e

echo "🐋 Building ORCA Tauri App locally..."

# Versioning: Convert YY.MM.DD to SemVer (X.Y.Z)
# Tauri requires SemVer. We strip leading zeros from month and day.
RAW_MARKETING=$(date +'%y.%m.%d')
SEMVER_VERSION=$(echo $RAW_MARKETING | awk -F. '{printf "%d.%d.%d", $1, $2, $3}')

echo "📦 Marketing Version: $RAW_MARKETING"
echo "📦 SemVer Version: $SEMVER_VERSION"

# Navigate to tauri-app
cd tauri-app

# Install frontend deps if needed
if [ ! -d "node_modules" ]; then
  echo "Installing frontend dependencies..."
  npm install
fi

# Update versions in package.json and tauri.conf.json
echo "Injecting SemVer version into configs..."
# package.json
sed -i.bak "s/\"version\": \"[^\"]*\"/\"version\": \"$SEMVER_VERSION\"/" package.json
# tauri.conf.json
sed -i.bak "s/\"version\": \"[^\"]*\"/\"version\": \"$SEMVER_VERSION\"/" src-tauri/tauri.conf.json

# Build
echo "Starting Tauri build..."
npm run tauri build

echo "--------------------------------------------------------"
echo "✅ Tauri build complete!"
echo "Find your installers in: tauri-app/src-tauri/target/release/bundle/"
echo "--------------------------------------------------------"
