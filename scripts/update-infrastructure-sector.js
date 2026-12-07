#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),automation=require("./infrastructure-sector-automation");
async function main(){
  const file=path.join(__dirname,"..","infrastructure-sector-data.json"),stored=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):null;
  const now=new Date().toISOString(),timestamps={fetchedAt:now,verifiedAt:now},outcomes=await automation.collect(timestamps);
  if(!outcomes.unionCapitalExpenditure.ok && (!stored?.indicators?.unionCapitalExpenditure?.reportingPeriodEnd||!stored?.indicators?.unionCapitalExpenditure?.revisionStatus)){
    const fiscalData=JSON.parse(fs.readFileSync(path.join(__dirname,"..","fiscal-data.json"),"utf8"));
    const retained=automation.capexIndicator(fiscalData,{fetchedAt:fiscalData.generatedAt||now,verifiedAt:fiscalData.monthly.actuals.capitalExpenditure.verifiedAt});
    outcomes.unionCapitalExpenditure={ok:true,value:{...retained,dataStatus:"last-known-good",statusDisclosure:"Official source refresh unavailable; retained the last validated observation."}};
    console.warn("unionCapitalExpenditure: live CGA request unavailable; validated fiscal-data.json last-known-good used");
  }
  const result=automation.mergeStored(stored,outcomes,timestamps);
  result.failures.forEach(item=>console.warn(`${item.id}: ${item.error}; last-known-good retained`));
  if(!result.changed){console.log("infrastructure-sector-data.json unchanged");return;}
  automation.atomicWrite(file,result.dataset);console.log("infrastructure-sector-data.json updated");
}
main().catch(error=>{console.error(`Infrastructure update failed: ${error.message}`);process.exitCode=1;});
