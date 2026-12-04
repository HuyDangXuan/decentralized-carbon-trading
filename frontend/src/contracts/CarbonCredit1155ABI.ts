/**
 * Full ABI cho CarbonCredit1155.sol (ERC-1155 + Packed Storage + Buffer Pool + RBAC).
 * Khớp 100% với contracts/CarbonCredit1155.sol trên Polygon Amoy Testnet.
 */
export const CARBON_CREDIT_1155_ABI = [
  // === READ FUNCTIONS ===
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "paused",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "bufferPoolVault",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    name: "MIN_BUFFER_BPS",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    name: "MAX_BUFFER_BPS",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    name: "DEFAULT_BUFFER_BPS",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    name: "DEFAULT_ADMIN_ROLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "VERIFIER_ROLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "PROJECT_OWNER_ROLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "AUCTION_CONTRACT_ROLE",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "hasRole",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "id", type: "uint256" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "balanceOfBatch",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "accounts", type: "address[]" },
      { name: "ids", type: "uint256[]" },
    ],
    outputs: [{ name: "", type: "uint256[]" }],
  },
  {
    name: "isApprovedForAll",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "operator", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "uri",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },
  {
    name: "getLotDetails",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "projectDeveloper", type: "address" },
          { name: "verificationTimestamp", type: "uint64" },
          { name: "vintageYear", type: "uint32" },
          { name: "totalIssued", type: "uint128" },
          { name: "circulatingSupply", type: "uint128" },
          { name: "bufferPoolAmount", type: "uint128" },
          { name: "totalRetired", type: "uint64" },
          { name: "bufferPoolBps", type: "uint16" },
          { name: "standardType", type: "uint8" },
          { name: "isActive", type: "bool" },
          { name: "_reserved", type: "uint32" },
        ],
      },
    ],
  },
  {
    name: "getBufferPoolBalance",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "uint128" }],
  },
  {
    name: "getMetadataIntegrityHash",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    name: "getTokenCID",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "", type: "string" }],
  },

  // === WRITE FUNCTIONS ===
  {
    name: "mintProjectLot",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "tokenId", type: "uint256" },
      { name: "totalAmount", type: "uint128" },
      { name: "vintageYear", type: "uint32" },
      { name: "standardType", type: "uint8" },
      { name: "bufferBps", type: "uint16" },
      { name: "ipfsCID", type: "string" },
      { name: "metadataHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    name: "retireCarbonCredit",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "amount", type: "uint128" },
      { name: "reason", type: "string" },
    ],
    outputs: [],
  },
  {
    name: "compensateReversal",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "amount", type: "uint128" },
      { name: "reversalProofHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    name: "safeTransferFrom",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "id", type: "uint256" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
  },
  {
    name: "setApprovalForAll",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "approved", type: "bool" },
    ],
    outputs: [],
  },

  // === EVENTS ===
  {
    name: "TransferSingle",
    type: "event",
    inputs: [
      { name: "operator", type: "address", indexed: true },
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "id", type: "uint256", indexed: false },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
  {
    name: "URI",
    type: "event",
    inputs: [
      { name: "value", type: "string", indexed: false },
      { name: "id", type: "uint256", indexed: true },
    ],
  },
  {
    name: "CarbonLotMinted",
    type: "event",
    inputs: [
      { name: "tokenId", type: "uint256", indexed: true },
      { name: "developer", type: "address", indexed: true },
      { name: "circulatingAmount", type: "uint128", indexed: false },
      { name: "bufferAmount", type: "uint128", indexed: false },
      { name: "ipfsCID", type: "string", indexed: false },
    ],
  },
  {
    name: "CarbonCreditsRetired",
    type: "event",
    inputs: [
      { name: "tokenId", type: "uint256", indexed: true },
      { name: "beneficiary", type: "address", indexed: true },
      { name: "operator", type: "address", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
      { name: "retirementReason", type: "string", indexed: false },
    ],
  },
  {
    name: "BufferCompensated",
    type: "event",
    inputs: [
      { name: "tokenId", type: "uint256", indexed: true },
      { name: "amountCompensated", type: "uint128", indexed: false },
      { name: "reversalProofHash", type: "bytes32", indexed: false },
    ],
  },

  // === CUSTOM ERRORS ===
  { name: "ZeroAddressNotAllowed", type: "error", inputs: [] },
  {
    name: "ProjectLotAlreadyExists",
    type: "error",
    inputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    name: "ProjectLotNotFound",
    type: "error",
    inputs: [{ name: "tokenId", type: "uint256" }],
  },
  { name: "InvalidMintAmount", type: "error", inputs: [] },
  {
    name: "InvalidBufferPercentage",
    type: "error",
    inputs: [
      { name: "bufferBps", type: "uint16" },
      { name: "minBps", type: "uint16" },
      { name: "maxBps", type: "uint16" },
    ],
  },
  {
    name: "ProjectLotInactive",
    type: "error",
    inputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    name: "InsufficientBalance",
    type: "error",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "account", type: "address" },
      { name: "available", type: "uint256" },
      { name: "required", type: "uint256" },
    ],
  },
  { name: "EmptyRetirementReason", type: "error", inputs: [] },
  {
    name: "InsufficientBufferBalance",
    type: "error",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "requested", type: "uint128" },
      { name: "available", type: "uint128" },
    ],
  },
  {
    name: "ReversalProofInvalid",
    type: "error",
    inputs: [{ name: "providedHash", type: "bytes32" }],
  },
] as const;
