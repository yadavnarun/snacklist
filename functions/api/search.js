export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  if (!q || q.length < 2) {
    return Response.json(
      { error: "Query must be at least 2 characters" },
      { status: 400, headers: corsHeaders() }
    );
  }

  const frequency = await env.ARCHIVE_BUCKET.get("analytics/frequency.json");
  if (!frequency) {
    return Response.json(
      { results: [], query: q },
      { headers: { ...corsHeaders(), "Content-Type": "application/json" } }
    );
  }

  const data = await frequency.json();
  const results = (data.repos || []).filter(
    (r) =>
      r.name.toLowerCase().includes(q) ||
      (r.description && r.description.toLowerCase().includes(q)) ||
      (r.language && r.language.toLowerCase().includes(q))
  );

  return Response.json(
    { results: results.slice(0, 50), query: q, total: results.length },
    {
      headers: {
        ...corsHeaders(),
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=1800",
      },
    }
  );
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  };
}
