#!/bin/bash

# Test Solana Red Packet Program
# Usage: ./test.sh

set -e

echo "🧪 Testing Solana Red Packet Program..."

# Check if program ID is set
if [ -z "$SOLANA_RED_PACKET_PROGRAM_ID" ]; then
    echo "❌ Error: SOLANA_RED_PACKET_PROGRAM_ID not set"
    echo "   Please set it: export SOLANA_RED_PACKET_PROGRAM_ID=<your-program-id>"
    exit 1
fi

PROGRAM_ID="$SOLANA_RED_PACKET_PROGRAM_ID"
echo "📋 Using Program ID: $PROGRAM_ID"

# Set cluster to testnet
solana config set --url https://api.testnet.solana.com

# Get test keypair
KEYPAIR_PATH="$HOME/.config/solana/id.json"
if [ ! -f "$KEYPAIR_PATH" ]; then
    echo "❌ Error: Keypair not found at $KEYPAIR_PATH"
    exit 1
fi

# Check balance
BALANCE=$(solana balance | awk '{print $1}')
echo "💰 Current balance: $BALANCE SOL"

if (( $(echo "$BALANCE < 1.0" | bc -l) )); then
    echo "⚠️  Warning: Low balance. Requesting airdrop..."
    solana airdrop 1
    sleep 5
fi

echo ""
echo "✅ Basic checks passed!"
echo ""
echo "📝 To test the program, you can use the Solana web3.js library:"
echo "   1. Create a red packet"
echo "   2. Claim the red packet"
echo "   3. Refund expired red packet"
echo ""
echo "See README.md for detailed usage examples."
