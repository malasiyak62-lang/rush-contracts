//! Solana Red Packet Program
//! Native Solana program for red packet (red envelope) distribution
//! Supports creating red packets, claiming, and refunding expired packets
//!
//! Solana 红包程序
//! 原生 Solana 程序，用于红包（红包）分发
//! 支持创建红包、领取红包和退还过期红包

use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint,
    entrypoint::ProgramResult,
    msg,
    program_error::ProgramError,
    pubkey::Pubkey,
    sysvar::{clock::Clock, rent::Rent, Sysvar},
};
use thiserror::Error;

/// Program entrypoint
/// 程序入口点
entrypoint!(process_instruction);

/// Instruction data structures
/// 指令数据结构
/// Defines all possible instructions that can be executed by the program
/// 定义程序可以执行的所有指令
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub enum RedPacketInstruction {
    /// Create a new red packet
    /// 创建新红包
    /// Accounts expected:
    /// 所需账户：
    /// 0. [writable, signer] Creator account (funds source)
    ///     [可写, 签名者] 创建者账户（资金源）
    /// 1. [writable] Red packet PDA account (to be created)
    ///     [可写] 红包 PDA 账户（待创建）
    /// 2. [] System program
    ///     系统程序
    /// 3. [] Rent sysvar
    ///     租金系统变量
    CreateRedPacket {
        packet_id: String,        // Unique identifier for the red packet / 红包唯一标识符
        num_recipients: u32,      // Number of recipients / 接收者数量
        randomized: bool,         // Whether to use random distribution / 是否使用随机分配
        deadline: i64,            // Expiration timestamp / 过期时间戳
        amount: u64,              // Amount in lamports (excluding rent) / 金额（lamports，不包括租金）
    },
    /// Claim a red packet
    /// 领取红包
    /// Accounts expected:
    /// 所需账户：
    /// 0. [writable, signer] Claimer account
    ///     [可写, 签名者] 领取者账户
    /// 1. [writable] Red packet PDA account
    ///     [可写] 红包 PDA 账户
    /// 2. [] Clock sysvar
    ///     时钟系统变量
    ClaimRedPacket {
        packet_id: String,        // Unique identifier for the red packet / 红包唯一标识符
    },
    /// Refund expired red packet to creator
    /// 将过期的红包退还给创建者
    /// Accounts expected:
    /// 所需账户：
    /// 0. [signer] Creator account
    ///     [签名者] 创建者账户
    /// 1. [writable] Red packet PDA account
    ///     [可写] 红包 PDA 账户
    /// 2. [] Clock sysvar
    ///     时钟系统变量
    RefundExpired {
        packet_id: String,        // Unique identifier for the red packet / 红包唯一标识符
    },
}

/// Red packet account data structure
/// 红包账户数据结构
/// Stores all information about a red packet on-chain
/// 在链上存储红包的所有信息
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct RedPacketData {
    pub creator: Pubkey,          // Creator's public key / 创建者的公钥
    pub total_amount: u64,        // Total amount in lamports / 总金额（lamports）
    pub remaining_amount: u64,    // Remaining amount in lamports / 剩余金额（lamports）
    pub num_recipients: u32,      // Total number of recipients / 接收者总数
    pub claimed_count: u32,       // Number of claims made / 已领取次数
    pub randomized: bool,         // Whether distribution is randomized / 分配是否随机
    pub deadline: i64,            // Expiration timestamp / 过期时间戳
    pub packet_id: String,        // Unique packet identifier / 唯一红包标识符
    pub claimers: Vec<Pubkey>,     // List of claimer public keys / 领取者公钥列表
}

impl RedPacketData {
    /// Maximum length of packet ID string
    /// 红包 ID 字符串的最大长度
    pub const MAX_PACKET_ID_LEN: usize = 64;
    
    /// Maximum number of claimers allowed
    /// 允许的最大领取者数量
    pub const MAX_CLAIMERS: usize = 1000;

    /// Calculate the size of the account data in bytes
    /// 计算账户数据的字节大小
    /// This is used to determine the rent-exempt minimum balance
    /// 用于确定免租金最低余额
    pub fn calculate_size(packet_id_len: usize, max_claimers: usize) -> usize {
        32 + // creator: Pubkey (32 bytes) / 创建者公钥（32 字节）
        8 +  // total_amount: u64 (8 bytes) / 总金额（8 字节）
        8 +  // remaining_amount: u64 (8 bytes) / 剩余金额（8 字节）
        4 +  // num_recipients: u32 (4 bytes) / 接收者数量（4 字节）
        4 +  // claimed_count: u32 (4 bytes) / 已领取次数（4 字节）
        1 +  // randomized: bool (1 byte) / 是否随机（1 字节）
        8 +  // deadline: i64 (8 bytes) / 过期时间（8 字节）
        4 + packet_id_len + // packet_id: String (4 bytes length + string) / 红包 ID（4 字节长度 + 字符串）
        4 + (32 * max_claimers) // claimers: Vec<Pubkey> (4 bytes length + pubkeys) / 领取者列表（4 字节长度 + 公钥数组）
    }

    /// Create a new red packet data instance
    /// 创建新的红包数据实例
    /// Initializes all fields with default values
    /// 使用默认值初始化所有字段
    pub fn new(
        creator: Pubkey,          // Creator's public key / 创建者公钥
        total_amount: u64,        // Total amount in lamports / 总金额（lamports）
        num_recipients: u32,      // Number of recipients / 接收者数量
        randomized: bool,         // Random distribution flag / 随机分配标志
        deadline: i64,            // Expiration timestamp / 过期时间戳
        packet_id: String,        // Unique packet ID / 唯一红包 ID
    ) -> Self {
        Self {
            creator,
            total_amount,
            remaining_amount: total_amount,  // Initially equals total / 初始等于总额
            num_recipients,
            claimed_count: 0,                // No claims yet / 尚未领取
            randomized,
            deadline,
            packet_id,
            claimers: Vec::new(),            // Empty claimers list / 空的领取者列表
        }
    }
}

/// Program errors
/// 程序错误类型
/// All possible error conditions that can occur during program execution
/// 程序执行过程中可能出现的所有错误条件
#[derive(Error, Debug, Copy, Clone)]
pub enum RedPacketError {
    #[error("Invalid instruction")]
    InvalidInstruction,           // Invalid instruction format / 无效的指令格式
    
    #[error("Red packet does not exist")]
    RedPacketNotFound,             // Red packet not found / 红包不存在
    
    #[error("Red packet already exists")]
    RedPacketAlreadyExists,        // Red packet already created / 红包已存在
    
    #[error("Already claimed")]
    AlreadyClaimed,                // User already claimed this packet / 用户已领取过此红包
    
    #[error("Red packet is fully claimed")]
    FullyClaimed,                 // All recipients have claimed / 所有接收者已领取
    
    #[error("Red packet has expired")]
    Expired,                      // Red packet deadline passed / 红包已过期
    
    #[error("No remaining amount")]
    NoRemainingAmount,            // No funds left to claim / 没有剩余金额可领取
    
    #[error("Invalid amount")]
    InvalidAmount,                // Invalid amount specified / 指定的金额无效
    
    #[error("Invalid number of recipients")]
    InvalidNumRecipients,         // Invalid recipient count / 无效的接收者数量
    
    #[error("Invalid deadline")]
    InvalidDeadline,              // Invalid expiration time / 无效的过期时间
    
    #[error("Unauthorized")]
    Unauthorized,                // Unauthorized operation / 未授权的操作
    
    #[error("Packet ID too long")]
    PacketIdTooLong,             // Packet ID exceeds maximum length / 红包 ID 超过最大长度
    
    #[error("Too many claimers")]
    TooManyClaimers,             // Exceeds maximum claimers limit / 超过最大领取者限制
}

/// Convert RedPacketError to ProgramError
/// 将 RedPacketError 转换为 ProgramError
impl From<RedPacketError> for ProgramError {
    fn from(e: RedPacketError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

/// Derive PDA (Program Derived Address) for red packet account
/// 派生红包账户的 PDA（程序派生地址）
/// PDAs are deterministic addresses derived from seeds and program ID
/// PDA 是从种子和程序 ID 派生的确定性地址
/// 
/// # Arguments
/// * `program_id` - The program's public key / 程序的公钥
/// * `packet_id` - Unique packet identifier / 唯一红包标识符
/// 
/// # Returns
/// Tuple of (PDA public key, bump seed) / 返回 (PDA 公钥, bump 种子) 元组
pub fn get_red_packet_pda(program_id: &Pubkey, packet_id: &str) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[b"red_packet", packet_id.as_bytes()],  // Seeds: "red_packet" + packet_id / 种子："red_packet" + 红包ID
        program_id,
    )
}

/// Process instruction - Main entry point for all program instructions
/// 处理指令 - 所有程序指令的主入口点
/// This function is called by the Solana runtime for every instruction
/// 此函数由 Solana 运行时为每个指令调用
/// 
/// # Arguments
/// * `program_id` - The program's public key / 程序的公钥
/// * `accounts` - Array of account information / 账户信息数组
/// * `instruction_data` - Serialized instruction data / 序列化的指令数据
/// 
/// # Returns
/// ProgramResult indicating success or failure / 返回表示成功或失败的 ProgramResult
pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    // Deserialize instruction data / 反序列化指令数据
    let instruction = RedPacketInstruction::try_from_slice(instruction_data)
        .map_err(|_| RedPacketError::InvalidInstruction)?;

    // Route to appropriate handler based on instruction type
    // 根据指令类型路由到相应的处理函数
    match instruction {
        RedPacketInstruction::CreateRedPacket {
            packet_id,
            num_recipients,
            randomized,
            deadline,
            amount,
        } => create_red_packet(
            program_id,
            accounts,
            packet_id,
            num_recipients,
            randomized,
            deadline,
            amount,
        ),
        RedPacketInstruction::ClaimRedPacket { packet_id } => {
            claim_red_packet(program_id, accounts, packet_id)
        }
        RedPacketInstruction::RefundExpired { packet_id } => {
            refund_expired(program_id, accounts, packet_id)
        }
    }
}

/// Create a new red packet
fn create_red_packet(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    packet_id: String,
    num_recipients: u32,
    randomized: bool,
    deadline: i64,
    amount: u64,
) -> ProgramResult {
    msg!("Creating red packet: {}", packet_id);

    let account_info_iter = &mut accounts.iter();
    let creator_info = next_account_info(account_info_iter)?;
    let red_packet_info = next_account_info(account_info_iter)?;
    let system_program = next_account_info(account_info_iter)?;
    let rent_sysvar = next_account_info(account_info_iter)?;

    // Validate inputs
    if packet_id.len() > RedPacketData::MAX_PACKET_ID_LEN {
        return Err(RedPacketError::PacketIdTooLong.into());
    }
    if num_recipients == 0 || num_recipients > RedPacketData::MAX_CLAIMERS as u32 {
        return Err(RedPacketError::InvalidNumRecipients.into());
    }

    // Get clock to validate deadline
    let clock = Clock::get()?;
    if deadline <= clock.unix_timestamp {
        return Err(RedPacketError::InvalidDeadline.into());
    }

    // Derive PDA
    let (expected_pda, bump_seed) = get_red_packet_pda(program_id, &packet_id);
    if *red_packet_info.key != expected_pda {
        return Err(ProgramError::InvalidArgument);
    }

    // Calculate account size
    let account_size = RedPacketData::calculate_size(packet_id.len(), num_recipients as usize);
    let rent = Rent::from_account_info(rent_sysvar)?;
    let rent_lamports = rent.minimum_balance(account_size);

    // Check if account already exists
    if red_packet_info.lamports() > 0 {
        // Account exists, check if it's already initialized
        if red_packet_info.data.borrow().len() >= account_size {
            return Err(RedPacketError::RedPacketAlreadyExists.into());
        }
    }

    // Prepare seeds for PDA
    let seeds = &[b"red_packet", packet_id.as_bytes(), &[bump_seed]];
    let signers = &[&seeds[..]];

    // Validate amount
    if amount == 0 {
        return Err(RedPacketError::InvalidAmount.into());
    }

    // Check creator balance
    let creator_balance = creator_info.lamports();
    let total_needed = rent_lamports + amount;
    if creator_balance < total_needed {
        return Err(RedPacketError::InvalidAmount.into());
    }

    // Create the PDA account with rent + amount
    solana_program::program::invoke_signed(
        &solana_program::system_instruction::create_account(
            creator_info.key,
            red_packet_info.key,
            total_needed,
            account_size as u64,
            program_id,
        ),
        &[
            creator_info.clone(),
            red_packet_info.clone(),
            system_program.clone(),
        ],
        signers,
    )?;

    // Initialize red packet data
    let red_packet_data = RedPacketData::new(
        *creator_info.key,
        amount,
        num_recipients,
        randomized,
        deadline,
        packet_id.clone(),
    );

    // Serialize and save data
    red_packet_data.serialize(&mut &mut red_packet_info.data.borrow_mut()[..])?;

    msg!(
        "Red packet created: {} with {} lamports for {} recipients",
        packet_id,
        amount,
        num_recipients
    );

    Ok(())
}

/// Claim a red packet
/// 领取红包
/// Allows a user to claim their portion of the red packet
/// 允许用户领取红包中的一部分
/// 
/// # Arguments
/// * `program_id` - The program's public key / 程序的公钥
/// * `accounts` - Array of account information / 账户信息数组
/// * `packet_id` - Unique packet identifier / 唯一红包标识符
fn claim_red_packet(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    packet_id: String,
) -> ProgramResult {
    msg!("Claiming red packet: {}", packet_id);

    // Extract account information / 提取账户信息
    let account_info_iter = &mut accounts.iter();
    let claimer_info = next_account_info(account_info_iter)?;       // Claimer account / 领取者账户
    let red_packet_info = next_account_info(account_info_iter)?;    // Red packet PDA account / 红包 PDA 账户
    let clock_sysvar = next_account_info(account_info_iter)?;       // Clock sysvar / 时钟系统变量

    // Verify PDA matches expected address / 验证 PDA 是否匹配预期地址
    let (expected_pda, _) = get_red_packet_pda(program_id, &packet_id);
    if *red_packet_info.key != expected_pda {
        return Err(ProgramError::InvalidArgument);
    }

    // Deserialize red packet data / 反序列化红包数据
    let mut red_packet_data = RedPacketData::try_from_slice(&red_packet_info.data.borrow())?;

    // Validate claim / 验证领取请求
    if red_packet_data.creator == Pubkey::default() {
        return Err(RedPacketError::RedPacketNotFound.into());
    }

    // Check if already claimed / 检查是否已领取
    if red_packet_data.claimers.contains(claimer_info.key) {
        return Err(RedPacketError::AlreadyClaimed.into());
    }

    // Check if fully claimed / 检查是否已全部领取
    if red_packet_data.claimed_count >= red_packet_data.num_recipients {
        return Err(RedPacketError::FullyClaimed.into());
    }

    // Check if expired / 检查是否过期
    let clock = Clock::from_account_info(clock_sysvar)?;
    if clock.unix_timestamp > red_packet_data.deadline {
        return Err(RedPacketError::Expired.into());
    }

    // Check if has remaining amount / 检查是否有剩余金额
    if red_packet_data.remaining_amount == 0 {
        return Err(RedPacketError::NoRemainingAmount.into());
    }

    // Calculate claim amount based on distribution type
    // 根据分配类型计算领取金额
    let claim_amount = calculate_claim_amount(
        &red_packet_data,
        claimer_info.key,
        &packet_id,
    )?;

    // Update red packet data / 更新红包数据
    red_packet_data.remaining_amount = red_packet_data
        .remaining_amount
        .checked_sub(claim_amount)
        .ok_or(RedPacketError::InvalidAmount)?;
    red_packet_data.claimed_count += 1;
    red_packet_data.claimers.push(*claimer_info.key);

    // Check claimers limit / 检查领取者数量限制
    if red_packet_data.claimers.len() > RedPacketData::MAX_CLAIMERS {
        return Err(RedPacketError::TooManyClaimers.into());
    }

    // Transfer SOL to claimer / 将 SOL 转账给领取者
    **red_packet_info.try_borrow_mut_lamports()? -= claim_amount;
    **claimer_info.try_borrow_mut_lamports()? += claim_amount;

    // Save updated data / 保存更新后的数据
    red_packet_data.serialize(&mut &mut red_packet_info.data.borrow_mut()[..])?;

    msg!(
        "Red packet claimed: {} by {} for {} lamports (remaining: {})",
        packet_id,
        claimer_info.key,
        claim_amount,
        red_packet_data.remaining_amount
    );

    Ok(())
}

/// Calculate claim amount (randomized or equal distribution)
/// 计算领取金额（随机或平均分配）
/// Determines how much SOL the claimer should receive
/// 确定领取者应该收到多少 SOL
/// 
/// # Arguments
/// * `red_packet_data` - Current red packet data / 当前红包数据
/// * `claimer` - Claimer's public key / 领取者的公钥
/// * `packet_id` - Packet identifier / 红包标识符
/// 
/// # Returns
/// Claim amount in lamports / 返回领取金额（lamports）
fn calculate_claim_amount(
    red_packet_data: &RedPacketData,
    claimer: &Pubkey,
    packet_id: &str,
) -> Result<u64, ProgramError> {
    let remaining_recipients = red_packet_data.num_recipients - red_packet_data.claimed_count;

    if red_packet_data.randomized {
        // Random distribution / 随机分配
        if remaining_recipients == 1 {
            // Last claimer gets all remaining / 最后一个领取者获得所有剩余金额
            Ok(red_packet_data.remaining_amount)
        } else {
            // Generate pseudo-random number based on account data
            // 基于账户数据生成伪随机数
            let seed = [
                claimer.as_ref(),                                    // Claimer's pubkey / 领取者公钥
                packet_id.as_bytes(),                                // Packet ID / 红包 ID
                &red_packet_data.claimed_count.to_le_bytes(),        // Claim count / 领取次数
            ]
            .concat();

            // Simple hash-based random (0.1 to 1.9 multiplier)
            // 基于简单哈希的随机数（0.1 到 1.9 的倍数）
            // Use a simple hash function based on seed bytes
            // 使用基于种子字节的简单哈希函数
            let mut hash: u64 = 0;
            for (i, &byte) in seed.iter().enumerate() {
                hash = hash.wrapping_add((byte as u64) << ((i % 8) * 8));
            }
            let random_value = (hash % 18000) + 1000; // 0.1 to 1.9 (scaled by 10000) / 0.1 到 1.9（按 10000 缩放）

            let base_amount = red_packet_data.remaining_amount / remaining_recipients as u64;
            let amount = (base_amount * random_value) / 10000;

            // Ensure minimum 1 lamport and maximum that leaves enough for others
            // 确保最少 1 lamport，最多为其他领取者留出足够金额
            let min_amount = 1;
            let max_amount = red_packet_data
                .remaining_amount
                .saturating_sub((remaining_recipients - 1) as u64);

            Ok(amount.max(min_amount).min(max_amount))
        }
    } else {
        // Equal distribution / 平均分配
        Ok(red_packet_data.remaining_amount / remaining_recipients as u64)
    }
}

/// Refund expired red packet to creator
/// 将过期的红包退还给创建者
/// Allows the creator to reclaim remaining funds after expiration
/// 允许创建者在过期后收回剩余资金
/// 
/// # Arguments
/// * `program_id` - The program's public key / 程序的公钥
/// * `accounts` - Array of account information / 账户信息数组
/// * `packet_id` - Unique packet identifier / 唯一红包标识符
fn refund_expired(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    packet_id: String,
) -> ProgramResult {
    msg!("Refunding expired red packet: {}", packet_id);

    // Extract account information / 提取账户信息
    let account_info_iter = &mut accounts.iter();
    let creator_info = next_account_info(account_info_iter)?;       // Creator account / 创建者账户
    let red_packet_info = next_account_info(account_info_iter)?;    // Red packet PDA account / 红包 PDA 账户
    let clock_sysvar = next_account_info(account_info_iter)?;       // Clock sysvar / 时钟系统变量

    // Verify PDA matches expected address / 验证 PDA 是否匹配预期地址
    let (expected_pda, _) = get_red_packet_pda(program_id, &packet_id);
    if *red_packet_info.key != expected_pda {
        return Err(ProgramError::InvalidArgument);
    }

    // Deserialize red packet data / 反序列化红包数据
    let mut red_packet_data = RedPacketData::try_from_slice(&red_packet_info.data.borrow())?;

    // Validate / 验证
    if red_packet_data.creator == Pubkey::default() {
        return Err(RedPacketError::RedPacketNotFound.into());
    }

    // Check authorization - only creator can refund / 检查授权 - 只有创建者可以退款
    if *creator_info.key != red_packet_data.creator {
        return Err(RedPacketError::Unauthorized.into());
    }

    // Check if expired (must be expired to refund)
    // 检查是否过期（必须过期才能退款）
    let clock = Clock::from_account_info(clock_sysvar)?;
    if clock.unix_timestamp <= red_packet_data.deadline {
        return Err(RedPacketError::InvalidDeadline.into());
    }

    // Check if has remaining amount / 检查是否有剩余金额
    if red_packet_data.remaining_amount == 0 {
        return Err(RedPacketError::NoRemainingAmount.into());
    }

    let refund_amount = red_packet_data.remaining_amount;
    red_packet_data.remaining_amount = 0;

    // Transfer remaining SOL back to creator
    // 将剩余 SOL 转回给创建者
    **red_packet_info.try_borrow_mut_lamports()? -= refund_amount;
    **creator_info.try_borrow_mut_lamports()? += refund_amount;

    // Save updated data / 保存更新后的数据
    red_packet_data.serialize(&mut &mut red_packet_info.data.borrow_mut()[..])?;

    msg!(
        "Red packet refunded: {} to {} for {} lamports",
        packet_id,
        creator_info.key,
        refund_amount
    );

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Test red packet data size calculation
    /// 测试红包数据大小计算
    #[test]
    fn test_red_packet_data_size() {
        let size = RedPacketData::calculate_size(32, 100);
        assert!(size > 0);
    }
}
