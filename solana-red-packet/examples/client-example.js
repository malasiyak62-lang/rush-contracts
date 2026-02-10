/**
 * Example client code for interacting with Solana Red Packet Program
 * This is a reference implementation showing how to use the program
 */

const {
  Connection,
  PublicKey,
  Keypair,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  SYSVAR_RENT_PUBKEY,
  SYSVAR_CLOCK_PUBKEY,
} = require('@solana/web3.js');
const { serialize, deserialize } = require('borsh');

// Program ID (replace with your deployed program ID)
const PROGRAM_ID = new PublicKey('YOUR_PROGRAM_ID_HERE');

// Instruction variants
const INSTRUCTION_VARIANTS = {
  CreateRedPacket: 0,
  ClaimRedPacket: 1,
  RefundExpired: 2,
};

// Instruction schema for serialization
const CreateRedPacketSchema = new Map([
  [
    'CreateRedPacket',
    {
      kind: 'struct',
      fields: [
        ['variant', 'u8'],
        ['packet_id', 'string'],
        ['num_recipients', 'u32'],
        ['randomized', 'u8'], // 0 or 1
        ['deadline', 'i64'],
        ['amount', 'u64'],
      ],
    },
  ],
]);

const ClaimRedPacketSchema = new Map([
  [
    'ClaimRedPacket',
    {
      kind: 'struct',
      fields: [
        ['variant', 'u8'],
        ['packet_id', 'string'],
      ],
    },
  ],
]);

const RefundExpiredSchema = new Map([
  [
    'RefundExpired',
    {
      kind: 'struct',
      fields: [
        ['variant', 'u8'],
        ['packet_id', 'string'],
      ],
    },
  ],
]);

/**
 * Derive PDA for red packet account
 */
function getRedPacketPda(packetId) {
  const [pda, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from('red_packet'), Buffer.from(packetId)],
    PROGRAM_ID
  );
  return { pda, bump };
}

/**
 * Create a red packet
 */
async function createRedPacket(
  connection,
  creator,
  packetId,
  numRecipients,
  randomized,
  deadline,
  amountLamports
) {
  const { pda: redPacketPda } = getRedPacketPda(packetId);

  // Calculate account size
  const packetIdLen = packetId.length;
  const accountSize =
    32 + // creator: Pubkey
    8 + // total_amount: u64
    8 + // remaining_amount: u64
    4 + // num_recipients: u32
    4 + // claimed_count: u32
    1 + // randomized: bool
    8 + // deadline: i64
    4 + packetIdLen + // packet_id: String
    4 + 32 * numRecipients; // claimers: Vec<Pubkey>

  // Get rent exemption
  const rent = await connection.getMinimumBalanceForRentExemption(accountSize);
  const totalNeeded = rent + amountLamports;

  // Serialize instruction
  const instructionData = {
    variant: INSTRUCTION_VARIANTS.CreateRedPacket,
    packet_id: packetId,
    num_recipients: numRecipients,
    randomized: randomized ? 1 : 0,
    deadline: deadline,
    amount: amountLamports,
  };

  const data = serialize(CreateRedPacketSchema, instructionData);

  // Create transaction
  const transaction = new Transaction().add(
    new TransactionInstruction({
      keys: [
        { pubkey: creator.publicKey, isSigner: true, isWritable: true },
        { pubkey: redPacketPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      programId: PROGRAM_ID,
      data: Buffer.from(data),
    })
  );

  // Send transaction
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [creator],
    { commitment: 'confirmed' }
  );

  console.log('Red packet created:', signature);
  return { signature, redPacketPda };
}

/**
 * Claim a red packet
 */
async function claimRedPacket(connection, claimer, packetId) {
  const { pda: redPacketPda } = getRedPacketPda(packetId);

  // Serialize instruction
  const instructionData = {
    variant: INSTRUCTION_VARIANTS.ClaimRedPacket,
    packet_id: packetId,
  };

  const data = serialize(ClaimRedPacketSchema, instructionData);

  // Create transaction
  const transaction = new Transaction().add(
    new TransactionInstruction({
      keys: [
        { pubkey: claimer.publicKey, isSigner: true, isWritable: true },
        { pubkey: redPacketPda, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      ],
      programId: PROGRAM_ID,
      data: Buffer.from(data),
    })
  );

  // Send transaction
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [claimer],
    { commitment: 'confirmed' }
  );

  console.log('Red packet claimed:', signature);
  return signature;
}

/**
 * Refund expired red packet
 */
async function refundExpired(connection, creator, packetId) {
  const { pda: redPacketPda } = getRedPacketPda(packetId);

  // Serialize instruction
  const instructionData = {
    variant: INSTRUCTION_VARIANTS.RefundExpired,
    packet_id: packetId,
  };

  const data = serialize(RefundExpiredSchema, instructionData);

  // Create transaction
  const transaction = new Transaction().add(
    new TransactionInstruction({
      keys: [
        { pubkey: creator.publicKey, isSigner: true, isWritable: true },
        { pubkey: redPacketPda, isSigner: false, isWritable: true },
        { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      ],
      programId: PROGRAM_ID,
      data: Buffer.from(data),
    })
  );

  // Send transaction
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [creator],
    { commitment: 'confirmed' }
  );

  console.log('Red packet refunded:', signature);
  return signature;
}

/**
 * Example usage
 */
async function main() {
  // Connect to testnet
  const connection = new Connection('https://api.testnet.solana.com', 'confirmed');

  // Load keypairs (in production, use secure key management)
  const creator = Keypair.generate(); // Replace with your keypair
  const claimer = Keypair.generate(); // Replace with your keypair

  // Example: Create a red packet
  const packetId = 'test-packet-123';
  const numRecipients = 5;
  const randomized = true;
  const deadline = Math.floor(Date.now() / 1000) + 86400; // 24 hours from now
  const amountLamports = 1_000_000_000; // 1 SOL

  try {
    // Create red packet
    const { redPacketPda } = await createRedPacket(
      connection,
      creator,
      packetId,
      numRecipients,
      randomized,
      deadline,
      amountLamports
    );

    console.log('Red packet PDA:', redPacketPda.toString());

    // Claim red packet
    await claimRedPacket(connection, claimer, packetId);

    // After deadline, refund expired packet
    // await refundExpired(connection, creator, packetId);
  } catch (error) {
    console.error('Error:', error);
  }
}

// Run example
if (require.main === module) {
  main().catch(console.error);
}

module.exports = {
  createRedPacket,
  claimRedPacket,
  refundExpired,
  getRedPacketPda,
};
