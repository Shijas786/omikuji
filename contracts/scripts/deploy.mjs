/** Deploy the jackpot contracts to BSC testnet and point the server and the web app at them. Needs PRIVATE_KEY. */
import fs from "node:fs";
import { ethers } from "ethers";

const MANIFEST = "deployments/bsc-testnet.json";
const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
const provider = new ethers.JsonRpcProvider("https://bsc-testnet-rpc.publicnode.com", 97, { staticNetwork: true });
const wallet = new ethers.NonceManager(new ethers.Wallet(process.env.PRIVATE_KEY, provider));
const fhe = [manifest.zama.acl, manifest.zama.coprocessor, manifest.zama.kms];

async function deploy(name, ...args) {
  const { abi, bytecode } = JSON.parse(fs.readFileSync(`out/${name}.sol/${name}.json`, "utf8"));
  const contract = await new ethers.ContractFactory(abi, bytecode.object, wallet).deploy(...args, { gasPrice: 100_000_000n });
  await contract.waitForDeployment();
  console.log(name, contract.target);
  return contract.target;
}

const startBlock = await provider.getBlockNumber();
const cbnb = await deploy("ConfidentialBNB", manifest.openFour.wbnb, fhe);
const directory = await deploy("PotDirectory");
const openFourTemplate = await deploy("OpenFourPotVault", cbnb, directory, fhe);
const flapFactory = await deploy("FlapPotVaultFactory", cbnb, directory, fhe);

const next = JSON.stringify({ ...manifest, omikuji: { cbnb, directory, openFourTemplate, flapFactory }, startBlock }, null, 2) + "\n";
for (const file of [MANIFEST, "../server/bsc-testnet.json", "../web/src/chain/bsc-testnet.json"]) fs.writeFileSync(file, next);
