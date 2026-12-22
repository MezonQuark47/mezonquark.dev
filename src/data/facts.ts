/** Six contracts languages, three kinds of privacy, seven networks: each one is a part of the device. */
export const languages = ['Solidity', 'Rust', 'Cairo', 'C', 'Daml', 'Leo'];
export const schemes = ['ZK', 'FHE', 'MPC'];
export const services = ['INDEXER', 'KEEPER', 'RESOLVER', 'BOTS'];
export const networks = ['Ethereum', 'Solana', 'Starknet', 'Canton', 'Pharos', 'Thru', 'Aleo'];

export const products = [
  { id: 'hushcurve', name: 'Hushcurve', network: 'Starknet' },
  { id: 'ciphervale', name: 'Ciphervale', network: 'Ethereum' },
  { id: 'veiling', name: 'Veiling', network: 'Solana' },
  { id: 'patinaa', name: 'Patinaa', network: 'Thru' },
  { id: 'ballast', name: 'Ballast', network: 'Pharos' },
  { id: 'maybee', name: 'Maybee', network: 'Solana' },
  { id: 'orvane', name: 'Orvane', network: 'Canton' },
];

export interface Contract {
  name: string;
  network: string;
  address: string;
  explorer: string;
  probe: 'evm' | 'starknet' | 'solana' | 'none';
  rpc?: string;
}

export const contracts: Contract[] = [
  {
    name: 'Ciphervale',
    network: 'Ethereum Sepolia',
    address: '0x7184051B0E9adfC74A6E1BA6F8bF37bAA1895AF9',
    explorer: 'https://sepolia.etherscan.io/address/0x7184051B0E9adfC74A6E1BA6F8bF37bAA1895AF9#code',
    probe: 'evm',
    rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
  },
  {
    name: 'Ballast',
    network: 'Pharos Atlantic',
    address: '0x481c93a30eba1c9fa7ff6e001de40a4342f394a6',
    explorer: 'https://atlantic.pharosscan.xyz/address/0x481c93a30eba1c9fa7ff6e001de40a4342f394a6',
    probe: 'evm',
    rpc: 'https://atlantic.dplabs-internal.com',
  },
  {
    name: 'Veiling',
    network: 'Solana devnet',
    address: 'CjUVaVK3jF9o4EehHWtB13TGg9SPXBWKGBepmZHwyLK2',
    explorer: 'https://explorer.solana.com/address/CjUVaVK3jF9o4EehHWtB13TGg9SPXBWKGBepmZHwyLK2?cluster=devnet',
    probe: 'solana',
    rpc: 'https://api.devnet.solana.com',
  },
  {
    name: 'Maybee',
    network: 'Solana devnet',
    address: '6Xj8LgtBeTzALR5pABgjBiqdFNhi8pRf5bkva6CGEsWA',
    explorer: 'https://explorer.solana.com/address/6Xj8LgtBeTzALR5pABgjBiqdFNhi8pRf5bkva6CGEsWA?cluster=devnet',
    probe: 'solana',
    rpc: 'https://api.devnet.solana.com',
  },
  {
    name: 'Hushcurve',
    network: 'Starknet Sepolia',
    address: '0x00464dc3c0985c1da9db06133630fe8560ac01639206c0fbee5bfe23bb26b18a',
    explorer: 'https://sepolia.voyager.online/contract/0x00464dc3c0985c1da9db06133630fe8560ac01639206c0fbee5bfe23bb26b18a',
    probe: 'starknet',
    rpc: 'https://starknet-sepolia-rpc.publicnode.com',
  },
  {
    name: 'Hushcurve swaps',
    network: 'Starknet Sepolia',
    address: '0x05fceed49562fd10b234dc71beccaba613157749cc9e49764214087a8e95a8c8',
    explorer: 'https://sepolia.voyager.online/contract/0x05fceed49562fd10b234dc71beccaba613157749cc9e49764214087a8e95a8c8',
    probe: 'starknet',
    rpc: 'https://starknet-sepolia-rpc.publicnode.com',
  },
  {
    name: 'Patinaa',
    network: 'Thru betanet',
    address: 'tag4KEg5EFpjiRDJ_QVCAu9EuY6scpvOHsUbxr-c8AkXCp',
    explorer: 'https://scan.thru.org/address/tag4KEg5EFpjiRDJ_QVCAu9EuY6scpvOHsUbxr-c8AkXCp?network=betanet',
    probe: 'none',
  },
  {
    name: 'ShadowTip',
    network: 'Aleo testnet',
    address: 'shadow_tip_v1.aleo',
    explorer: 'https://testnet.explorer.provable.com/program/shadow_tip_v1.aleo',
    probe: 'none',
  },
];
