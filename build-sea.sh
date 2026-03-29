#!/bin/bash
set -e

# O.R.C.A. Local Build Script
# This script mimics the CI/CD logic locally.

echo "🐋 Building ORCA locally..."

# Marketing: YY.MM.DD
MARKETING=$(date +'%y.%m.%d')
# Build: YYMMDD.HHMM
BUILD=$(date +'%y%m%d.%H%M')

echo "📦 Version: $MARKETING ($BUILD)"

# Install deps if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Clean previous builds
rm -rf dist sea-prep.blob orca-macos orca-linux orca.exe

# Build and Bundle
echo "Building TypeScript and Bundling..."
npm run build

# SEA Blob
echo "Creating SEA Blob..."
node --experimental-sea-config sea-config.json

# Identify OS
OS="$(uname -s)"
case "${OS}" in
    Linux*)     FILE=orca-linux;;
    Darwin*)    FILE=orca-macos;;
    *)          FILE=orca-unknown;;
esac

echo "Injecting Blob into $FILE..."
cp $(command -v node) $FILE

if [ "$OS" = "Darwin" ]; then
  npx postject $FILE NODE_SEA_BLOB sea-prep.blob \
    --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2 \
    --macho-segment-name NODE_SEA
else
  npx postject $FILE NODE_SEA_BLOB sea-prep.blob \
    --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
fi

chmod +x $FILE

echo "--------------------------------------------------------"
echo "✅ Build complete: ./$FILE"
echo "You can now run: ./$FILE"
echo "--------------------------------------------------------"
