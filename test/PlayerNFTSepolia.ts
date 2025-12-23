import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { ethers, fhevm, deployments } from "hardhat";
import { PlayerNFT } from "../types";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";

type Signers = {
  alice: HardhatEthersSigner;
};

describe("PlayerNFTSepolia", function () {
  let signers: Signers;
  let playerNft: PlayerNFT;
  let playerNftAddress: string;
  let step: number;
  let steps: number;

  function progress(message: string) {
    console.log(`${++step}/${steps} ${message}`);
  }

  before(async function () {
    if (fhevm.isMock) {
      console.warn(`This hardhat test suite can only run on Sepolia Testnet`);
      this.skip();
    }

    try {
      const deployment = await deployments.get("PlayerNFT");
      playerNftAddress = deployment.address;
      playerNft = await ethers.getContractAt("PlayerNFT", deployment.address);
    } catch (e) {
      (e as Error).message += ". Call 'npx hardhat deploy --network sepolia'";
      throw e;
    }

    const ethSigners: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { alice: ethSigners[0] };
  });

  beforeEach(async () => {
    step = 0;
    steps = 0;
  });

  it("mints a token, decrypts attack, attacks a monster, and decrypts gold", async function () {
    steps = 9;
    this.timeout(4 * 40000);

    progress("Initializing CLI API...");
    await fhevm.initializeCLIApi();

    progress(`Reading totalSupply() PlayerNFT=${playerNftAddress}...`);
    const totalBefore = await playerNft.totalSupply();

    progress(`Minting PlayerNFT PlayerNFT=${playerNftAddress} signer=${signers.alice.address}...`);
    const mintTx = await playerNft.connect(signers.alice).mint();
    await mintTx.wait();

    progress(`Reading tokenId by index...`);
    const tokenId = await playerNft.tokenByIndex(totalBefore);

    progress(`Reading encrypted attack for tokenId=${tokenId}...`);
    const encryptedAttack = await playerNft.getEncryptedAttack(tokenId);
    expect(encryptedAttack).to.not.eq(ethers.ZeroHash);

    progress(`Decrypting attack handle=${encryptedAttack}...`);
    const clearAttack = await fhevm.userDecryptEuint(FhevmType.euint8, encryptedAttack, playerNftAddress, signers.alice);
    progress(`Clear attack=${clearAttack}`);
    expect(clearAttack).to.be.gte(1n);
    expect(clearAttack).to.be.lte(100n);

    progress(`Attacking monster tokenId=${tokenId}...`);
    const attackTx = await playerNft.connect(signers.alice).attackMonster(tokenId);
    await attackTx.wait();

    progress(`Reading encrypted gold balance...`);
    const encryptedGold = await playerNft.getEncryptedGold(signers.alice.address);
    expect(encryptedGold).to.not.eq(ethers.ZeroHash);

    progress(`Decrypting gold balance handle=${encryptedGold}...`);
    const clearGold = await fhevm.userDecryptEuint(FhevmType.euint32, encryptedGold, playerNftAddress, signers.alice);
    progress(`Clear gold=${clearGold}`);
    expect(clearGold).to.be.gte(1n);
  });
});
