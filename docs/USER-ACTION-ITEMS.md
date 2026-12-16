# Action Items Requiring Manual Steps

## Pending

### 1. Add CNAME DNS record for snacklist.narun.in
- **Where**: Cloudflare Dashboard > DNS > Records > Add Record
- **Type**: CNAME
- **Name**: `snacklist`
- **Target**: `github-trending-archive.pages.dev`
- **Proxy**: On (orange cloud)
- **Why**: Wrangler OAuth token lacks dns_records:write scope

### 2. Rotate R2 API token (CRITICAL)
- **Where**: Cloudflare Dashboard > R2 > Manage R2 API Tokens
- **Action**: Delete the R2 API token that was exposed in a chat log, create a new one with the same permissions
- **Then**: Update GitHub secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` at github.com/yadavnarun/snacklist/settings/secrets/actions
- **Why**: Current token was exposed in chat history

### 3. GitHub OAuth App Setup (for bookmark sync)
- **Where**: github.com/settings/developers > "New OAuth App"
- **Application name**: `Snacklist`
- **Homepage URL**: `https://snacklist.narun.in`
- **Authorization callback URL**: `https://snacklist.narun.in/api/auth/callback`
- Click "Register application", copy **Client ID** and generate a **Client Secret**

### 4. Create D1 Database
```bash
wrangler d1 create snacklist-db
```
Copy the `database_id` from the output and update `wrangler.toml` (replace `database_id = "local"`).

### 5. Run D1 Migration
```bash
wrangler d1 execute snacklist-db --file=migrations/0001_init.sql
```

### 6. Set Cloudflare Secrets
```bash
wrangler pages secret put GITHUB_CLIENT_ID
wrangler pages secret put GITHUB_CLIENT_SECRET
wrangler pages secret put JWT_SECRET
```
For JWT_SECRET, generate a random 32+ char string: `openssl rand -hex 32`

### 7. Create `.dev.vars` for Local Development
```
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
JWT_SECRET=local-dev-secret-at-least-32-characters
SITE_URL=http://localhost:8788
```

### 8. (Optional) Cloudflare Browser Cache TTL
Zone `narun.in` → Caching → Configuration → Browser Cache TTL is 4 hours, which overrides the
site's `Cache-Control: no-cache` for `/js` and `/css`. Set it to **Respect Existing Headers** so
browsers always revalidate app code after a deploy. (The site self-heals without this.)

## Completed
*(items move here once done)*
