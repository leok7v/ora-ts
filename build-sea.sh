#!/bin/bash
set -e

echo "Building TypeScript..."
npm run build

echo "Creating SEA Blob..."
node --experimental-sea-config sea-config.json

echo "Creating macOS binary (orca-macos)..."
cp $(command -v node) orca-macos
npx postject orca-macos NODE_SEA_BLOB sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2 --macho-segment-name NODE_SEA

echo "--------------------------------------------------------"
echo "✅ macOS binary built as ./orca-macos"
echo ""
echo "To build for Linux (orca-linux) or Windows (orca.exe),"
echo "download the target OS node binary and run postject manually:"
echo ""
echo "Linux:"
echo "cp /path/to/linux/node orca-linux"
echo "npx postject orca-linux NODE_SEA_BLOB sea-prep.blob \\"
echo "  --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"
echo ""
echo "Windows:"
echo "cp /path/to/windows/node.exe orca.exe"
echo "npx postject orca.exe NODE_SEA_BLOB sea-prep.blob \\"
echo "  --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"
echo "--------------------------------------------------------"
