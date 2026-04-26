export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const name = (url.searchParams.get("name") || "").trim();

  if (!name || !name.includes("/")) {
    return Response.json(
      { error: "Missing or invalid repo name. Use ?name=owner/repo" },
      { status: 400, headers: corsHeaders() }
    );
  }

  const frequency = await env.ARCHIVE_BUCKET.get("analytics/frequency.json");
  if (!frequency) {
    return Response.json(
      { error: "No analytics data available" },
      { status: 404, headers: corsHeaders() }
    );
  }

  const data = await frequency.json();
  const repo = (data.repos || []).find((r) => r.name === name);

  if (!repo) {
    return Response.json(
      { error: "Repo not found in trending history", name },
      { status: 404, headers: corsHeaders() }
    );
  }

  return Response.json(
    { repo },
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
