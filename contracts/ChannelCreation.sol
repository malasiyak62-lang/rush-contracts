// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title ChannelCreation
 * @notice 频道创建费用分配智能合约
 * @dev 协议收入分配逻辑（与Solana合约一致）：
 *      - 如果有邀请者：30%给邀请者，70%给平台
 *      - 平台分配（基于平台金额）：30%回购Token销毁，50%开发者，20%建设者激励
 *      - 如果没有邀请者：100%给平台，然后平台分配：30%销毁，50%开发者，20%建设者
 * 
 * 功能特性：
 * - 创建频道时支付费用
 * - 支持邀请者返佣（30%）
 * - 自动分配平台收入：30%回购Token销毁，50%开发者，20%建设者激励
 * - 支持BNB和Solana（通过不同合约实现）
 */
contract ChannelCreation {
    // ============ 事件 ============
    event ChannelCreated(
        string indexed channelId,      // 频道ID
        address indexed creator,       // 创建者地址
        address indexed referrer,      // 邀请者地址（如果没有则为address(0)）
        uint256 totalAmount,           // 总金额
        uint256 referrerAmount,        // 邀请者金额（30%，如果没有则为0）
        uint256 burnAmount,            // Token回购销毁金额（平台金额的30%）
        uint256 developerAmount,       // 开发者金额（平台金额的50%）
        uint256 builderAmount          // 建设者激励金额（平台金额的20%）
    );
    
    event TokenBurned(
        string indexed channelId,      // 频道ID
        uint256 amount,                // 销毁金额
        address tokenContract          // Token合约地址
    );
    
    // ============ 数据结构 ============
    struct ChannelCreationData {
        address creator;              // 创建者地址
        address referrer;             // 邀请者地址（如果没有则为address(0)）
        uint256 totalAmount;          // 总金额
        uint256 referrerAmount;       // 邀请者金额（30%，如果没有则为0）
        uint256 burnAmount;           // Token回购销毁金额（平台金额的30%）
        uint256 developerAmount;      // 开发者金额（平台金额的50%）
        uint256 builderAmount;        // 建设者激励金额（平台金额的20%）
        bool exists;                  // 是否存在
    }
    
    // ============ 状态变量 ============
    mapping(string => ChannelCreationData) public channelCreations;  // 频道创建数据映射
    
    address public burnAddress;       // 黑洞地址（用于Token销毁）
    address public developerWallet;   // 开发者钱包地址
    address public builderWallet;     // 建设者激励钱包地址（用于抽奖和定向奖励）
    address public tokenContract;     // Token合约地址（用于回购）
    address public owner;              // 合约所有者
    
    uint256 public constant REFERRER_SHARE_PERCENT = 30;   // 邀请者分成比例（30%）
    uint256 public constant BURN_SHARE_PERCENT = 30;       // Token回购销毁比例（平台金额的30%）
    uint256 public constant DEVELOPER_SHARE_PERCENT = 50;  // 开发者分成比例（平台金额的50%）
    uint256 public constant BUILDER_SHARE_PERCENT = 20;    // 建设者激励比例（平台金额的20%）
    uint256 public constant PERCENT_DIVISOR = 100;         // 百分比除数
    
    // ============ 修饰符 ============
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }
    
    // ============ 构造函数 ============
    constructor(
        address _burnAddress,
        address _developerWallet,
        address _builderWallet,
        address _tokenContract
    ) {
        require(_burnAddress != address(0), "Burn address cannot be zero address");
        require(_developerWallet != address(0), "Developer wallet cannot be zero address");
        require(_builderWallet != address(0), "Builder wallet cannot be zero address");
        // Token contract can be zero address (optional, for future token buyback feature)
        // Token 合约可以是零地址（可选，用于未来的代币回购功能）
        
        owner = msg.sender;
        burnAddress = _burnAddress;
        developerWallet = _developerWallet;
        builderWallet = _builderWallet;
        tokenContract = _tokenContract; // Can be zero address
    }
    
    /**
     * @notice 创建频道并支付费用（无邀请者）
     * @param channelId 频道唯一标识符
     */
    function createChannel(
        string memory channelId
    ) external payable {
        createChannelWithReferrer(channelId, address(0));
    }
    
    /**
     * @notice 创建频道并支付费用（带邀请者）
     * @param channelId 频道唯一标识符
     * @param referrer 邀请者地址（如果没有则为address(0)）
     */
    function createChannelWithReferrer(
        string memory channelId,
        address referrer
    ) public payable {
        require(msg.value > 0, "Amount must be greater than 0");
        require(!channelCreations[channelId].exists, "Channel already exists");
        
        // 计算邀请者和平台金额
        uint256 referrerAmount;
        uint256 platformAmount;
        
        if (referrer != address(0)) {
            // 有邀请者：30%给邀请者，70%给平台
            referrerAmount = (msg.value * REFERRER_SHARE_PERCENT) / PERCENT_DIVISOR;
            platformAmount = msg.value - referrerAmount;
        } else {
            // 无邀请者：100%给平台
            referrerAmount = 0;
            platformAmount = msg.value;
        }
        
        // 平台分配：30%销毁，50%开发者，20%建设者（基于平台金额）
        uint256 burnAmount = (platformAmount * BURN_SHARE_PERCENT) / PERCENT_DIVISOR;
        uint256 developerAmount = (platformAmount * DEVELOPER_SHARE_PERCENT) / PERCENT_DIVISOR;
        uint256 builderAmount = platformAmount - burnAmount - developerAmount;  // 剩余给建设者（20%）
        
        // 1. 邀请者返佣（30%，如果有）
        if (referrer != address(0) && referrerAmount > 0) {
            (bool referrerSuccess, ) = referrer.call{value: referrerAmount}("");
            require(referrerSuccess, "Failed to transfer to referrer");
        }
        
        // 2. Token回购销毁（平台金额的30%）
        (bool burnSuccess, ) = burnAddress.call{value: burnAmount}("");
        require(burnSuccess, "Failed to transfer burn amount");
        
        // 3. 开发者钱包（平台金额的50%）
        (bool developerSuccess, ) = developerWallet.call{value: developerAmount}("");
        require(developerSuccess, "Failed to transfer to developer");
        
        // 4. 建设者激励钱包（平台金额的20%）
        (bool builderSuccess, ) = builderWallet.call{value: builderAmount}("");
        require(builderSuccess, "Failed to transfer to builder");
        
        // 保存创建记录
        channelCreations[channelId] = ChannelCreationData({
            creator: msg.sender,
            referrer: referrer,
            totalAmount: msg.value,
            referrerAmount: referrerAmount,
            burnAmount: burnAmount,
            developerAmount: developerAmount,
            builderAmount: builderAmount,
            exists: true
        });
        
        emit ChannelCreated(
            channelId,
            msg.sender,
            referrer,
            msg.value,
            referrerAmount,
            burnAmount,
            developerAmount,
            builderAmount
        );
    }
    
    /**
     * @notice 执行Token回购并销毁（由后端或定时任务调用）
     * @param amount BNB/ETH金额
     * @dev 需要集成DEX进行swap，然后将Token发送到黑洞地址
     */
    function buybackAndBurn(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount must be greater than 0");
        require(address(this).balance >= amount, "Insufficient balance");
        
        // TODO: 集成DEX（如PancakeSwap）进行swap
        // 1. 将BNB/ETH swap为Token
        // 2. 将Token发送到黑洞地址（burnAddress）
        
        // 简化实现：直接转账到黑洞地址（假设黑洞地址可以接收BNB/ETH）
        (bool success, ) = burnAddress.call{value: amount}("");
        require(success, "Failed to transfer to burn address");
        
        emit TokenBurned("", amount, tokenContract);
    }
    
    /**
     * @notice 设置钱包地址（仅所有者）
     */
    function setBurnAddress(address _burnAddress) external onlyOwner {
        require(_burnAddress != address(0), "Burn address cannot be zero address");
        burnAddress = _burnAddress;
    }
    
    function setDeveloperWallet(address _developerWallet) external onlyOwner {
        require(_developerWallet != address(0), "Developer wallet cannot be zero address");
        developerWallet = _developerWallet;
    }
    
    function setBuilderWallet(address _builderWallet) external onlyOwner {
        require(_builderWallet != address(0), "Builder wallet cannot be zero address");
        builderWallet = _builderWallet;
    }
    
    function setTokenContract(address _tokenContract) external onlyOwner {
        require(_tokenContract != address(0), "Token contract cannot be zero address");
        tokenContract = _tokenContract;
    }
    
    /**
     * @notice 紧急提取（仅所有者，用于紧急情况）
     */
    function emergencyWithdraw() external onlyOwner {
        uint256 balance = address(this).balance;
        (bool success, ) = owner.call{value: balance}("");
        require(success, "Emergency withdraw failed");
    }
    
    // 接收ETH
    receive() external payable {}
}
