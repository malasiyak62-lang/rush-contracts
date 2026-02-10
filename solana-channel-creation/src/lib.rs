//! Solana Channel Creation Program
//! Native Solana program for channel creation fee distribution
//! Supports automatic fee splitting: 30% to referrer, 70% to platform
//!
//! Solana 频道创建程序
//! 原生 Solana 程序，用于频道创建费用分配
//! 支持自动费用分配：30%给邀请者，70%给平台
//!
//! Burn 地址说明：
//! - 如果已购买 Token，则进行 Burn（销毁）
//! - 如果未购买 Token，则发送到 Burn 专用钱包地址 23daoB1ACjnHQ3ycNx1K55VLvUNdGsLV2o4hr5ABDr1q

use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint,
    entrypoint::ProgramResult,
    msg,
    program_error::ProgramError,
    pubkey::Pubkey,
    sysvar::{rent::Rent, Sysvar},
};
use thiserror::Error;

/// Program entrypoint
/// 程序入口点
entrypoint!(process_instruction);

/// Instruction data structures
/// 指令数据结构
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub enum ChannelCreationInstruction {
    /// Create a new channel and pay creation fee
    /// 创建新频道并支付创建费用
    /// Accounts expected:
    /// 所需账户：
    /// 0. [writable, signer] Creator account (funds source)
    ///     [可写, 签名者] 创建者账户（资金源）
    /// 1. [writable] Channel creation PDA account (to be created)
    ///     [可写] 频道创建 PDA 账户（待创建）
    /// 2. [writable] Burn address (for token burn)
    ///     [可写] 黑洞地址（用于Token销毁）
    /// 3. [writable] Developer wallet account
    ///     [可写] 开发者钱包账户
    /// 4. [writable] Builder wallet account
    ///     [可写] 建设者激励钱包账户
    /// 5. [writable, optional] Referrer account (if has referrer, 30% goes here)
    ///     [可写, 可选] 邀请者账户（如果有邀请者，30%分配给邀请者）
    /// 6. [] System program
    ///     系统程序
    /// 7. [] Rent sysvar
    ///     租金系统变量
    CreateChannel {
        channel_id: String,        // Unique identifier for the channel / 频道唯一标识符
        amount: u64,                // Amount in lamports / 金额（lamports）
        has_referrer: bool,         // Whether referrer account is provided / 是否提供邀请者账户
    },
    /// Claim referrer fee (when referrer didn't have wallet address initially)
    /// 领取邀请者手续费（当邀请者初始没有钱包地址时）
    /// Accounts expected:
    /// 所需账户：
    /// 0. [writable, signer] Referrer account
    ///     [可写, 签名者] 邀请者账户
    /// 1. [writable] Channel creation PDA account
    ///     [可写] 频道创建 PDA 账户
    /// 2. [] Clock sysvar
    ///     时钟系统变量
    ClaimReferrerFee {
        channel_id: String,        // Unique identifier for the channel / 频道唯一标识符
    },
}

/// Channel creation account data structure
/// 频道创建账户数据结构
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct ChannelCreationData {
    pub creator: Pubkey,          // Creator's public key / 创建者的公钥
    pub total_amount: u64,        // Total amount in lamports / 总金额（lamports）
    pub burn_amount: u64,          // Token burn amount in lamports / Token销毁金额（lamports）
    pub developer_amount: u64,     // Developer amount in lamports / 开发者金额（lamports）
    pub builder_amount: u64,       // Builder incentive amount in lamports / 建设者激励金额（lamports）
    pub referrer_amount: u64,      // Referrer amount in lamports (0 if no referrer) / 邀请者金额（lamports）（无邀请者时为0）
    pub channel_id: String,       // Unique channel identifier / 唯一频道标识符
}

impl ChannelCreationData {
    /// Maximum length of channel ID string
    /// 频道 ID 字符串的最大长度
    pub const MAX_CHANNEL_ID_LEN: usize = 64;
    
    /// Calculate required account size
    /// 计算所需账户大小
    pub fn required_account_size() -> usize {
        32 +                    // creator: Pubkey
        8 +                    // total_amount: u64
        8 +                    // burn_amount: u64
        8 +                    // developer_amount: u64
        8 +                    // builder_amount: u64
        8 +                    // referrer_amount: u64
        4 + Self::MAX_CHANNEL_ID_LEN  // channel_id: String (4 bytes for length + max string length)
    }
}

/// Custom program errors
/// 自定义程序错误
#[derive(Error, Debug, Copy, Clone)]
pub enum ChannelCreationError {
    #[error("Invalid instruction")]
    InvalidInstruction,
    #[error("Channel ID too long")]
    ChannelIdTooLong,
    #[error("Invalid amount")]
    InvalidAmount,
    #[error("Channel already exists")]
    ChannelAlreadyExists,
    #[error("Channel does not exist")]
    ChannelDoesNotExist,
}

impl From<ChannelCreationError> for ProgramError {
    fn from(e: ChannelCreationError) -> Self {
        ProgramError::Custom(e as u32)
    }
}

/// Derive PDA (Program Derived Address) for channel creation account
/// 派生频道创建账户的 PDA（程序派生地址）
pub fn get_channel_creation_pda(program_id: &Pubkey, channel_id: &str) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[b"channel_creation", channel_id.as_bytes()],
        program_id,
    )
}

/// Process instruction - Main entry point for all program instructions
pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let instruction = ChannelCreationInstruction::try_from_slice(instruction_data)
        .map_err(|_| ChannelCreationError::InvalidInstruction)?;

    match instruction {
        ChannelCreationInstruction::CreateChannel {
            channel_id,
            amount,
            has_referrer,
        } => create_channel(
            program_id,
            accounts,
            channel_id,
            amount,
            has_referrer,
        ),
        ChannelCreationInstruction::ClaimReferrerFee { .. } => {
            // TODO: Implement referrer fee claiming
            // 待实现：邀请者手续费领取功能
            Err(ChannelCreationError::InvalidInstruction.into())
        }
    }
}

/// Create a new channel and pay creation fee
fn create_channel(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    channel_id: String,
    amount: u64,
    has_referrer: bool,
) -> ProgramResult {
    msg!("Creating channel: {}, has_referrer: {}", channel_id, has_referrer);

    let account_info_iter = &mut accounts.iter();
    let creator_info = next_account_info(account_info_iter)?;
    let channel_creation_info = next_account_info(account_info_iter)?;
    let burn_info = next_account_info(account_info_iter)?;
    let developer_info = next_account_info(account_info_iter)?;
    let builder_info = next_account_info(account_info_iter)?;
    
    // Referrer account is optional
    let referrer_info_opt = if has_referrer {
        Some(next_account_info(account_info_iter)?)
    } else {
        None
    };
    
    let system_program = next_account_info(account_info_iter)?;
    let _rent_sysvar = next_account_info(account_info_iter)?;

    // Validate inputs
    if channel_id.len() > ChannelCreationData::MAX_CHANNEL_ID_LEN {
        return Err(ChannelCreationError::ChannelIdTooLong.into());
    }
    if amount == 0 {
        return Err(ChannelCreationError::InvalidAmount.into());
    }

    // Verify creator is signer
    if !creator_info.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }

    // Derive PDA (need bump_seed for signing)
    // 派生PDA（需要bump_seed用于签名）
    let (expected_pda, bump_seed) = get_channel_creation_pda(program_id, &channel_id);
    if *channel_creation_info.key != expected_pda {
        return Err(ProgramError::InvalidAccountData);
    }

    // Check if channel already exists
    if channel_creation_info.data.borrow().len() > 0 {
        return Err(ChannelCreationError::ChannelAlreadyExists.into());
    }

    // Calculate revenue distribution
    let (referrer_amount, platform_amount) = if has_referrer {
        // With referrer: 30% to referrer, 70% to platform
        // 有邀请者：30%给邀请者，70%给平台
        let referrer_amt = (amount * 30) / 100;
        let platform_amt = amount - referrer_amt;
        (referrer_amt, platform_amt)
    } else {
        // Without referrer: 100% to platform
        // 无邀请者：100%给平台
        (0, amount)
    };

    // Platform distribution: 30% burn, 50% developer, 20% builder (of platform_amount)
    // 平台分配：30%销毁，50%开发者，20%建设者（基于平台金额）
    let burn_amount = (platform_amount * 30) / 100;
    let developer_amount = (platform_amount * 50) / 100;
    let builder_amount = platform_amount - burn_amount - developer_amount;  // 剩余给建设者（20%）

    // Create channel creation account if it doesn't exist
    // 如果PDA账户不存在，先创建它
    let rent = Rent::get()?;
    let required_lamports = rent.minimum_balance(ChannelCreationData::required_account_size());
    let account_size = ChannelCreationData::required_account_size();
    
    // Check if account exists
    // 检查账户是否存在
    if channel_creation_info.lamports() == 0 {
        // Account doesn't exist, create it using invoke_signed
        // 账户不存在，使用 invoke_signed 创建
        let total_needed = required_lamports + amount;
        
        // Check creator balance
        // 检查创建者余额
        if creator_info.lamports() < total_needed {
            return Err(ProgramError::InsufficientFunds);
        }
        
        // Prepare seeds for PDA signing
        // 准备PDA签名种子
        let seeds = &[b"channel_creation", channel_id.as_bytes(), &[bump_seed]];
        let signers = &[&seeds[..]];
        
        // Create the PDA account with rent + amount
        // 创建PDA账户（租金 + 金额）
        solana_program::program::invoke_signed(
            &solana_program::system_instruction::create_account(
                creator_info.key,
                channel_creation_info.key,
                total_needed,
                account_size as u64,
                program_id,
            ),
            &[
                creator_info.clone(),
                channel_creation_info.clone(),
                system_program.clone(),
            ],
            signers,
        )?;
    } else {
        // Account exists, transfer lamports
        // 账户已存在，转账lamports
        if creator_info.lamports() < amount + required_lamports {
            return Err(ProgramError::InsufficientFunds);
        }
        
        // Transfer lamports from creator to channel creation account
        // 从创建者转账lamports到频道创建账户
        **creator_info.try_borrow_mut_lamports()? -= amount;
        **channel_creation_info.try_borrow_mut_lamports()? += required_lamports;
    }

    // Transfer referrer amount (30% if has referrer)
    if has_referrer && referrer_amount > 0 {
        if let Some(ref referrer_info) = referrer_info_opt {
            **channel_creation_info.try_borrow_mut_lamports()? -= referrer_amount;
            **referrer_info.try_borrow_mut_lamports()? += referrer_amount;
            msg!("Transferred {} lamports to referrer", referrer_amount);
        }
    }

    // Transfer burn amount to burn address
    **channel_creation_info.try_borrow_mut_lamports()? -= burn_amount;
    **burn_info.try_borrow_mut_lamports()? += burn_amount;

    // Transfer developer amount to developer wallet
    **channel_creation_info.try_borrow_mut_lamports()? -= developer_amount;
    **developer_info.try_borrow_mut_lamports()? += developer_amount;

    // Transfer builder amount to builder wallet
    **channel_creation_info.try_borrow_mut_lamports()? -= builder_amount;
    **builder_info.try_borrow_mut_lamports()? += builder_amount;

    // Initialize channel creation data
    let channel_data = ChannelCreationData {
        creator: *creator_info.key,
        total_amount: amount,
        burn_amount,
        developer_amount,
        builder_amount,
        referrer_amount,
        channel_id: channel_id.clone(),
    };

    // Serialize and store data
    channel_data.serialize(&mut &mut channel_creation_info.data.borrow_mut()[..])?;

    if has_referrer {
        msg!(
            "Channel created: channel_id={}, creator={}, amount={}, referrer={} (30%), burn={} (21%), developer={} (35%), builder={} (14%)",
            channel_id,
            creator_info.key,
            amount,
            referrer_amount,
            burn_amount,
            developer_amount,
            builder_amount
        );
    } else {
        msg!(
            "Channel created: channel_id={}, creator={}, amount={}, burn={} (30%), developer={} (50%), builder={} (20%)",
            channel_id,
            creator_info.key,
            amount,
            burn_amount,
            developer_amount,
            builder_amount
        );
    }

    Ok(())
}
