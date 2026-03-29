#!/bin/bash
set -e

# O.R.C.A. Out-of-tree Build Script
echo "🐋 Building ORCA..."

# Marketing: YY.MM.DD
MARKETING=$(date +'%y.%m.%d')
# Build: YYMMDD.HHMM
BUILD=$(date +'%y%m%d.%H%M')

echo "📦 Version: $MARKETING ($BUILD)"

# Create build directory
mkdir -p build

# Install deps if needed
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Build and Bundle
echo "Building TypeScript and Bundling..."
npm run build

# SEA Blob (config points to dist/orca-bundle.js)
echo "Creating SEA Blob..."
node --experimental-sea-config sea-config.json
mv sea-prep.blob build/

# Identify OS
OS="$(uname -s)"
case "${OS}" in
    Linux*)     FILE=orca-linux;;
    Darwin*)    FILE=orca-macos;;
    *)          FILE=orca-unknown;;
esac

echo "Injecting Blob into build/$FILE..."
cp $(command -v node) "build/$FILE"

if [ "$OS" = "Darwin" ]; then
  npx postject "build/$FILE" NODE_SEA_BLOB build/sea-prep.blob \
    --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2 \
    --macho-segment-name NODE_SEA
else
  npx postject "build/$FILE" NODE_SEA_BLOB build/sea-prep.blob \
    --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2
fi

chmod +x "build/$FILE"

echo "--------------------------------------------------------"
echo "✅ Build complete: ./build/$FILE"
echo "--------------------------------------------------------"
