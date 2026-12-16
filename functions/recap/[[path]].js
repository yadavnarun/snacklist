import { headFromGet } from "../lib/head.js";
import { renderShell } from "../lib/page.js";
import { recapMeta } from "../lib/page-meta.js";

export async function onRequestGet(ctx) {
  const week = (ctx.params.path || [])[0];
  return renderShell(ctx, recapMeta(/^\d{4}-W\d{2}$/.test(week || "") ? week : null));
}

export const onRequestHead = headFromGet(onRequestGet);
