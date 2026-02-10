const hre = require("hardhat");
const path = require("path");

// 使用 contracts/.env
require("dotenv").config({ path: path.resolve(__dirname, '../.env') });

/**
 * 验证已部署的 RedPacket 智能合约
 * 
 * 使用说明：
 * 1. 确保已配置 contracts/.env 中的 BSCSCAN_API_KEY
 * 2. 运行: npx hardhat run scripts/verify.js --network bscTestnet
 *    或: npx hardhat run scripts/verify.js --network bscMainnet
 * 
 * 也可以通过命令行直接验证：
 * npx hardhat verify --network bscTestnet <合约地址>
 */
async function main() {
  // 从环境变量或命令行参数获取合约地址
  const contractAddress = process.env.RED_PACKET_CONTRACT_ADDRESS || process.argv[2];
  
  if (!contractAddress) {
    console.error("❌ 错误: 请提供合约地址");
    console.log("使用方法:");
    console.log("  1. 设置环境变量: RED_PACKET_CONTRACT_ADDRESS=<地址>");
    console.log("  2. 或作为参数传递: npx hardhat run scripts/verify.js --network bscTestnet <地址>");
    process.exit(1);
  }

  console.log("🔍 开始验证合约...");
  console.log("📍 合约地址:", contractAddress);
  console.log("🌐 网络:", hre.network.name);

  try {
    await hre.run("verify:verify", {
      address: contractAddress,
      constructorArguments: [],
    });
    console.log("✅ 合约验证成功！");
    console.log("🔗 可在 BscScan 查看: https://" + 
      (hre.network.name === "bscMainnet" ? "bscscan.com" : "testnet.bscscan.com") + 
      "/address/" + contractAddress);
    console.log("\n💡 验证后，BscScan 将显示函数名（如 claimRedPacket）而不是函数选择器（0x1a3c57e6）");
  } catch (error) {
    if (error.message.includes("Already Verified")) {
      console.log("✅ 合约已经验证过了");
    } else {
      console.error("❌ 验证失败:", error.message);
      console.log("\n💡 提示:");
      console.log("  1. 确保已设置 BSCSCAN_API_KEY 环境变量");
      console.log("  2. 确保合约已部署且至少等待 5 个区块确认");
      console.log("  3. 如果合约已验证，会显示 'Already Verified'");
      console.log("  4. 可以手动在 BscScan 上验证: https://" + 
        (hre.network.name === "bscMainnet" ? "bscscan.com" : "testnet.bscscan.com") + 
        "/address/" + contractAddress + "#code");
    }
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
