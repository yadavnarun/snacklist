export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const period = url.searchParams.get("period") || "daily";
  const lang = url.searchParams.get("lang") || "all";

  if (!from || !to) {
    return Response.json(
      { error: "Missing 'from' and 'to' query params (YYYY-MM-DD)" },
      { status: 400, headers: corsHeaders() }
    );
  }

  const dates = getDateRange(from, to);
  const results = [];

  for (const date of dates) {
    const key = `snapshots/${date}/${period}-${lang.toLowerCase()}.json`;
    const object = await env.ARCHIVE_BUCKET.get(key);
    if (object) {
      const data = await object.json();
      results.push(data);
    }
  }

  return Response.json(
    { from, to, period, lang, count: results.length, snapshots: results },
    {
      headers: {
        ...corsHeaders(),
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=3600",
      },
    }
  );
}

function getDateRange(from, to) {
  const dates = [];
  const current = new Date(from);
  const end = new Date(to);
  while (current <= end) {
    dates.push(current.toISOString().split("T")[0]);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
  };
}
