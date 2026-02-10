# 自动环境变量更新说明

## 功能概述

部署脚本会自动将合约地址和相关配置更新到根目录 `.env` 文件中，前后端都会自动读取这些配置。

## 工作流程

```
部署合约 → 自动更新根目录 .env → 前后端自动读取
```

### 1. 部署合约

运行部署命令：
```bash
cd contracts
npm run deploy:channel-creation:bsc-testnet
```

### 2. 自动更新 .env

部署脚本会自动更新根目录 `.env` 文件，添加：

```bash
# BSC Channel Creation Contract Configuration
BSC_CHANNEL_CREATION_CONTRACT_ADDRESS=0x...
BSC_BURN_ADDRESS=0x...
BSC_DEVELOPER_ADDRESS=0x...
BSC_BUILDER_ADDRESS=0x...

# Chain-specific configuration for chain 97
BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_97=0x...
# 注意：钱包地址（BURN、DEVELOPER、BUILDER、TOKEN）测试网与主网共用
```

### 3. 前后端读取

#### 后端（Rust）

后端在启动时自动从根目录 `.env` 读取：

```rust
// server-rust/src/main.rs
// 自动加载根目录 .env 文件
dotenv::from_path("../.env");

// server-rust/src/handlers/config.rs
// 读取环境变量
let contract_address = std::env::var("BSC_CHANNEL_CREATION_CONTRACT_ADDRESS");
```

#### 前端（React）

前端通过 `craco.config.js` 在构建时从根目录 `.env` 读取并注入：

```javascript
// client/craco.config.js
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// 注入到前端代码
const bscChannelCreationContract = process.env.BSC_CHANNEL_CREATION_CONTRACT_ADDRESS || '';
webpackConfig.plugins.push(
  new webpack.DefinePlugin({
    'process.env.BSC_CHANNEL_CREATION_CONTRACT_ADDRESS': JSON.stringify(bscChannelCreationContract),
  })
);
```

前端代码中使用：
```javascript
// client/src/components/CryptoPaymentModal.js
const contractAddress = process.env.BSC_CHANNEL_CREATION_CONTRACT_ADDRESS || '';
```

## 环境变量优先级

### 后端

1. 根目录 `.env` 文件（最高优先级）
2. `server-rust/.env` 文件（如果存在）
3. 系统环境变量

### 前端

1. 根目录 `.env` 文件（通过 craco.config.js 读取）
2. `client/.env` 文件（如果存在）
3. 构建时注入到代码中（通过 webpack DefinePlugin）

## 支持的环境变量

### BSC 频道创建合约

| 环境变量 | 说明 | 必需 |
|---------|------|------|
| `BSC_CHANNEL_CREATION_CONTRACT_ADDRESS` | 合约地址 | ✅ |
| `BSC_BURN_ADDRESS` | 黑洞地址（销毁） | ✅ |
| `BSC_DEVELOPER_ADDRESS` | 开发者钱包地址 | ✅ |
| `BSC_BUILDER_ADDRESS` | 建设者激励钱包地址 | ✅ |
| `BSC_TOKEN_CONTRACT` | Token 合约地址（回购用） | ❌ |

### 链特定配置（多链支持）

格式：`{VAR_NAME}_{CHAIN_ID}`

例如：
- `BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_97` - BSC 测试网
- `BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_56` - BSC 主网

## 验证配置

### 检查后端配置

访问 API 端点：
```bash
curl http://localhost:5001/api/config/channel-creation-addresses?chainId=97
```

应该返回：
```json
{
  "success": true,
  "contractAddress": "0x...",
  "burnAddress": "0x...",
  "developerAddress": "0x...",
  "builderAddress": "0x..."
}
```

### 检查前端配置

1. 启动前端开发服务器
2. 查看浏览器控制台，应该看到：
   ```
   [Craco] 注入环境变量: {
     'BSC_CHANNEL_CREATION_CONTRACT': '0x...',
     ...
   }
   ```

## 常见问题

### Q: 部署后环境变量没有更新？

A: 检查：
1. 部署脚本是否有写入权限
2. 根目录 `.env` 文件是否存在
3. 查看部署脚本的输出日志

### Q: 前端读取不到环境变量？

A: 检查：
1. 环境变量是否在根目录 `.env` 文件中
2. 是否重启了前端开发服务器（环境变量在构建时注入）
3. 检查 `craco.config.js` 是否正确配置

### Q: 后端读取不到环境变量？

A: 检查：
1. 环境变量是否在根目录 `.env` 文件中
2. 是否重启了后端服务器
3. 检查 `server-rust/src/main.rs` 是否正确加载 `.env` 文件

## 最佳实践

1. **统一配置**：所有环境变量都放在根目录 `.env` 文件中
2. **版本控制**：`.env` 文件不应提交到 Git（已在 `.gitignore` 中）
3. **文档化**：在 `.env.example` 中提供示例配置
4. **验证**：部署后验证环境变量是否正确更新

## 相关文件

- 部署脚本：`contracts/scripts/deploy-channel-creation.js`
- 前端配置：`client/craco.config.js`
- 后端加载：`server-rust/src/main.rs`
- 后端 API：`server-rust/src/handlers/config.rs`
- 前端使用：`client/src/components/CryptoPaymentModal.js`
