export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const period = url.searchParams.get("period") || "daily";
  const lang = url.searchParams.get("lang") || "all";
  const date = url.searchParams.get("date") || new Date().toISOString().split("T")[0];

  const key = `snapshots/${date}/${period}-${lang.toLowerCase()}.json`;
  const object = await env.ARCHIVE_BUCKET.get(key);

  if (!object) {
    return Response.json(
      { error: "Not found", key },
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
