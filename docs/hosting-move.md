# Moving ai-know.org from GitHub Pages to Vercel

Leon decided on the move on Jan 2, 2027. Done that day: step 1 (project `ai-know` in the Pro
team `leons-projects-b3c8097b`; every check in step 1 passed on a preview address). The
domain still points at GitHub Pages. The repository builds for both hosts.

## What the move adds

GitHub Pages serves files and cannot run code or set headers. Vercel serves the same
files and adds one small function (`client/api/index.js`):

- two MCP servers, `/api/mcp` (the content) and `/api/mcp/docs` (the API documentation)
- a query API, `/api/v1/concepts?q=…`, with JSON errors, a request limit and `RateLimit` headers
- markdown for clients that ask for it (`Accept: text/markdown`), also on a 404
- `Link` headers, the right content type for `/.well-known/api-catalog`, and `/.well-known/oauth-protected-resource`

The pages, the `/api/v1/….json` files, the SDK and every address stay the same.

## How one repository serves both hosts

`VITE_SERVER_SURFACE=1` is set in one place, the `buildCommand` of `client/vercel.json`,
which only Vercel reads. Without it, no page, catalog, OpenAPI file or script mentions
anything from the list above (`client/test/surface.test.mjs` checks that). The privacy
policy also changes with it, because the company that sees visitors' IP addresses changes.

Function use stays low: pages and JSON files never reach the function, and the CDN keeps a
query answer for a day, until the next deployment. Only MCP calls always run it.

## Before you start

- Choose a Vercel team that is active and has room in its limits.
- Install the CLI: `npm i -g vercel@latest`, then `vercel login`.
- At the DNS provider (Namecheap), lower the TTL of the four `@` A records to 5 minutes, and
  wait for the old TTL to pass.

## 1. Create the project and try it on a preview address

```bash
cd client
vercel link                 # new project, for example "ai-know"; this folder is its root
vercel build --prod && vercel deploy --prebuilt --prod --skip-domain
```

`.vercel/` holds the project ids and is ignored by git. Nothing is
public under ai-know.org yet. The command prints an address; check it (turn off Deployment
Protection for the project first, or use `vercel curl`):

```bash
H=https://<the printed address>
curl -sS -i -H 'Accept: text/markdown' $H/ | head            # 200, text/markdown, Vary: Accept
curl -sS -i -H 'Accept: text/html' $H/ | head                # 200, text/html
curl -sS -i -H 'Accept: text/markdown' $H/no-such-page | head # 404, text/markdown
curl -sS -i $H/no-such-page | head -3                        # 404, text/html
curl -sS -i "$H/api/v1/tools?q=image&limit=2"                # 200, JSON, RateLimit-Policy
curl -sS -i $H/api/v1/tools/nope                             # 404, JSON error
curl -sS $H/api/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'        # four tools
```

The function picks its answer from the original address of a request that `vercel.json`
rewrote. That is documented behavior, but it was only tested against the compiled routes on
a local machine, so check the `/api/v1/…` lines with care.

## 2. Move the deployment to GitHub Actions

The `deploy-vercel` job is in `.github/workflows/static.yml` and does nothing until the
repository variable `VERCEL_PROJECT_ID` exists. Create a token at vercel.com/account/tokens
(scope: leon's projects), then:

```bash
gh secret set VERCEL_TOKEN -R LeonMelamud/AI-Knowledge      # paste the token when asked
gh variable set VERCEL_ORG_ID -R LeonMelamud/AI-Knowledge --body team_0JyHsZdQOGGpIrYGQqKicxX2
gh variable set VERCEL_PROJECT_ID -R LeonMelamud/AI-Knowledge --body prj_zXMOqcWlE0H5CQAMUoTyYSNSaxoS
```

To stop Vercel deploys, delete the `VERCEL_PROJECT_ID` variable.

`vercel build` runs the headline and news image fetches itself. Git deployments are off in
`vercel.json`, so connecting the repository to the project would not deploy twice.

Keep the Pages job. While both run, going back is a DNS change and nothing else.

## 3. Move the domain

Done on Jan 2, 2027: both names are attached to the project, and `www` redirects to the apex.
Only the DNS change below is left.

```bash
vercel domains add ai-know.org ai-know
vercel domains add www.ai-know.org ai-know
vercel domains verify ai-know.org --project ai-know   # prints the A record to use
```

In the project's domain settings, redirect `www.ai-know.org` to `ai-know.org`.

At Namecheap, change only the apex:

| Record | Today | After |
| --- | --- | --- |
| `@` A | 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 | two A records: 216.150.1.1 and 216.150.16.1 (printed by Vercel on Jan 2, 2027) |
| `www` CNAME | `ai-know.org` | no change, or the CNAME Vercel prints |
| `qr` CNAME | `leonmelamud.github.io` | **no change** |
| `@` MX and TXT (mail forwarding, SPF) | five `eforward` hosts | **no change** |

Do not move the nameservers to Vercel. That would drop the `qr` record and mail forwarding
unless every record is copied first.

Visitors can see a certificate warning for a few minutes, until Vercel issues the
certificate. Pick a quiet hour, and check with `vercel certs ls` and the commands in step 1
against `https://ai-know.org`.

Leave the custom domain in the repository's Pages settings, so GitHub still knows the
domain if you go back.

## Going back

1. At Namecheap, restore the four A records from the table.
2. Wait for the TTL (5 minutes if lowered) and check `curl -sI https://ai-know.org | grep -i server`: it says `GitHub.com`.
3. If Pages shows a certificate error, remove the custom domain in the Pages settings and add it again.
4. Delete the `deploy-vercel` job.

The Pages build never mentioned the function, so nothing on the site is wrong after going
back. Registry entries would be: see below.

## What happens to everything else

| | Effect |
| --- | --- |
| Weekly news and tools jobs (Hermes) | None. They push to `main`, and the push deploys. |
| `news-refresh.yml` (manual) | None. Merging its pull request deploys. |
| Daily rebuild with fresh headlines | None, as long as the `deploy-vercel` job is in `static.yml`. Vercel alone would not rebuild daily. |
| `feed-health.yml` | None. |
| Hermes publish check (Sat and Sun 11:30) | Works as is: it reads the last `static.yml` run and the live script file. |
| `qr.ai-know.org` | None. It is another repository's Pages site with its own record. |
| Mail at ai-know.org | None, if the nameservers stay. |
| The SDK | None. It reads the static files, which both hosts serve. |
| Page addresses | `/page` still redirects to `/page/` (308 instead of 301). |

## After the move

1. Publish the two servers to the official MCP Registry. The files are in
   [`mcp-registry/`](mcp-registry/). The domain proof is `client/public/.well-known/mcp-registry-auth`
   (public half only); the private key is `~/.config/ai-know/mcp-registry-key.pem` on Leon's Mac, so keep a copy
   in a password manager. On macOS use OpenSSL 3 (`brew install openssl@3 mcp-publisher`), in bash:

   ```bash
   O=/opt/homebrew/opt/openssl@3/bin/openssl
   curl -s https://ai-know.org/.well-known/mcp-registry-auth    # v=MCPv1; k=ed25519; p=...
   mcp-publisher login http --domain ai-know.org --private-key-file <($O pkey -in ~/.config/ai-know/mcp-registry-key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')
   mcp-publisher publish docs/mcp-registry/knowledge.server.json
   mcp-publisher publish docs/mcp-registry/docs.server.json
   ```

2. Add an `mcp.json` with the two addresses next to the root `plugin.json`.
3. Update [`agent-readiness.md`](agent-readiness.md): the "Not possible on GitHub Pages" list is then done.
