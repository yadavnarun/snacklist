import { headFromGet } from "../lib/head.js";
import { renderShell } from "../lib/page.js";
import { repoMeta } from "../lib/page-meta.js";
import { getRepoHistory } from "../lib/data.js";
import { isValidRepoName } from "../lib/http.js";

export async function onRequestGet(ctx) {
  const name = (ctx.params.path || []).slice(0, 2).join("/");
  if (!isValidRepoName(name)) return renderShell(ctx, { title: "Not found · Snacklist", description: "", noindex: true });
  const repo = await getRepoHistory(ctx.env, name).catch(() => null);
  const canonicalName = repo?.name || name;
  return renderShell(ctx, { ...repoMeta(canonicalName, repo), path: `/repo/${canonicalName}` });
}

export const onRequestHead = headFromGet(onRequestGet);
