#!/bin/bash

# Deploy Solana Red Packet Program to Testnet
# Usage: ./deploy.sh

set -e

echo "🚀 Deploying Solana Red Packet Program..."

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

# Check Cargo version (need >= 1.85 for edition2024 support)
CARGO_VERSION=$(cargo --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
CARGO_MAJOR=$(echo $CARGO_VERSION | cut -d. -f1)
CARGO_MINOR=$(echo $CARGO_VERSION | cut -d. -f2)

if [ "$CARGO_MAJOR" -lt 1 ] || ([ "$CARGO_MAJOR" -eq 1 ] && [ "$CARGO_MINOR" -lt 85 ]); then
    echo "⚠️  Warning: Cargo version $CARGO_VERSION may be too old."
    echo "   Some dependencies require Cargo >= 1.85"
    echo "   Try updating: rustup update stable"
    echo "   Or see BUILD_FIX.md for more solutions"
    echo ""
    read -p "Continue anyway? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

# Load environment variables from root .env file first
ENV_FILE=""
if [ -f "../../.env" ]; then
    ENV_FILE="../../.env"
elif [ -f "../.env" ]; then
    ENV_FILE="../.env"
elif [ -f ".env" ]; then
    ENV_FILE=".env"
fi

if [ -n "$ENV_FILE" ]; then
    echo "📝 Loading environment variables from $ENV_FILE"
    # Load each line as export
    while IFS= read -r line || [ -n "$line" ]; do
        [[ "$line" =~ ^[[:space:]]*# ]] && continue
        [[ -z "$line" ]] && continue
        # Handle key=value format
        if [[ "$line" =~ ^([^=]+)=(.*)$ ]]; then
            key="${BASH_REMATCH[1]}"
            value="${BASH_REMATCH[2]}"
            # Remove surrounding quotes
            value=$(echo "$value" | sed "s/^['\"]//; s/['\"]$//")
            export "$key=$value"
        fi
    done < "$ENV_FILE"
fi

# Set RPC URL from env or default to devnet
if [ -n "$SOL_RPC" ]; then
    RPC_URL="$SOL_RPC"
elif [ -n "$SOLANA_RPC_URL" ]; then
    RPC_URL="$SOLANA_RPC_URL"
else
    RPC_URL="https://api.devnet.solana.com"
fi

# Convert wss:// to https:// for Solana CLI
if [[ "$RPC_URL" =~ ^wss:// ]]; then
    RPC_URL=$(echo "$RPC_URL" | sed 's|^wss://|https://|')
fi

# Check if RPC URL contains chainId parameter and adjust for devnet if needed
if [[ "$RPC_URL" =~ chainId=101 ]]; then
    echo "⚠️  Warning: RPC URL contains chainId=101 (mainnet). For devnet, use chainId=103"
    echo "   Current RPC: $RPC_URL"
fi

echo "📡 Setting RPC URL: $RPC_URL"
solana config set --url "$RPC_URL"

PROGRAM_KEYPAIR="./keypair.json"
if [ -n "$SOLANA_PROGRAM_PRIVATE_KEY" ]; then
    # Remove surrounding quotes
    KEY_VALUE=$(echo "$SOLANA_PROGRAM_PRIVATE_KEY" | sed "s/^['\"]//; s/['\"]$//")
    if [[ "$KEY_VALUE" =~ ^\[.*\]$ ]]; then
        echo "$KEY_VALUE" > "$PROGRAM_KEYPAIR"
    else
        if command -v node &> /dev/null; then
            node -e "const bs58 = require('bs58'); const decoded = bs58.decode('$KEY_VALUE'); console.log(JSON.stringify(Array.from(decoded)));" > "$PROGRAM_KEYPAIR" || {
                echo "❌ Error: Failed to decode base58 key"
                exit 1
            }
        else
            echo "❌ Error: Node.js required for base58 decode"
            exit 1
        fi
    fi
    chmod 600 "$PROGRAM_KEYPAIR"
elif [ ! -f "$PROGRAM_KEYPAIR" ]; then
    echo "❌ Error: Set SOLANA_PROGRAM_PRIVATE_KEY in .env"
    exit 1
fi

# Use SOLANA_PROGRAM_PRIVATE_KEY as deployer if no separate deployer key is set
if [ -n "$SOLANA_DEPLOYER_PRIVATE_KEY" ]; then
    TEMP_DEPLOYER_KEYPAIR=$(mktemp)
    KEY_VALUE=$(echo "$SOLANA_DEPLOYER_PRIVATE_KEY" | sed "s/^['\"]//; s/['\"]$//")
    if [[ "$KEY_VALUE" =~ ^\[.*\]$ ]]; then
        echo "$KEY_VALUE" > "$TEMP_DEPLOYER_KEYPAIR"
    else
        node -e "const bs58 = require('bs58'); const decoded = bs58.decode('$KEY_VALUE'); console.log(JSON.stringify(Array.from(decoded)));" > "$TEMP_DEPLOYER_KEYPAIR"
    fi
    chmod 600 "$TEMP_DEPLOYER_KEYPAIR"
    DEPLOYER_KEYPAIR="$TEMP_DEPLOYER_KEYPAIR"
    CLEANUP_DEPLOYER=true
elif [ -n "$SOLANA_PROGRAM_PRIVATE_KEY" ]; then
    # Use program keypair as deployer
    DEPLOYER_KEYPAIR="$PROGRAM_KEYPAIR"
elif [ -f "$HOME/.config/solana/id.json" ]; then
    DEPLOYER_KEYPAIR="$HOME/.config/solana/id.json"
else
    echo "❌ Error: No deployer keypair found"
    exit 1
fi

# Check balance
echo "💰 Checking balance..."
BALANCE=$(solana balance --keypair "$DEPLOYER_KEYPAIR" | awk '{print $1}')
echo "   Current balance: $BALANCE SOL"

# Build the program
echo "🔨 Building program..."
cargo build-sbf

# Deploy the program
echo "📦 Deploying program..."
PROGRAM_PATH="./target/deploy/solana_red_packet.so"
if [ ! -f "$PROGRAM_PATH" ]; then
    echo "❌ Error: Program binary not found at $PROGRAM_PATH"
    echo "   Please build the program first: cargo build-sbf"
    exit 1
fi

# Check if program address is already used
PROGRAM_ADDRESS=$(solana address -k "$PROGRAM_KEYPAIR" 2>/dev/null)
USE_PROGRAM_ID=true

if [ -n "$PROGRAM_ADDRESS" ]; then
    ACCOUNT_INFO=$(solana account "$PROGRAM_ADDRESS" 2>&1)
    if echo "$ACCOUNT_INFO" | grep -q "Executable: false" && ! echo "$ACCOUNT_INFO" | grep -q "AccountNotFound"; then
        echo "⚠️  Warning: $PROGRAM_ADDRESS is already a regular account"
        echo "   Cannot use as program address. Deploying without --program-id (auto-generate)..."
        USE_PROGRAM_ID=false
    fi
fi

if [ "$USE_PROGRAM_ID" = true ]; then
    DEPLOY_OUTPUT=$(solana program deploy "$PROGRAM_PATH" \
        --program-id "$PROGRAM_KEYPAIR" \
        --keypair "$DEPLOYER_KEYPAIR" \
        2>&1)
else
    DEPLOY_OUTPUT=$(solana program deploy "$PROGRAM_PATH" \
        --keypair "$DEPLOYER_KEYPAIR" \
        2>&1)
fi
PROGRAM_ID=$(echo "$DEPLOY_OUTPUT" | grep -oP 'Program Id: \K[^\s]+' || echo "")

if [ -z "$PROGRAM_ID" ]; then
    PROGRAM_ID=$(solana address -k "$PROGRAM_KEYPAIR" 2>/dev/null || echo "")
fi

# Check if deployed program ID matches expected address
if [ -n "$PROGRAM_ADDRESS" ] && [ "$PROGRAM_ID" != "$PROGRAM_ADDRESS" ]; then
    echo "⚠️  Note: Deployed to $PROGRAM_ID (expected $PROGRAM_ADDRESS was unavailable)"
fi

# Set upgrade authority to program keypair if it exists and is different from deployer
if [ -n "$PROGRAM_ID" ] && [ -f "$PROGRAM_KEYPAIR" ]; then
    CURRENT_AUTHORITY=$(solana program show "$PROGRAM_ID" 2>/dev/null | grep "Authority:" | awk '{print $2}')
    PROGRAM_AUTHORITY=$(solana address -k "$PROGRAM_KEYPAIR" 2>/dev/null)
    if [ -n "$PROGRAM_AUTHORITY" ] && [ "$CURRENT_AUTHORITY" != "$PROGRAM_AUTHORITY" ]; then
        echo "🔐 Setting upgrade authority to $PROGRAM_AUTHORITY..."
        solana program set-upgrade-authority "$PROGRAM_ID" \
            --new-upgrade-authority "$PROGRAM_KEYPAIR" \
            --keypair "$DEPLOYER_KEYPAIR" \
            2>&1 | grep -v "^$" || echo "   ✅ Upgrade authority set to $PROGRAM_AUTHORITY"
    fi
fi

# Cleanup temporary deployer keypair if created
if [ "$CLEANUP_DEPLOYER" = true ]; then
    rm -f "$TEMP_DEPLOYER_KEYPAIR"
fi

if [ -z "$PROGRAM_ID" ]; then
    echo "⚠️  Warning: Could not extract program ID. Please check the deployment output:"
    echo "$DEPLOY_OUTPUT"
    echo ""
    echo "You can get the program ID by running: solana address -k $PROGRAM_KEYPAIR"
else
    echo "✅ Program deployed successfully!"
    echo "   Program ID: $PROGRAM_ID"
    echo ""
    
    # Detect network from RPC URL
    NETWORK=""
    CHAIN_ID=""
    if [[ "$RPC_URL" =~ devnet ]]; then
        NETWORK="devnet"
        CHAIN_ID="103"
    elif [[ "$RPC_URL" =~ testnet ]]; then
        NETWORK="testnet"
        CHAIN_ID="102"
    elif [[ "$RPC_URL" =~ mainnet ]]; then
        NETWORK="mainnet"
        CHAIN_ID="101"
    fi
    
    echo "🌐 Detected network: $NETWORK (Chain ID: $CHAIN_ID)"
    
    # Update environment variables in root .env file
    ROOT_ENV_FILE=""
    if [ -f "../../.env" ]; then
        ROOT_ENV_FILE="../../.env"
    elif [ -f "../.env" ]; then
        ROOT_ENV_FILE="../.env"
    fi
    
    # Function to update or add env variable
    update_env_var() {
        local env_file="$1"
        local var_name="$2"
        local var_value="$3"
        
        if [ -z "$env_file" ] || [ ! -f "$env_file" ]; then
            return
        fi
        
        if grep -q "^${var_name}=" "$env_file"; then
            # Update existing variable
            [[ "$OSTYPE" == "darwin"* ]] && sed -i '' "s|^${var_name}=.*|${var_name}=${var_value}|" "$env_file" || sed -i "s|^${var_name}=.*|${var_name}=${var_value}|" "$env_file"
            echo "   ✅ Updated $var_name in $env_file"
        else
            # Add new variable
            echo "" >> "$env_file"
            echo "${var_name}=${var_value}" >> "$env_file"
            echo "   ✅ Added $var_name to $env_file"
        fi
    }
    
    # Update SOLANA_RED_PACKET_PROGRAM_ID (always update)
    if [ -n "$ENV_FILE" ]; then
        update_env_var "$ENV_FILE" "SOLANA_RED_PACKET_PROGRAM_ID" "$PROGRAM_ID"
    fi
    if [ -n "$ROOT_ENV_FILE" ]; then
        update_env_var "$ROOT_ENV_FILE" "SOLANA_RED_PACKET_PROGRAM_ID" "$PROGRAM_ID"
    fi
    
    # Update recipient address for DEVNET (Chain ID 103)
    if [ "$CHAIN_ID" = "103" ]; then
        echo "📝 Updating DEVNET recipient address..."
        if [ -n "$ROOT_ENV_FILE" ]; then
            # Update SOL_RECIPIENT_ADDRESS (preferred) or SOLANA_RECIPIENT_ADDRESS
            if grep -q "^SOL_RECIPIENT_ADDRESS=" "$ROOT_ENV_FILE"; then
                update_env_var "$ROOT_ENV_FILE" "SOL_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            elif grep -q "^SOLANA_RECIPIENT_ADDRESS=" "$ROOT_ENV_FILE"; then
                update_env_var "$ROOT_ENV_FILE" "SOLANA_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            else
                # Add SOL_RECIPIENT_ADDRESS (preferred for Solana)
                update_env_var "$ROOT_ENV_FILE" "SOL_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            fi
        fi
    fi
    
    # Also update for testnet (Chain ID 102) and mainnet (Chain ID 101)
    if [ "$CHAIN_ID" = "102" ] || [ "$CHAIN_ID" = "101" ]; then
        echo "📝 Updating $NETWORK recipient address..."
        if [ -n "$ROOT_ENV_FILE" ]; then
            if grep -q "^SOL_RECIPIENT_ADDRESS=" "$ROOT_ENV_FILE"; then
                update_env_var "$ROOT_ENV_FILE" "SOL_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            elif grep -q "^SOLANA_RECIPIENT_ADDRESS=" "$ROOT_ENV_FILE"; then
                update_env_var "$ROOT_ENV_FILE" "SOLANA_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            else
                update_env_var "$ROOT_ENV_FILE" "SOL_RECIPIENT_ADDRESS" "$PROGRAM_ID"
            fi
        fi
    fi
    
    echo ""
    echo "📋 Environment variables updated:"
    echo "   - SOLANA_RED_PACKET_PROGRAM_ID=$PROGRAM_ID"
    if [ "$CHAIN_ID" = "103" ]; then
        echo "   - SOL_RECIPIENT_ADDRESS=$PROGRAM_ID (DEVNET)"
    elif [ "$CHAIN_ID" = "102" ]; then
        echo "   - SOL_RECIPIENT_ADDRESS=$PROGRAM_ID (TESTNET)"
    elif [ "$CHAIN_ID" = "101" ]; then
        echo "   - SOL_RECIPIENT_ADDRESS=$PROGRAM_ID (MAINNET)"
    fi
fi

echo ""
echo "🎉 Deployment complete!"
echo ""
echo "⚠️  如果遇到构建错误（rustc 版本问题），请："
echo "   1. 运行修复脚本: ./fix-build.sh"
echo "   2. 或查看手动更新指南: cat MANUAL_UPDATE.md"
echo "   3. 更新 Solana 工具链后重新运行此脚本"
