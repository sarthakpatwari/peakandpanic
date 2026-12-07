"use strict";
const fs=require("node:fs"),path=require("node:path"),travel=require("./travel-sector-automation");
async function main(){const file=path.join(__dirname,"..","travel-sector-data.json"),stored=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):null;const result=await travel.buildDataset(stored);for(const [id,outcome] of Object.entries(result.outcomes))console.log(`${id}: ${outcome.ok?"updated":`failed (${outcome.error}); last-known-good retained`}`);if(result.changed){travel.atomicWrite(file,result.dataset);console.log("travel-sector-data.json updated");}else console.log("travel-sector-data.json unchanged");}
if(require.main===module)main().catch(error=>{console.error(`Travel update failed: ${error.message}`);process.exitCode=1;});
module.exports={main};
