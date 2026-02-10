# Red Packet Smart Contracts

智能合约实现的红包功能，符合 X402 协议标准。

## 📋 功能特性

- ✅ 创建红包（资金存入合约）
- ✅ 领取红包（合约自动分配）
- ✅ 随机/平均分配
- ✅ 过期退款
- ✅ 完全去中心化

## 🚀 快速开始

### 1. 安装依赖

```bash
cd contracts
npm install
```

### 2. 配置环境变量

创建 `.env` 文件：

```bash
# 私钥（用于部署，不要提交到代码仓库）
PRIVATE_KEY=0x你的私钥

# RPC 端点
BSC_TESTNET_RPC_URL=https://data-seed-prebsc-1-s1.binance.org:8545
BSC_MAINNET_RPC_URL=https://bsc-dataseed1.binance.org
ETH_SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_KEY

# Block Explorer API Key (可选，用于验证合约)
BSCSCAN_API_KEY=your_bscscan_api_key
ETHERSCAN_API_KEY=your_etherscan_api_key
```

### 3. 编译合约

```bash
npm run compile
```

### 4. 部署合约

#### BSC 测试网

```bash
npm run deploy:bsc-testnet
```

#### BSC 主网

```bash
npm run deploy:bsc-mainnet
```

#### Ethereum Sepolia 测试网

```bash
npm run deploy:sepolia
```

### 5. 自动更新环境变量

**✅ 部署脚本会自动更新 .env 文件！**

部署成功后，脚本会自动：
- 查找并更新项目根目录或 `server-rust` 目录下的 `.env` 文件
- 如果 `.env` 文件不存在，会在项目根目录创建
- 自动更新或添加以下环境变量：
  - `RED_PACKET_CONTRACT_ADDRESS`（合约地址）
  - `RED_PACKET_CONTRACT_CHAIN_ID`（链 ID）

**无需手动配置！** 部署完成后，环境变量已自动更新。

如果自动更新失败，可以手动添加到 `.env` 文件：

```bash
# .env (后端)
RED_PACKET_CONTRACT_ADDRESS=0x...
RED_PACKET_CONTRACT_CHAIN_ID=97  # BSC Testnet
```

### 6. 验证合约（让 BscScan 显示函数名）

**重要：验证合约后，BscScan 会显示函数名（如 `claimRedPacket`）而不是函数选择器（如 `0x1a3c57e6`）**

#### 方法 1: 自动验证（推荐）

部署脚本会自动尝试验证合约。如果验证失败，可以手动验证：

#### 方法 2: 使用验证脚本

```bash
# BSC 测试网
npm run verify:bsc-testnet

# BSC 主网
npm run verify:bsc-mainnet
```

或者直接指定合约地址：

```bash
# 设置环境变量
export RED_PACKET_CONTRACT_ADDRESS=0x你的合约地址

# 运行验证
npx hardhat run scripts/verify.js --network bscTestnet
```

#### 方法 3: 使用 Hardhat 命令

```bash
npx hardhat verify --network bscTestnet <合约地址>
```

#### 获取 BscScan API Key

1. 访问 [BscScan](https://bscscan.com/) 或 [BscScan Testnet](https://testnet.bscscan.com/)
2. 注册/登录账户
3. 进入 [API Keys 页面](https://bscscan.com/myapikey)
4. 创建新的 API Key
5. 将 API Key 添加到 `.env` 文件：

```bash
BSCSCAN_API_KEY=你的API密钥
```

#### 验证后的效果

验证成功后，在 BscScan 上：
- ✅ 显示源代码
- ✅ 显示函数名（`claimRedPacket`）而不是函数选择器（`0x1a3c57e6`）
- ✅ 可以交互式调用合约函数
- ✅ 显示合约 ABI

## 📝 合约接口

### 创建红包

```solidity
function createRedPacket(
    string memory packetId,
    uint256 numRecipients,
    bool randomized,
    uint256 deadline
) external payable
```

### 领取红包

```solidity
function claimRedPacket(string memory packetId) external
```

### 查询红包信息

```solidity
function getRedPacket(string memory packetId) external view returns (RedPacketData memory)
```

### 检查是否已领取

```solidity
function hasClaimed(string memory packetId, address claimer) external view returns (bool)
```

## 🔐 安全注意事项

1. **私钥安全**
   - 永远不要提交 `.env` 文件到代码仓库
   - 使用环境变量或密钥管理服务
   - 考虑使用硬件钱包

2. **合约审计**
   - 部署到主网前，建议进行安全审计
   - 使用测试网充分测试

3. **Gas 优化**
   - 合约已启用优化器（runs: 200）
   - 考虑批量操作以减少 Gas 消耗

## 📚 相关文档

- [X402 协议文档](../docs/features/x402-standard-implementation.md)
- [红包领取实现说明](../docs/features/red-packet-claim-implementation.md)
