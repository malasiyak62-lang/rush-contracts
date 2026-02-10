const hre = require("hardhat");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, '../.env') }); // 加载 contracts/.env

/**
 * 部署 ChannelCreation 智能合约
 * 
 * 使用说明：
 * 1. 确保已配置 .env 文件中的 PRIVATE_KEY
 * 2. 配置以下环境变量（在 contracts/.env）：
 *    - BSC_BURN_ADDRESS: 黑洞地址（用于销毁，可选）
 *    - BSC_DEVELOPER_ADDRESS: 开发者钱包地址（可选，缺省时用部署者地址）
 *    - BSC_BUILDER_ADDRESS: 建设者激励钱包地址（可选，缺省时用部署者地址）
 *    - BSC_TOKEN_CONTRACT: Token 合约地址（用于回购，可选）
 * 3. 确保钱包有足够的测试币（用于支付 Gas）
 * 4. 运行: npm run deploy:channel-creation:bsc-testnet
 */
async function main() {
  console.log("🚀 开始部署 ChannelCreation 合约...");

  // 从环境变量读取配置地址
  let burnAddress = process.env.BSC_BURN_ADDRESS || 
                    process.env.BURN_ADDRESS || 
                    "0x000000000000000000000000000000000000dEaD"; // 默认黑洞地址
  
  let developerAddress = process.env.BSC_DEVELOPER_ADDRESS || 
                         process.env.DEVELOPER_ADDRESS || 
                         "";
  
  let builderAddress = process.env.BSC_BUILDER_ADDRESS || 
                       process.env.BUILDER_ADDRESS || 
                       "";
  
  let tokenContract = process.env.BSC_TOKEN_CONTRACT || 
                     process.env.TOKEN_CONTRACT || 
                     "0x0000000000000000000000000000000000000000"; // 默认零地址

  // 获取 deployer 地址（用于默认值）
  const deployer = (await hre.ethers.getSigners())[0];

  // 若未配置，则使用 deployer 地址（与 PRIVATE_KEY 对应）
  if (!developerAddress || developerAddress === "") {
    developerAddress = deployer.address;
    console.log("ℹ️  BSC_DEVELOPER_ADDRESS 未配置，使用部署者地址:", developerAddress);
  }
  
  if (!builderAddress || builderAddress === "") {
    builderAddress = deployer.address;
    console.log("ℹ️  BSC_BUILDER_ADDRESS 未配置，使用部署者地址:", builderAddress);
  }

  // 规范化地址（修复校验和）
  // Normalize addresses (fix checksum)
  const { getAddress } = require("ethers");
  try {
    burnAddress = getAddress(burnAddress);
    developerAddress = getAddress(developerAddress);
    builderAddress = getAddress(builderAddress);
    tokenContract = getAddress(tokenContract);
  } catch (error) {
    console.error("❌ 地址格式错误:", error.message);
    throw new Error("地址格式无效，请检查 .env 文件中的地址格式");
  }

  console.log("\n📋 部署配置：");
  console.log("   Burn Address:", burnAddress);
  console.log("   Developer Address:", developerAddress);
  console.log("   Builder Address:", builderAddress);
  console.log("   Token Contract:", tokenContract);

  // 获取合约工厂
  const ChannelCreation = await hre.ethers.getContractFactory("ChannelCreation");
  
  // 部署合约
  console.log("\n📦 正在部署合约...");
  const channelCreation = await ChannelCreation.deploy(
    burnAddress,
    developerAddress,
    builderAddress,
    tokenContract
  );

  // 等待部署完成
  await channelCreation.waitForDeployment();

  // 获取合约地址
  const address = await channelCreation.getAddress();
  const chainId = (await hre.ethers.provider.getNetwork()).chainId.toString();
  const networkName = hre.network.name;
  
  console.log("\n✅ 合约部署成功！");
  console.log("📍 合约地址:", address);
  console.log("🌐 网络:", networkName);
  console.log("🔗 链 ID:", chainId);

  // 在 BSCScan/Etherscan 上验证合约（可选）
  if (networkName !== "hardhat" && networkName !== "localhost") {
    console.log("\n⏳ 等待区块确认（用于合约验证）...");
    await channelCreation.deploymentTransaction().wait(5);

    try {
      console.log("🔍 正在验证合约代码...");
      await hre.run("verify:verify", {
        address: address,
        constructorArguments: [burnAddress, developerAddress, builderAddress, tokenContract],
      });
      console.log("✅ 合约验证成功！可在区块浏览器查看源代码");
    } catch (error) {
      console.log("⚠️  合约验证失败:", error.message);
      console.log("   提示：这不会影响合约使用，只是无法在区块浏览器查看源代码");
    }
  }

  // 保存部署信息
  const deploymentInfo = {
    network: networkName,
    chainId: chainId,
    contractAddress: address,
    burnAddress: burnAddress,
    developerAddress: developerAddress,
    builderAddress: builderAddress,
    tokenContract: tokenContract,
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
    updateEnvFile(address, chainId, burnAddress, developerAddress, builderAddress, tokenContract);
    console.log("\n✅ 环境变量已自动更新！");
  } catch (error) {
    console.log("\n⚠️  自动更新 .env 文件失败:", error.message);
    console.log("   请手动将以下内容添加到根目录 .env 文件：");
    console.log(`      BSC_CHANNEL_CREATION_CONTRACT_ADDRESS=${address}`);
    console.log(`      BSC_BURN_ADDRESS=${burnAddress}`);
    console.log(`      BSC_DEVELOPER_ADDRESS=${developerAddress}`);
    console.log(`      BSC_BUILDER_ADDRESS=${builderAddress}`);
    console.log(`      BSC_TOKEN_CONTRACT=${tokenContract}`);
  }
  
  console.log("");
}

/**
 * 更新根目录 .env 文件
 * @param {string} contractAddress 合约地址
 * @param {string} chainId 链 ID
 * @param {string} burnAddress 黑洞地址
 * @param {string} developerAddress 开发者地址
 * @param {string} builderAddress 建设者地址
 * @param {string} tokenContract Token 合约地址（用于回购）
 */
function updateEnvFile(contractAddress, chainId, burnAddress, developerAddress, builderAddress, tokenContract) {
  // 根目录 .env 文件路径
  const rootEnvPath = path.join(__dirname, '../../.env');
  
  // 读取现有 .env 文件内容
  let envContent = '';
  if (fs.existsSync(rootEnvPath)) {
    envContent = fs.readFileSync(rootEnvPath, 'utf8');
    console.log(`\n📝 找到根目录 .env 文件: ${rootEnvPath}`);
  } else {
    console.log(`\n📝 未找到根目录 .env 文件，将创建新文件: ${rootEnvPath}`);
  }
  
  // 要更新的环境变量键
  const envVars = {
    'BSC_CHANNEL_CREATION_CONTRACT_ADDRESS': contractAddress,
    'BSC_BURN_ADDRESS': burnAddress,
    'BSC_DEVELOPER_ADDRESS': developerAddress,
    'BSC_BUILDER_ADDRESS': builderAddress,
    'BSC_TOKEN_CONTRACT': tokenContract, // Token 合约地址（用于回购）
  };
  
  // 按链 ID 的特定配置（仅合约地址，钱包地址测试网与主网共用）
  const chainSpecificVars = {
    [`BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_${chainId}`]: contractAddress,
    // 钱包地址（BURN、DEVELOPER、BUILDER、TOKEN）测试网与主网共用，不需要链特定版本
  };
  
  // 更新或添加环境变量
  const lines = envContent.split('\n');
  const updatedKeys = new Set();
  
  // 更新现有行
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // 检查是否是注释行
    if (line.startsWith('#')) {
      continue;
    }
    
    // 更新通用环境变量
    for (const [key, value] of Object.entries(envVars)) {
      if (line.startsWith(`${key}=`)) {
        lines[i] = `${key}=${value}`;
        updatedKeys.add(key);
      }
    }
    
    // 更新链特定环境变量
    for (const [key, value] of Object.entries(chainSpecificVars)) {
      if (line.startsWith(`${key}=`)) {
        lines[i] = `${key}=${value}`;
        updatedKeys.add(key);
      }
    }
  }
  
  // 添加缺失的环境变量
  let needsUpdate = false;
  
  // 添加通用环境变量（带中文注释）
  const envVarComments = {
    'BSC_CHANNEL_CREATION_CONTRACT_ADDRESS': '# 频道创建合约地址（部署后自动更新）\n# Channel Creation Contract Address (auto-updated after deployment)',
    'BSC_BURN_ADDRESS': '# 黑洞地址（用于销毁，接收平台收入的30%）\n# Burn Address (for token burn, receives 30% of platform revenue)',
    'BSC_DEVELOPER_ADDRESS': '# 开发者钱包地址（接收平台收入的50%）\n# Developer Wallet Address (receives 50% of platform revenue)',
    'BSC_BUILDER_ADDRESS': '# 建设者激励钱包地址（接收平台收入的20%）\n# Builder Incentive Wallet Address (receives 20% of platform revenue)',
    'BSC_TOKEN_CONTRACT': '# Token 合约地址（用于回购销毁，当前未使用，可设为钱包地址）\n# Token Contract Address (for buyback and burn, currently unused, can be wallet address)',
  };
  
  for (const [key, value] of Object.entries(envVars)) {
    if (!updatedKeys.has(key)) {
      // 如果文件不为空且最后一行没有换行，添加换行
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      // 添加注释（如果是第一次添加）
      if (!envContent.includes('BSC_CHANNEL_CREATION')) {
        lines.push('# ========== BSC 频道创建合约配置 ==========');
        lines.push('# BSC Channel Creation Contract Configuration');
        lines.push('');
      }
      // 添加参数注释
      if (envVarComments[key]) {
        lines.push(envVarComments[key]);
      }
      lines.push(`${key}=${value}`);
      updatedKeys.add(key);
      needsUpdate = true;
    }
  }
  
  // 添加链特定环境变量（仅合约地址，带中文注释）
  const chainSpecificComments = {
    [`BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_${chainId}`]: '# 测试网频道创建合约地址',
  };
  
  for (const [key, value] of Object.entries(chainSpecificVars)) {
    if (!updatedKeys.has(key)) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      if (!envContent.includes(`BSC_CHANNEL_CREATION_CONTRACT_ADDRESS_${chainId}`)) {
        const chainName = chainId === '97' ? 'BSC 测试网' : chainId === '56' ? 'BSC 主网' : `Chain ${chainId}`;
        lines.push(`# ========== ${chainName}链特定配置（Chain ID: ${chainId}）==========`);
        lines.push(`# ${chainName} Chain-Specific Configuration (Chain ID: ${chainId})`);
        lines.push('# 注意：钱包地址（BURN、DEVELOPER、BUILDER、TOKEN）测试网与主网共用');
        lines.push('# Note: Wallet addresses (BURN, DEVELOPER, BUILDER, TOKEN) are shared between testnet and mainnet');
        lines.push('');
      }
      // 添加参数注释
      if (chainSpecificComments[key]) {
        lines.push(`${chainSpecificComments[key]}`);
        lines.push(`# ${chainSpecificComments[key].replace('# ', '').replace('测试网', 'Testnet').replace('主网', 'Mainnet')}`);
      }
      lines.push(`${key}=${value}`);
      needsUpdate = true;
    }
  }
  
  // 写入更新后的内容
  if (needsUpdate || updatedKeys.size > 0) {
    // 确保目录存在
    const dir = path.dirname(rootEnvPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(rootEnvPath, lines.join('\n'), 'utf8');
    console.log(`✅ 已更新根目录 .env 文件: ${rootEnvPath}`);
    console.log(`   更新的环境变量：`);
    for (const [key, value] of Object.entries(envVars)) {
      if (updatedKeys.has(key) || needsUpdate) {
        console.log(`   ${key}=${value}`);
      }
    }
  } else {
    console.log(`ℹ️  .env 文件已包含最新配置，无需更新`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
