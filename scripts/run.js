import { scrapeAll } from "./scrape.js";
import { uploadSnapshots, uploadJSON } from "./upload.js";
import { computeAnalytics } from "./compute-analytics.js";

async function main() {
  const startTime = Date.now();
  const startISO = new Date().toISOString();
  console.log(`Starting scrape at ${startISO}`);

  const result = await scrapeAll();
  console.log(`Scrape complete: ${result.snapshots.length} snapshots, ${result.languages.length} languages`);

  const allRepoSnapshot = result.snapshots.find(
    (s) => s.key.includes("daily-all.json")
  );
  if (!allRepoSnapshot || allRepoSnapshot.data.repos.length === 0) {
    console.error("CRITICAL: daily-all snapshot has zero repos. GitHub HTML structure may have changed.");
    process.exit(1);
  }

  const emptySnapshots = result.snapshots.filter(
    (s) => s.data.repos.length === 0
  );
  if (emptySnapshots.length > 0) {
    console.warn(
      `Warning: ${emptySnapshots.length} snapshots had zero repos: ${emptySnapshots.map((s) => s.key).join(", ")}`
    );
  }

  console.log("Uploading snapshots to R2...");
  const nonEmpty = result.snapshots.filter((s) => s.data.repos.length > 0);
  console.log(`Uploading ${nonEmpty.length} non-empty snapshots (skipping ${emptySnapshots.length} empty)`);
  await uploadSnapshots(nonEmpty);

  console.log("Computing and uploading analytics...");
  await computeAnalytics();

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`Done in ${elapsed}s`);

  const health = {
    lastScrape: startISO,
    durationSeconds: parseFloat(elapsed),
    date: result.date,
    totalSnapshots: result.snapshots.length + result.failures.length,
    successSnapshots: nonEmpty.length,
    failedSnapshots: emptySnapshots.length + result.failures.length,
    failed: [...result.failures, ...emptySnapshots.map((s) => s.key)],
    languages: result.languages,
    // "degraded" = the run published, but some language pages errored or parsed empty.
    status: result.failures.length || emptySnapshots.length ? "degraded" : "ok",
  };
  await uploadJSON("health.json", health);
  console.log("Health data uploaded");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
