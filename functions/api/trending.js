export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const period = url.searchParams.get("period") || "daily";
  const lang = url.searchParams.get("lang") || "all";
  const date = url.searchParams.get("date") || new Date().toISOString().split("T")[0];

  if (!["daily", "weekly"].includes(period)) {
    return Response.json(
      { error: "Invalid period. Use 'daily' or 'weekly'" },
      { status: 400, headers: corsHeaders() }
    );
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date).getTime())) {
    return Response.json(
      { error: "Invalid date format. Use YYYY-MM-DD" },
      { status: 400, headers: corsHeaders() }
    );
  }

  const sanitizedLang = lang.toLowerCase().replace(/[^a-z0-9\-+#.]/g, "");
  const key = `snapshots/${date}/${period}-${sanitizedLang}.json`;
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
