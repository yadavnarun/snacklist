import { listKeys, getJSON, uploadJSON } from "./upload.js";
import { buildAnalytics, indexFromKeys } from "./analytics-core.js";

/** Runs async fn over items with at most `limit` in flight. */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    })
  );
  return out;
}

/** Every analytics object to write, as [key, data] pairs. Exported for tests. */
export function analyticsObjects(out) {
  return [
    ["analytics/frequency.json", out.frequency],
    ["analytics/streaks.json", out.streaks],
    ["analytics/language-trends.json", out.languageTrends],
    ["analytics/summary.json", out.summary],
    ["analytics/days.json", out.history.days],
    ["analytics/names.json", out.history.names],
    ...[...out.history.shards].map(([k, v]) => [`analytics/history/${k}.json`, v]),
    ["index.json", out.index],
  ];
}

export async function computeAnalytics() {
  console.log("Computing analytics...");

  const { dates: allDates, languages } = indexFromKeys(await listKeys("snapshots/"));

  // All-time: read every archived day's daily-all list (one small GET per day).
  const snapshots = await mapLimit(allDates, 16, (d) => getJSON(`snapshots/${d}/daily-all.json`));
  const dailyAllByDate = new Map();
  allDates.forEach((date, i) => {
    if (snapshots[i]?.repos) dailyAllByDate.set(date, snapshots[i].repos);
  });

  const out = buildAnalytics(dailyAllByDate, { allDates, languages });
  const objects = analyticsObjects(out);
  // index.json last: clients only see new dates once everything they point at exists.
  await mapLimit(objects.slice(0, -1), 8, ([k, v]) => uploadJSON(k, v));
  await uploadJSON(...objects[objects.length - 1]);

  console.log(
    `Analytics computed: ${out.summary.totalReposTracked} repos all-time, ${allDates.length} days, ` +
      `${languages.length} languages, ${out.history.shards.size} history shards`
  );
}
