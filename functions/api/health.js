export async function onRequestGet({ env }) {
  const object = await env.ARCHIVE_BUCKET.get("health.json");

  if (!object) {
    return Response.json(
      { status: "unknown", lastScrape: null },
      {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Content-Type": "application/json",
        },
      }
    );
  }

  return new Response(object.body, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
    },
  });
}
