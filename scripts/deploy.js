const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

// 部署使用 contracts/.env
require("dotenv").config({ path: path.resolve(__dirname, '../.env') });

/**
 * 部署 RedPacket 智能合约
 * 
 * 使用说明：
 * 1. 确保已配置 contracts/.env 中的 PRIVATE_KEY
 * 2. 确保钱包有足够的测试币（用于支付 Gas）
 * 3. 运行: npm run deploy:bsc-testnet
 */
async function main() {
  console.log("🚀 开始部署 RedPacket 合约...");

  // 获取合约工厂
  const RedPacket = await hre.ethers.getContractFactory("RedPacket");
  
  // 部署合约
  console.log("📦 正在部署合约...");
  const redPacket = await RedPacket.deploy();

  // 等待部署完成
  await redPacket.waitForDeployment();

  // 获取合约地址
  const address = await redPacket.getAddress();
  console.log("✅ 合约部署成功！");
  console.log("📍 合约地址:", address);
  console.log("🌐 网络:", hre.network.name);
  console.log("🔗 链 ID:", (await hre.ethers.provider.getNetwork()).chainId);

  // 在 BSCScan/Etherscan 上验证合约（可选）
  if (hre.network.name !== "hardhat" && hre.network.name !== "localhost") {
    console.log("\n⏳ 等待区块确认（用于合约验证）...");
    await redPacket.deploymentTransaction().wait(5);

    try {
      console.log("🔍 正在验证合约代码...");
      await hre.run("verify:verify", {
        address: address,
        constructorArguments: [],
      });
      console.log("✅ 合约验证成功！可在区块浏览器查看源代码");
    } catch (error) {
      console.log("⚠️  合约验证失败:", error.message);
      console.log("   提示：这不会影响合约使用，只是无法在区块浏览器查看源代码");
    }
  }

  // 保存部署信息
  const deployer = (await hre.ethers.getSigners())[0];
  const deploymentInfo = {
    network: hre.network.name,
    chainId: (await hre.ethers.provider.getNetwork()).chainId.toString(),
    contractAddress: address,
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
  };

  console.log("\n" + "=".repeat(50));
  console.log("📋 部署信息");
  console.log("=".repeat(50));
  console.log(JSON.stringify(deploymentInfo, null, 2));
  console.log("=".repeat(50));
  console.log("\n⚠️  重要提示：");
  console.log("   1. 请保存上述信息，特别是合约地址");
  console.log("   2. 部署者地址:", deployer.address);
  console.log("   3. 部署者余额:", hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address)), "BNB/ETH");
  
  // 自动更新根目录 .env 文件
  try {
    updateEnvFile(address, deploymentInfo.chainId);
  } catch (error) {
    console.log("\n⚠️  自动更新 .env 文件失败:", error.message);
    console.log("   请手动将以下内容添加到根目录 .env 文件：");
    console.log("      RED_PACKET_CONTRACT_ADDRESS=" + address);
    console.log("      RED_PACKET_CONTRACT_CHAIN_ID=" + deploymentInfo.chainId);
  }
  
  console.log("");
}

/**
 * 更新根目录 .env 文件（统一配置源，client/server-rust/contracts 均由此读取）
 * @param {string} contractAddress 合约地址
 * @param {string} chainId 链 ID
 */
function updateEnvFile(contractAddress, chainId) {
  const rootEnvPath = path.join(__dirname, '../../.env');
  updateSingleEnvFile(rootEnvPath, contractAddress, chainId, 'RED_PACKET_');
  updateSingleEnvFile(rootEnvPath, contractAddress, chainId, 'REACT_APP_RED_PACKET_');
  updateFrontendMultiChainConfig(contractAddress, chainId);
}

function updateSingleEnvFile(envPath, contractAddress, chainId, prefix = 'RED_PACKET_') {
  // 对于 .env.local，如果不存在则跳过（可选文件）
  if (envPath.includes('.env.local') && !fs.existsSync(envPath)) {
    return;
  }
  
  // 读取现有 .env 文件内容
  let envContent = '';
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf8');
    console.log(`\n📝 找到 .env 文件: ${envPath}`);
  } else {
    console.log(`\n📝 未找到 .env 文件，将在 ${envPath} 创建新文件`);
  }
  
  const addressKey = `${prefix}CONTRACT_ADDRESS`;
  const chainIdKey = `${prefix}CONTRACT_CHAIN_ID`;
  // 支持按链 ID 配置的格式：REACT_APP_RED_PACKET_CONTRACT_ADDRESS_97
  const chainSpecificKey = `${prefix}CONTRACT_ADDRESS_${chainId}`;
  
  // 更新或添加合约地址和链 ID
  const lines = envContent.split('\n');
  let updated = false;
  let contractAddressUpdated = false;
  let chainIdUpdated = false;
  let chainSpecificUpdated = false;
  
  // 更新现有行或标记需要添加
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    if (line.startsWith(`${addressKey}=`)) {
      lines[i] = `${addressKey}=${contractAddress}`;
      contractAddressUpdated = true;
      updated = true;
    } else if (line.startsWith(`${chainIdKey}=`)) {
      lines[i] = `${chainIdKey}=${chainId}`;
      chainIdUpdated = true;
      updated = true;
    } else if (line.startsWith(`${chainSpecificKey}=`)) {
      lines[i] = `${chainSpecificKey}=${contractAddress}`;
      chainSpecificUpdated = true;
      updated = true;
    }
  }
  
  // 如果不存在，添加新行
  if (!contractAddressUpdated) {
    // 如果文件不为空且最后一行没有换行，添加换行
    if (lines.length > 0 && lines[lines.length - 1] !== '') {
      lines.push('');
    }
    lines.push(`${addressKey}=${contractAddress}`);
    updated = true;
  }
  
  if (!chainIdUpdated) {
    lines.push(`${chainIdKey}=${chainId}`);
    updated = true;
  }
  
  // 添加链特定的配置（用于多链支持）
  if (!chainSpecificUpdated && prefix.startsWith('REACT_APP_')) {
    lines.push(`# Chain-specific address for chain ${chainId}`);
    lines.push(`${chainSpecificKey}=${contractAddress}`);
    updated = true;
  }
  
  // 写入更新后的内容
  if (updated) {
    // 确保目录存在
    const dir = path.dirname(envPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
    console.log(`✅ 已更新 .env 文件: ${envPath}`);
    console.log(`   ${addressKey}=${contractAddress}`);
    console.log(`   ${chainIdKey}=${chainId}`);
    if (chainSpecificUpdated || prefix.startsWith('REACT_APP_')) {
      console.log(`   ${chainSpecificKey}=${contractAddress}`);
    }
  } else {
    console.log(`ℹ️  .env 文件已包含最新配置，无需更新: ${envPath}`);
  }
}

/**
 * 更新前端多链配置（在 contract.js 中支持）
 * @param {string} contractAddress 合约地址
 * @param {string} chainId 链 ID
 */
function updateFrontendMultiChainConfig(contractAddress, chainId) {
  const contractJsPath = path.join(__dirname, '../../client/src/utils/contract.js');
  
  if (!fs.existsSync(contractJsPath)) {
    console.log(`⚠️  未找到 contract.js 文件: ${contractJsPath}`);
    return;
  }
  
  let content = fs.readFileSync(contractJsPath, 'utf8');
  const chainIdNum = parseInt(chainId, 10);
  
  // 更新硬编码的合约地址映射
  const addressPattern = new RegExp(
    `(${chainIdNum}:\\s*['"])([^'"]*)(['"])`, 
    'g'
  );
  
  if (addressPattern.test(content)) {
    content = content.replace(
      addressPattern,
      `$1${contractAddress}$3`
    );
    fs.writeFileSync(contractJsPath, content, 'utf8');
    console.log(`\n✅ 已更新 contract.js 中的链 ${chainId} 合约地址: ${contractAddress}`);
  } else {
    // 如果不存在该链的配置，在 contractAddresses 对象中添加
    const addressesPattern = /(const contractAddresses = \{[\s\S]*?)(\s*\};)/;
    if (addressesPattern.test(content)) {
      content = content.replace(
        addressesPattern,
        (match, p1, p2) => {
          // 检查是否已存在该链 ID
          if (match.includes(`${chainIdNum}:`)) {
            return match.replace(
              new RegExp(`(${chainIdNum}:\\s*['"])[^'"]*(['"])`),
              `$1${contractAddress}$2`
            );
          }
          // 添加新链配置
          return p1 + `\n    ${chainIdNum}: '${contractAddress}', // ${getChainName(chainIdNum)}\n` + p2;
        }
      );
      fs.writeFileSync(contractJsPath, content, 'utf8');
      console.log(`\n✅ 已在 contract.js 中添加链 ${chainId} 的合约地址: ${contractAddress}`);
    }
  }
}

/**
 * 获取链名称
 * @param {number} chainId 链 ID
 * @returns {string} 链名称
 */
function getChainName(chainId) {
  const chainNames = {
    1: 'Ethereum Mainnet',
    5: 'Ethereum Goerli',
    56: 'BSC Mainnet',
    97: 'BSC Testnet',
    137: 'Polygon',
    80001: 'Polygon Mumbai',
  };
  return chainNames[chainId] || `Chain ${chainId}`;
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
