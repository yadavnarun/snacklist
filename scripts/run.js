import { scrapeAll } from "./scrape.js";
import { uploadSnapshots } from "./upload.js";
import { computeAnalytics } from "./compute-analytics.js";

async function main() {
  console.log(`Starting scrape at ${new Date().toISOString()}`);
  const result = await scrapeAll();
  console.log(`Scrape complete: ${result.snapshots.length} snapshots`);

  console.log("Uploading snapshots to R2...");
  await uploadSnapshots(result.snapshots);

  console.log("Computing and uploading analytics...");
  await computeAnalytics();

  console.log("Done!");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
