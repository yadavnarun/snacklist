export async function onRequestGet({ env }) {
  const object = await env.ARCHIVE_BUCKET.get("index.json");

  if (!object) {
    return Response.json(
      { lastUpdated: null, availableDates: [], languages: [] },
      {
        headers: {
          ...corsHeaders(),
          "Content-Type": "application/json",
        },
      }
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
