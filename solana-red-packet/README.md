# Solana Red Packet Program

原生 Solana 程序，用于实现红包打赏功能。支持创建红包、领取红包和过期退款。

## 功能特性

- ✅ 创建红包（支持随机/平均分配）
- ✅ 领取红包（自动计算分配金额）
- ✅ 过期退款（自动退还给创建者）
- ✅ 使用 PDA (Program Derived Address) 存储红包数据
- ✅ 完全去中心化，资金存储在链上

## 项目结构

```
solana-red-packet/
├── Cargo.toml          # 项目配置
├── src/
│   └── lib.rs          # 主程序代码
├── deploy.sh           # 部署脚本
├── test.sh             # 测试脚本
└── README.md           # 本文档
```

## 前置要求

1. **安装 Solana CLI**
   ```bash
   sh -c "$(curl -sSfL https://release.solana.com/stable/install)"
   ```

2. **安装 Rust**
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   ```

3. **配置环境变量**

   在项目根目录的 `.env` 文件中添加 Solana 私钥：

   ```bash
   # Solana 程序私钥（JSON 数组格式）
   # 获取方式：cat keypair.json
   SOLANA_PROGRAM_PRIVATE_KEY='[41,226,10,182,227,159,29,130,59,239,122,243,236,213,73,217,246,89,35,236,24,55,142,188,2,79,61,46,129,248,232,1,79,202,237,159,163,72,26,82,130,251,90,29,68,194,109,181,84,250,212,99,180,13,120,246,25,169,118,209,37,19,128,130]'

   # Solana 部署者私钥（用于支付交易费用，可选）
   # 如果不设置，将使用默认的 ~/.config/solana/id.json
   SOLANA_DEPLOYER_PRIVATE_KEY='[your_deployer_keypair_json_array]'
   ```

   **获取程序私钥**：
   ```bash
   # 如果已有 keypair.json 文件
   cat keypair.json

   # 或创建新的 keypair
   solana-keygen new -o keypair.json --no-bip39-passphrase
   cat keypair.json
   ```

4. **配置 Solana CLI**
   ```bash
   solana config set --url https://api.testnet.solana.com
   ```

5. **获取测试网 SOL**
   ```bash
   solana airdrop 1
   ```

## 构建程序

```bash
cd contracts/solana-red-packet
cargo build-sbf
```

**如果遇到构建错误**（如 `requires rustc 1.85.0`），请：

1. **首先尝试自动更新**：
   ```bash
   ./fix-build.sh
   ```

2. **如果网络有问题，查看手动更新指南**：
   ```bash
   cat MANUAL_UPDATE.md
   ```

3. **或查看详细解决方案**：
   ```bash
   cat BUILD_FIX.md
   ```

**注意**：Solana 工具链需要 Rust >= 1.85.0，当前工具链版本是 1.84.1-dev，需要更新。

## 部署到测试网

### 方法 1: 使用部署脚本

```bash
chmod +x deploy.sh
./deploy.sh
```

### 方法 2: 手动部署

1. **生成程序密钥对**（如果还没有）
   ```bash
   solana-keygen new -o keypair.json
   ```

2. **获取程序 ID**
   ```bash
   solana address -k keypair.json
   ```

3. **更新程序 ID**（在 `src/lib.rs` 中，如果需要）

4. **构建程序**
   ```bash
   cargo build-sbf
   ```

5. **部署程序**
   ```bash
   solana program deploy target/deploy/solana_red_packet.so --program-id keypair.json
   ```

6. **保存程序 ID**
   ```bash
   export SOLANA_RED_PACKET_PROGRAM_ID=<your-program-id>
   ```

## 程序接口

### 指令类型

#### 1. CreateRedPacket

创建新红包。

**参数:**
- `packet_id: String` - 红包唯一标识符（最大 64 字符）
- `num_recipients: u32` - 接收者数量（1-1000）
- `randomized: bool` - 是否随机分配（true=随机，false=平均）
- `deadline: i64` - 过期时间戳（Unix 时间戳）
- `amount: u64` - 红包金额（lamports，不包括租金）

**账户:**
- `creator` - 创建者账户（可写，签名者）
- `red_packet_pda` - 红包 PDA 账户（可写）
- `system_program` - 系统程序
- `rent_sysvar` - 租金系统变量

**示例:**
```javascript
const instruction = new TransactionInstruction({
  keys: [
    { pubkey: creatorPubkey, isSigner: true, isWritable: true },
    { pubkey: redPacketPda, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
  ],
  programId: programId,
  data: Buffer.from(/* serialized instruction */),
});
```

#### 2. ClaimRedPacket

领取红包。

**参数:**
- `packet_id: String` - 红包唯一标识符

**账户:**
- `claimer` - 领取者账户（可写，签名者）
- `red_packet_pda` - 红包 PDA 账户（可写）
- `clock_sysvar` - 时钟系统变量

#### 3. RefundExpired

退还过期红包。

**参数:**
- `packet_id: String` - 红包唯一标识符

**账户:**
- `creator` - 创建者账户（签名者）
- `red_packet_pda` - 红包 PDA 账户（可写）
- `clock_sysvar` - 时钟系统变量

## 使用示例（JavaScript/TypeScript）

### 安装依赖

```bash
npm install @solana/web3.js borsh
```

### 创建红包

```javascript
const {
  Connection,
  PublicKey,
  Keypair,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} = require('@solana/web3.js');
const { serialize } = require('borsh');

// 连接测试网
const connection = new Connection('https://api.testnet.solana.com', 'confirmed');

// 程序 ID
const PROGRAM_ID = new PublicKey('YOUR_PROGRAM_ID');

// 派生 PDA
function getRedPacketPda(packetId) {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from('red_packet'), Buffer.from(packetId)],
    PROGRAM_ID
  );
  return pda;
}

// 创建红包指令
async function createRedPacket(
  creator,
  packetId,
  numRecipients,
  randomized,
  deadline,
  amountLamports
) {
  const redPacketPda = getRedPacketPda(packetId);
  
  // 计算账户大小和租金
  const accountSize = 32 + 8 + 8 + 4 + 4 + 1 + 8 + 4 + packetId.length + 4 + (32 * numRecipients);
  const rent = await connection.getMinimumBalanceForRentExemption(accountSize);
  const totalAmount = amountLamports + rent;
  
  // 序列化指令数据
  const instructionData = {
    variant: 0, // CreateRedPacket
    packet_id: packetId,
    num_recipients: numRecipients,
    randomized: randomized ? 1 : 0,
    deadline: deadline,
  };
  
  // 创建交易
  const transaction = new Transaction().add(
    // 创建账户指令
    SystemProgram.createAccount({
      fromPubkey: creator.publicKey,
      newAccountPubkey: redPacketPda,
      lamports: totalAmount,
      space: accountSize,
      programId: PROGRAM_ID,
    }),
    // 红包创建指令
    new TransactionInstruction({
      keys: [
        { pubkey: creator.publicKey, isSigner: true, isWritable: true },
        { pubkey: redPacketPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      programId: PROGRAM_ID,
      data: Buffer.from(/* 序列化的指令数据 */),
    })
  );
  
  // 发送交易
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [creator]
  );
  
  return { signature, redPacketPda };
}
```

### 领取红包

```javascript
async function claimRedPacket(claimer, packetId) {
  const redPacketPda = getRedPacketPda(packetId);
  
  // 序列化指令数据
  const instructionData = {
    variant: 1, // ClaimRedPacket
    packet_id: packetId,
  };
  
  const transaction = new Transaction().add(
    new TransactionInstruction({
      keys: [
        { pubkey: claimer.publicKey, isSigner: true, isWritable: true },
        { pubkey: redPacketPda, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      ],
      programId: PROGRAM_ID,
      data: Buffer.from(/* 序列化的指令数据 */),
    })
  );
  
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [claimer]
  );
  
  return signature;
}
```

## 数据结构

### RedPacketData

```rust
pub struct RedPacketData {
    pub creator: Pubkey,              // 创建者地址
    pub total_amount: u64,            // 总金额（lamports）
    pub remaining_amount: u64,         // 剩余金额（lamports）
    pub num_recipients: u32,           // 接收者数量
    pub claimed_count: u32,            // 已领取数量
    pub randomized: bool,              // 是否随机分配
    pub deadline: i64,                 // 过期时间戳
    pub packet_id: String,             // 红包 ID
    pub claimers: Vec<Pubkey>,         // 领取者列表
}
```

## 错误码

- `0x0` - InvalidInstruction
- `0x1` - RedPacketNotFound
- `0x2` - RedPacketAlreadyExists
- `0x3` - AlreadyClaimed
- `0x4` - FullyClaimed
- `0x5` - Expired
- `0x6` - NoRemainingAmount
- `0x7` - InvalidAmount
- `0x8` - InvalidNumRecipients
- `0x9` - InvalidDeadline
- `0xa` - Unauthorized
- `0xb` - PacketIdTooLong
- `0xc` - TooManyClaimers

## 注意事项

1. **账户大小**: 红包账户大小取决于 `packet_id` 长度和最大领取者数量
2. **租金**: 创建红包账户需要支付租金（rent）
3. **Gas 费用**: 每次操作都需要支付交易费用
4. **随机性**: 随机分配使用基于账户数据的伪随机数生成器
5. **PDA**: 每个红包使用唯一的 PDA 地址存储数据

## 测试

```bash
chmod +x test.sh
./test.sh
```

## 许可证

MIT
