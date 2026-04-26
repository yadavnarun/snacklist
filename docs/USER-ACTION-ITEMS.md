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
- **Action**: Delete current token `cfat_CTF1W908...`, create new one with same permissions
- **Then**: Update GitHub secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` at github.com/yadavnarun/snacklist/settings/secrets/actions
- **Why**: Current token was exposed in chat history

## Completed
*(items move here once done)*
