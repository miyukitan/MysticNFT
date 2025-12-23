import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm } from "hardhat";
import { PlayerNFT, PlayerNFT__factory } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("PlayerNFT")) as PlayerNFT__factory;
  const playerNft = (await factory.deploy()) as PlayerNFT;
  const playerNftAddress = await playerNft.getAddress();
  return { playerNft, playerNftAddress };
}

describe("PlayerNFT", function () {
  let signers: Signers;
  let playerNft: PlayerNFT;
  let playerNftAddress: string;

  before(async function () {
    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { deployer: ethSigners[0], alice: ethSigners[1], bob: ethSigners[2] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn(`This hardhat test suite cannot run on Sepolia Testnet`);
      this.skip();
    }

    ({ playerNft, playerNftAddress } = await deployFixture());
  });

  it("mints a token with an encrypted attack in range", async function () {
    const tokenId = 1n;

    await (await playerNft.connect(signers.alice).mint()).wait();

    expect(await playerNft.ownerOf(tokenId)).to.eq(signers.alice.address);

    const encryptedAttack = await playerNft.getEncryptedAttack(tokenId);
    expect(encryptedAttack).to.not.eq(ethers.ZeroHash);

    const clearAttack = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      encryptedAttack,
      playerNftAddress,
      signers.alice,
    );

    expect(clearAttack).to.be.gte(1n);
    expect(clearAttack).to.be.lte(100n);
  });

  it("awards encrypted gold when attacking a monster", async function () {
    const tokenId = 1n;

    await (await playerNft.connect(signers.alice).mint()).wait();

    const encryptedGoldBefore = await playerNft.getEncryptedGold(signers.alice.address);
    expect(encryptedGoldBefore).to.eq(ethers.ZeroHash);

    await (await playerNft.connect(signers.alice).attackMonster(tokenId)).wait();

    const encryptedGoldAfter = await playerNft.getEncryptedGold(signers.alice.address);
    const encryptedReward = await playerNft.getEncryptedLastGoldReward(signers.alice.address);
    expect(encryptedGoldAfter).to.not.eq(ethers.ZeroHash);
    expect(encryptedReward).to.not.eq(ethers.ZeroHash);

    const clearGoldAfter = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedGoldAfter,
      playerNftAddress,
      signers.alice,
    );
    const clearReward = await fhevm.userDecryptEuint(
      FhevmType.euint32,
      encryptedReward,
      playerNftAddress,
      signers.alice,
    );

    expect(clearReward).to.be.gte(1n);
    expect(clearReward).to.be.lte(100n);
    expect(clearGoldAfter).to.eq(clearReward);
  });

  it("only the token owner can attack a monster", async function () {
    const tokenId = 1n;
    await (await playerNft.connect(signers.alice).mint()).wait();

    await expect(playerNft.connect(signers.bob).attackMonster(tokenId))
      .to.be.revertedWithCustomError(playerNft, "NotTokenOwner")
      .withArgs(tokenId, signers.bob.address);
  });

  it("refreshes the attack ciphertext on transfer and allows the new owner to decrypt", async function () {
    const tokenId = 1n;
    await (await playerNft.connect(signers.alice).mint()).wait();

    const encryptedAttackBefore = await playerNft.getEncryptedAttack(tokenId);
    const clearAttackBefore = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      encryptedAttackBefore,
      playerNftAddress,
      signers.alice,
    );

    await (await playerNft.connect(signers.alice).transferFrom(signers.alice.address, signers.bob.address, tokenId)).wait();

    expect(await playerNft.ownerOf(tokenId)).to.eq(signers.bob.address);

    const encryptedAttackAfter = await playerNft.getEncryptedAttack(tokenId);
    const clearAttackAfter = await fhevm.userDecryptEuint(
      FhevmType.euint8,
      encryptedAttackAfter,
      playerNftAddress,
      signers.bob,
    );

    expect(clearAttackAfter).to.eq(clearAttackBefore);
  });
});

