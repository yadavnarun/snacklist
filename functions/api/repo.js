import { publicJson, isValidRepoName } from "../lib/http.js";

export async function onRequestGet({ request, env }) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim();
  if (!isValidRepoName(name)) {
    return publicJson({ error: "Missing or invalid repo name. Use ?name=owner/repo" }, { status: 400 });
  }

  const frequency = await env.ARCHIVE_BUCKET.get("analytics/frequency.json");
  if (!frequency) return publicJson({ error: "No analytics data available" }, { status: 404 });

  const data = await frequency.json();
  const lower = name.toLowerCase();
  const repo = (data.repos || []).find((r) => r.name.toLowerCase() === lower);
  if (!repo) return publicJson({ error: "Repo not found in trending history", name }, { status: 404 });

  return publicJson({ repo }, { maxAge: 1800 });
}
