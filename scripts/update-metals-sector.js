#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),automation=require("./metals-sector-automation");
async function main(){const file=path.join(__dirname,"..","metals-sector-data.json"),stored=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):null,verifiedAt=new Date().toISOString(),outcomes=await automation.collect({verifiedAt}),result=automation.mergeStored(stored,outcomes,{verifiedAt});if(result.changed){automation.atomicWrite(file,result.dataset);console.log("Updated metals-sector-data.json");}else console.log("metals-sector-data.json unchanged");if(result.failures.length){for(const [id,outcome] of result.failures)console.error(`${id}: ${outcome.error}`);process.exitCode=1;}}
main().catch((error)=>{console.error(`Metals update failed: ${error.message}`);process.exitCode=1;});
