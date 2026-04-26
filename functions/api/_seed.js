export async function onRequestPut({ request, env }) {
  const isLocal = new URL(request.url).hostname === "localhost";
  if (!isLocal) {
    return new Response("Seed endpoint disabled in production", { status: 403 });
  }

  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  if (!key) return new Response("Missing key", { status: 400 });

  const body = await request.text();
  await env.ARCHIVE_BUCKET.put(key, body, {
    httpMetadata: { contentType: "application/json" },
  });

  return Response.json({ ok: true, key });
}
