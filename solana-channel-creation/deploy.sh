#!/bin/bash

# Deploy Solana Channel Creation Program and update environment variables
# 部署 Solana 频道创建程序并更新环境变量
# Usage: ./deploy.sh [devnet|mainnet-beta]

set -e

NETWORK="${1:-devnet}"
ENV_FILE="../../server-rust/.env"
ROOT_ENV_FILE="../../.env"

echo "🚀 Deploying Solana Channel Creation Program to $NETWORK..."

# Check if solana CLI is installed
if ! command -v solana &> /dev/null; then
    echo "❌ Error: solana CLI not found. Please install it first."
    echo "   Visit: https://docs.solana.com/cli/install-solana-cli-tools"
    exit 1
fi

# Check if cargo is installed
if ! command -v cargo &> /dev/null; then
    echo "❌ Error: cargo not found. Please install Rust first."
    exit 1
fi

# Build the program
echo "📦 Building Solana Channel Creation Program..."
cd "$(dirname "$0")"
cargo build-sbf

# Check if build was successful
if [ ! -f "target/deploy/solana_channel_creation.so" ]; then
    echo "❌ Error: Build failed. Program file not found."
    exit 1
fi

echo "✅ Build successful!"

# Deploy the program
echo "🚀 Deploying to $NETWORK..."
DEPLOY_OUTPUT=$(solana program deploy target/deploy/solana_channel_creation.so \
    --url $NETWORK \
    --program-id target/deploy/solana_channel_creation-keypair.json 2>&1)

# Extract program ID from deploy output (macOS compatible)
PROGRAM_ID=$(echo "$DEPLOY_OUTPUT" | grep "Program Id:" | sed -E 's/.*Program Id: ([a-zA-Z0-9]{32,44}).*/\1/' || echo "")

if [ -z "$PROGRAM_ID" ]; then
    # Try alternative pattern
    PROGRAM_ID=$(echo "$DEPLOY_OUTPUT" | grep -oE 'Program Id: [a-zA-Z0-9]{32,44}' | sed -E 's/Program Id: //' || echo "")
fi

if [ -z "$PROGRAM_ID" ]; then
    echo "❌ Error: Could not extract Program ID from deploy output."
    echo "Deploy output:"
    echo "$DEPLOY_OUTPUT"
    exit 1
fi

echo "✅ Deployment successful!"
echo "📝 Program ID: $PROGRAM_ID"

# Update environment variables
echo "📝 Updating environment variables..."

# Function to update or add environment variable in .env file
update_env_file() {
    local file=$1
    local key=$2
    local value=$3
    
    if [ ! -f "$file" ]; then
        echo "Creating $file..."
        touch "$file"
    fi
    
    # Check if key exists
    if grep -q "^${key}=" "$file"; then
        # Update existing key
        if [[ "$OSTYPE" == "darwin"* ]]; then
            # macOS
            sed -i '' "s|^${key}=.*|${key}=${value}|" "$file"
        else
            # Linux
            sed -i "s|^${key}=.*|${key}=${value}|" "$file"
        fi
        echo "  ✅ Updated $key in $file"
    else
        # Add new key
        echo "${key}=${value}" >> "$file"
        echo "  ✅ Added $key to $file"
    fi
}

# Update server-rust/.env
if [ -f "$ENV_FILE" ]; then
    update_env_file "$ENV_FILE" "SOLANA_CHANNEL_CREATION_PROGRAM_ID" "$PROGRAM_ID"
else
    echo "⚠️  Warning: $ENV_FILE not found, creating it..."
    mkdir -p "$(dirname "$ENV_FILE")"
    echo "SOLANA_CHANNEL_CREATION_PROGRAM_ID=$PROGRAM_ID" > "$ENV_FILE"
    echo "  ✅ Created $ENV_FILE"
fi

# Update root .env if it exists
if [ -f "$ROOT_ENV_FILE" ]; then
    update_env_file "$ROOT_ENV_FILE" "SOLANA_CHANNEL_CREATION_PROGRAM_ID" "$PROGRAM_ID"
fi

echo ""
echo "✅ Deployment and environment variable update completed!"
echo ""
echo "📋 Summary:"
echo "   Network: $NETWORK"
echo "   Program ID: $PROGRAM_ID"
echo "   Environment file updated: $ENV_FILE"
echo ""
echo "⚠️  Next steps:"
echo "   1. Restart the backend server to load the new environment variable"
echo "   2. Verify the program ID is correct: solana program show $PROGRAM_ID --url $NETWORK"
echo ""
