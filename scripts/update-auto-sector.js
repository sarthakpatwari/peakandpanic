"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { collect, buildDataset, atomicWrite } = require("./auto-sector-automation");

async function main() {
  const file = path.join(__dirname, "..", "auto-sector-data.json");
  const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  const now = new Date().toISOString();
  const releases = await collect();
  const result = buildDataset(releases, { fetchedAt: now, verifiedAt: now }, existing);
  if (!result.changed) {
    console.log("auto-sector-data.json unchanged");
    return;
  }
  atomicWrite(file, result.dataset);
  console.log(`auto-sector-data.json updated through ${result.dataset.currentPeriod}`);
}

main().catch((error) => {
  console.error(`Automobile update failed: ${error.message}`);
  process.exitCode = 1;
});

