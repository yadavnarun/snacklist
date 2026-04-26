export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const type = url.searchParams.get("type") || "summary";

  const validTypes = ["frequency", "streaks", "language-trends", "summary"];
  if (!validTypes.includes(type)) {
    return Response.json(
      { error: `Invalid type. Valid: ${validTypes.join(", ")}` },
      { status: 400, headers: corsHeaders() }
    );
  }

  const key = `analytics/${type}.json`;
  const object = await env.ARCHIVE_BUCKET.get(key);

  if (!object) {
    return Response.json(
      { error: "Analytics not yet computed" },
      { status: 404, headers: corsHeaders() }
    );
  }

  return new Response(object.body, {
    headers: {
      ...corsHeaders(),
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=1800",
    },
  });
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  };
}
