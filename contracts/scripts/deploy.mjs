import { ethers } from "ethers"; import fs from "fs";
const p=new ethers.JsonRpcProvider("https://bsc-testnet-rpc.publicnode.com",97,{staticNetwork:true});
const w=new ethers.NonceManager(new ethers.Wallet(process.env.PK,p));
const fhe=["0x9Adac873Ae2f737AF011f0778305Cff0B220ac36","0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08","0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB"];
const wbnb="0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd";
const d=async(n,...a)=>{const j=JSON.parse(fs.readFileSync(`out/${n}.sol/${n}.json`));const c=await new ethers.ContractFactory(j.abi,j.bytecode.object,w).deploy(...a,{gasPrice:100000000n});await c.waitForDeployment();console.log(n,c.target);return c.target};
const cbnb=await d("ConfidentialBNB",wbnb,fhe), directory=await d("PotDirectory"), openFourTemplate=await d("OpenFourPotVault",cbnb,directory,fhe), flapFactory=await d("FlapPotVaultFactory",cbnb,directory,fhe);
fs.writeFileSync("deployments/bsc-testnet.json",JSON.stringify({cbnb,directory,openFourTemplate,flapFactory},null,1));
