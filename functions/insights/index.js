import { renderShell } from "../lib/page.js";
import { STATIC_META } from "../lib/page-meta.js";

export const onRequestGet = (ctx) => renderShell(ctx, STATIC_META.insights);
