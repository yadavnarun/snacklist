import { publicJson, isValidRepoName } from "../lib/http.js";
import { getRepoHistory } from "../lib/data.js";

export async function onRequestGet({ request, env }) {
  const name = (new URL(request.url).searchParams.get("name") || "").trim();
  if (!isValidRepoName(name)) {
    return publicJson({ error: "Missing or invalid repo name. Use ?name=owner/repo" }, { status: 400 });
  }
  const repo = await getRepoHistory(env, name);
  if (!repo) return publicJson({ error: "Repo not found in trending history", name }, { status: 404 });
  return publicJson({ repo }, { maxAge: 1800 });
}
