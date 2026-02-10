const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

// 使用 contracts/.env
require("dotenv").config({ path: path.resolve(__dirname, '../.env') });

/**
 * 从 contracts/.env 读取合约地址
 * @returns {string|null} 合约地址
 */
function getContractAddressFromEnv() {
  const envPath = path.join(__dirname, '../.env');
  if (!fs.existsSync(envPath)) return null;

  const envContent = fs.readFileSync(envPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const match = line.match(/^(?:RED_PACKET_|REACT_APP_RED_PACKET_)CONTRACT_ADDRESS=(.+)$/);
    if (match && match[1]) {
      const address = match[1].trim();
      if (address && address.startsWith('0x')) {
        console.log(`📝 从 contracts/.env 读取到合约地址`);
        return address;
      }
    }
  }
  return null;
}

/**
 * 从 RedPacket 合约提取 BNB 余额
 * 
 * 使用说明：
 * 1. 确保已配置 contracts/.env 中的 PRIVATE_KEY（必须是合约 owner 的私钥）
 * 2. 确保已配置合约地址（通过环境变量或 contracts/.env）
 * 3. 运行: npm run withdraw:bsc-testnet 或 node scripts/withdraw.js --network bscTestnet --address 0x...
 */
async function main() {
  console.log("💰 开始提取合约 BNB 余额...");

  // 从命令行参数、环境变量或 .env 文件获取合约地址
  const args = process.argv.slice(2);
  let contractAddress = process.env.RED_PACKET_CONTRACT_ADDRESS;
  
  // 从命令行参数解析合约地址
  const addressIndex = args.findIndex(arg => arg === '--address' || arg === '-a');
  if (addressIndex !== -1 && args[addressIndex + 1]) {
    contractAddress = args[addressIndex + 1];
  }
  
  // 如果还没有，尝试从 .env 文件读取
  if (!contractAddress) {
    contractAddress = getContractAddressFromEnv();
  }

  if (!contractAddress) {
    console.error("\n❌ 未找到合约地址！");
    console.error("\n请使用以下方式之一提供合约地址：");
    console.error("  1. 命令行参数: npm run withdraw:bsc-testnet -- --address 0x...");
    console.error("  2. 环境变量: export RED_PACKET_CONTRACT_ADDRESS=0x...");
    console.error("  3. .env 文件: 在 contracts/.env 中添加");
    console.error("     RED_PACKET_CONTRACT_ADDRESS=0x...");
    throw new Error("合约地址未配置");
  }

  console.log("📍 合约地址:", contractAddress);
  console.log("🌐 网络:", hre.network.name);

  // 获取部署者（应该是合约 owner）
  const [deployer] = await hre.ethers.getSigners();
  console.log("👤 操作账户:", deployer.address);
  
  // 检查账户余额
  const deployerBalance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("💵 账户余额:", hre.ethers.formatEther(deployerBalance), "BNB/ETH");

  // 获取合约实例
  const contractArtifact = await hre.artifacts.readArtifact("RedPacket");
  const redPacket = new hre.ethers.Contract(contractAddress, contractArtifact.abi, deployer);

  // 检查合约余额
  try {
    const contractBalance = await redPacket.getBalance();
    const contractBalanceFormatted = hre.ethers.formatEther(contractBalance);
    console.log("📊 合约余额:", contractBalanceFormatted, "BNB/ETH");
    
    if (contractBalance === 0n) {
      console.log("⚠️  合约余额为 0，无需提取");
      return;
    }

    // 验证调用者是否为 owner
    const owner = await redPacket.owner();
    console.log("👑 合约 Owner:", owner);
    
    if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
      throw new Error(`❌ 当前账户 ${deployer.address} 不是合约 owner (${owner})，无法提取`);
    }

    // 确认提取
    console.log("\n" + "=".repeat(50));
    console.log("⚠️  准备提取合约全部余额到 owner 地址");
    console.log("=".repeat(50));
    console.log("合约地址:", contractAddress);
    console.log("提取金额:", contractBalanceFormatted, "BNB/ETH");
    console.log("接收地址:", owner);
    console.log("=".repeat(50));
    console.log("\n⏳ 正在发送提取交易...");

    // 调用 withdraw 函数
    const tx = await redPacket.withdraw();
    console.log("📝 交易哈希:", tx.hash);
    console.log("⏳ 等待交易确认...");

    // 等待交易确认
    const receipt = await tx.wait();
    
    if (receipt.status === 1) {
      console.log("✅ 提取成功！");
      console.log("📋 交易详情:");
      console.log("   交易哈希:", receipt.hash);
      console.log("   区块号:", receipt.blockNumber);
      console.log("   Gas 使用:", receipt.gasUsed.toString());
      
      // 验证余额已提取
      const newContractBalance = await redPacket.getBalance();
      const newDeployerBalance = await hre.ethers.provider.getBalance(deployer.address);
      
      console.log("\n📊 提取后余额:");
      console.log("   合约余额:", hre.ethers.formatEther(newContractBalance), "BNB/ETH");
      console.log("   Owner 余额:", hre.ethers.formatEther(newDeployerBalance), "BNB/ETH");
    } else {
      throw new Error("交易失败");
    }

  } catch (error) {
    if (error.message.includes("Only owner can call this function")) {
      console.error("❌ 错误: 当前账户不是合约 owner，无法提取");
    } else if (error.message.includes("contract does not exist")) {
      console.error("❌ 错误: 合约地址无效或合约不存在");
    } else {
      console.error("❌ 提取失败:", error.message);
    }
    throw error;
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
