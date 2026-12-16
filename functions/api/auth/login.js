import { siteOrigin } from "../../lib/http.js";

// `public_repo` is the narrowest classic OAuth scope GitHub accepts for starring repos;
// `user` is required to read and edit star lists.
const SCOPES = "user public_repo";

export async function onRequestGet({ request, env }) {
  if (!env.GITHUB_CLIENT_ID) {
    return Response.json({ error: "OAuth not configured" }, { status: 500 });
  }

  const state = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: `${siteOrigin(request, env)}/api/auth/callback`,
    scope: SCOPES,
    state,
  });

  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://github.com/login/oauth/authorize?${params}`,
      "Set-Cookie": `snacklist_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/callback; Max-Age=600`,
    },
  });
}
