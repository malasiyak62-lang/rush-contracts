#!/bin/bash

# Fix build issues by updating Solana toolchain
# Usage: ./fix-build.sh

set -e

echo "🔧 Fixing Solana build issues..."

# Check if solana-install exists
if command -v solana-install &> /dev/null; then
    echo "📦 Updating Solana toolchain..."
    solana-install update
elif [ -f "$HOME/.local/share/solana/install/active_release/bin/solana-install" ]; then
    echo "📦 Updating Solana toolchain..."
    "$HOME/.local/share/solana/install/active_release/bin/solana-install" update
else
    echo "⚠️  solana-install not found. Trying to reinstall Solana..."
    sh -c "$(curl -sSfL https://release.solana.com/stable/install)"
fi

# Reload PATH
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

echo "✅ Solana toolchain updated!"
echo "   Solana version: $(solana --version)"
echo "   Rust version: $(rustc --version)"

echo ""
echo "Now try building again:"
echo "   cargo build-sbf"
