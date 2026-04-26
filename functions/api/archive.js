const MAX_DATE_RANGE_DAYS = 90;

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

  if (!isValidDate(from) || !isValidDate(to)) {
    return Response.json(
      { error: "Invalid date format. Use YYYY-MM-DD" },
      { status: 400, headers: corsHeaders() }
    );
  }

  if (!["daily", "weekly"].includes(period)) {
    return Response.json(
      { error: "Invalid period. Use 'daily' or 'weekly'" },
      { status: 400, headers: corsHeaders() }
    );
  }

  const dates = getDateRange(from, to);

  if (dates.length > MAX_DATE_RANGE_DAYS) {
    return Response.json(
      { error: `Date range too large. Max ${MAX_DATE_RANGE_DAYS} days.` },
      { status: 400, headers: corsHeaders() }
    );
  }

  const sanitizedLang = lang.toLowerCase().replace(/[^a-z0-9\-+#.]/g, "");

  const results = [];
  for (const date of dates) {
    const key = `snapshots/${date}/${period}-${sanitizedLang}.json`;
    const object = await env.ARCHIVE_BUCKET.get(key);
    if (object) {
      const data = await object.json();
      results.push(data);
    }
  }

  return Response.json(
    { from, to, period, lang: sanitizedLang, count: results.length, snapshots: results },
    {
      headers: {
        ...corsHeaders(),
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=3600",
      },
    }
  );
}

function isValidDate(str) {
  return /^\d{4}-\d{2}-\d{2}$/.test(str) && !isNaN(new Date(str).getTime());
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
