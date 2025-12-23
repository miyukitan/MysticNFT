import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  if (!deployer) {
    throw new Error(
      "Missing deployer account. Set PRIVATE_KEY in .env (deployment uses a private key, not a mnemonic).",
    );
  }

  const deployedPlayerNFT = await deploy("PlayerNFT", {
    from: deployer,
    log: true,
  });

  console.log(`PlayerNFT contract: `, deployedPlayerNFT.address);
};
export default func;
func.id = "deploy_playerNFT"; // id required to prevent reexecution
func.tags = ["PlayerNFT"];
