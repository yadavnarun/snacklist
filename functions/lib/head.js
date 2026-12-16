// Pages routes by the original method and doesn't map HEAD to onRequestGet, so without an
// explicit onRequestHead a HEAD falls through to the SPA's index.html. Feed readers, link
// checkers and uptime monitors use HEAD. The root middleware strips the body.
export const headFromGet = (get) => (ctx) => get({ ...ctx, request: new Request(ctx.request, { method: "GET" }) });
