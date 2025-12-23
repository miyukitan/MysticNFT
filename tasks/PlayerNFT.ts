import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

/**
 * Examples:
 *   - npx hardhat --network localhost player:address
 *   - npx hardhat --network sepolia player:address
 */
task("player:address", "Prints the PlayerNFT address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const deployment = await deployments.get("PlayerNFT");
  console.log("PlayerNFT address is " + deployment.address);
});

/**
 * Examples:
 *   - npx hardhat --network localhost player:mint
 *   - npx hardhat --network sepolia player:mint
 */
task("player:mint", "Mints a PlayerNFT").addOptionalParam("address", "Optionally specify the PlayerNFT address").setAction(
  async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;

    const playerDeployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("PlayerNFT");
    console.log(`PlayerNFT: ${playerDeployment.address}`);

    const signers = await ethers.getSigners();
    const playerNft = await ethers.getContractAt("PlayerNFT", playerDeployment.address, signers[0]);

    const totalBefore = await playerNft.totalSupply();
    const tx = await playerNft.mint();
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);

    const totalAfter = await playerNft.totalSupply();
    console.log(`Total supply: ${totalBefore} -> ${totalAfter}`);
  },
);

/**
 * Examples:
 *   - npx hardhat --network localhost player:decrypt-attack --token-id 1
 *   - npx hardhat --network sepolia player:decrypt-attack --token-id 1
 */
task("player:decrypt-attack", "Decrypts a token's attack stat")
  .addOptionalParam("address", "Optionally specify the PlayerNFT address")
  .addParam("tokenId", "The tokenId to decrypt")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const playerDeployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("PlayerNFT");
    console.log(`PlayerNFT: ${playerDeployment.address}`);

    const tokenId = BigInt(taskArguments.tokenId);
    const signers = await ethers.getSigners();
    const playerNft = await ethers.getContractAt("PlayerNFT", playerDeployment.address);

    const encryptedAttack = await playerNft.getEncryptedAttack(tokenId);
    const clearAttack = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      encryptedAttack,
      playerDeployment.address,
      signers[0],
    );

    console.log(`tokenId        : ${tokenId}`);
    console.log(`encryptedAttack: ${encryptedAttack}`);
    console.log(`clearAttack    : ${clearAttack}`);
  });

/**
 * Examples:
 *   - npx hardhat --network localhost player:attack --token-id 1
 *   - npx hardhat --network sepolia player:attack --token-id 1
 */
task("player:attack", "Attacks a monster with a tokenId and earns encrypted gold")
  .addOptionalParam("address", "Optionally specify the PlayerNFT address")
  .addParam("tokenId", "The tokenId to use for attacking")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers } = hre;

    const playerDeployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("PlayerNFT");
    console.log(`PlayerNFT: ${playerDeployment.address}`);

    const tokenId = BigInt(taskArguments.tokenId);
    const signers = await ethers.getSigners();
    const playerNft = await ethers.getContractAt("PlayerNFT", playerDeployment.address, signers[0]);

    const tx = await playerNft.attackMonster(tokenId);
    console.log(`Wait for tx:${tx.hash}...`);
    const receipt = await tx.wait();
    console.log(`tx:${tx.hash} status=${receipt?.status}`);
  });

/**
 * Examples:
 *   - npx hardhat --network localhost player:decrypt-gold
 *   - npx hardhat --network sepolia player:decrypt-gold
 */
task("player:decrypt-gold", "Decrypts the caller's gold balance")
  .addOptionalParam("address", "Optionally specify the PlayerNFT address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const playerDeployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("PlayerNFT");
    console.log(`PlayerNFT: ${playerDeployment.address}`);

    const signers = await ethers.getSigners();
    const playerNft = await ethers.getContractAt("PlayerNFT", playerDeployment.address);

    const encryptedGold = await playerNft.getEncryptedGold(signers[0].address);
    if (encryptedGold === ethers.ZeroHash) {
      console.log(`encryptedGold: ${encryptedGold}`);
      console.log(`clearGold    : 0`);
      return;
    }

    const clearGold = await fhevm.userDecryptEuint(FhevmType.euint32, encryptedGold, playerDeployment.address, signers[0]);
    console.log(`encryptedGold: ${encryptedGold}`);
    console.log(`clearGold    : ${clearGold}`);
  });

/**
 * Examples:
 *   - npx hardhat --network localhost player:decrypt-last-reward
 *   - npx hardhat --network sepolia player:decrypt-last-reward
 */
task("player:decrypt-last-reward", "Decrypts the caller's last monster reward")
  .addOptionalParam("address", "Optionally specify the PlayerNFT address")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;

    await fhevm.initializeCLIApi();

    const playerDeployment = taskArguments.address ? { address: taskArguments.address } : await deployments.get("PlayerNFT");
    console.log(`PlayerNFT: ${playerDeployment.address}`);

    const signers = await ethers.getSigners();
    const playerNft = await ethers.getContractAt("PlayerNFT", playerDeployment.address);

    const encryptedReward = await playerNft.getEncryptedLastGoldReward(signers[0].address);
    if (encryptedReward === ethers.ZeroHash) {
      console.log(`encryptedReward: ${encryptedReward}`);
      console.log(`clearReward    : 0`);
      return;
    }

    const clearReward = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedReward,
      playerDeployment.address,
      signers[0],
    );
    console.log(`encryptedReward: ${encryptedReward}`);
    console.log(`clearReward    : ${clearReward}`);
  });

