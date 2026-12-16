import { listKeys, getJSON, uploadJSON } from "./upload.js";
import { buildAnalytics, indexFromKeys, WINDOW_DAYS } from "./analytics-core.js";

export async function computeAnalytics() {
  console.log("Computing analytics...");

  const { dates: allDates, languages } = indexFromKeys(await listKeys("snapshots/"));
  const recent = allDates.slice(0, WINDOW_DAYS);

  const snapshots = await Promise.all(recent.map((d) => getJSON(`snapshots/${d}/daily-all.json`)));
  const dailyAllByDate = new Map();
  recent.forEach((date, i) => {
    if (snapshots[i]?.repos) dailyAllByDate.set(date, snapshots[i].repos);
  });

  const out = buildAnalytics(dailyAllByDate, { allDates, languages });

  await Promise.all([
    uploadJSON("analytics/frequency.json", out.frequency),
    uploadJSON("analytics/streaks.json", out.streaks),
    uploadJSON("analytics/language-trends.json", out.languageTrends),
    uploadJSON("analytics/summary.json", out.summary),
    uploadJSON("index.json", out.index),
  ]);

  console.log(
    `Analytics computed: ${out.summary.totalReposTracked} repos, ${allDates.length} days, ${languages.length} languages`
  );
}
