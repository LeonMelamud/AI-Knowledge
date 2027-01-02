# Moving ai-know.org from GitHub Pages to Vercel

Prepared Jan 2, 2027. Nothing here has been done: the site is on GitHub Pages and stays
there until Leon decides. The repository already builds for both hosts.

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

Everything that updates the site pushes to `main` or relies on the daily 06:00 UTC run of
`static.yml`, so keep that workflow in charge and add a second job to it. Add three
repository secrets: `VERCEL_TOKEN` (vercel.com/account/tokens), and `VERCEL_ORG_ID` and
`VERCEL_PROJECT_ID` from `client/.vercel/project.json`.

```yaml
  deploy-vercel:
    runs-on: ubuntu-latest
    env:
      VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}
      VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
      VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: "24"
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install --quiet pyyaml && python client/scripts/validate-content.py
      - working-directory: client
        run: |
          npx vercel@latest pull --yes --environment=production
          npx vercel@latest build --prod
          npx vercel@latest deploy --prebuilt --prod
```

`vercel build` runs the headline and news image fetches itself. Git deployments are off in
`vercel.json`, so connecting the repository to the project would not deploy twice.

Keep the Pages job. While both run, going back is a DNS change and nothing else.

## 3. Move the domain

```bash
vercel domains add ai-know.org ai-know
vercel domains add www.ai-know.org ai-know
vercel domains verify ai-know.org --project ai-know   # prints the A record to use
```

In the project's domain settings, redirect `www.ai-know.org` to `ai-know.org`.

At Namecheap, change only the apex:

| Record | Today | After |
| --- | --- | --- |
| `@` A | 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 | the one address Vercel prints |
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
   [`mcp-registry/`](mcp-registry/). On macOS use OpenSSL 3 (`brew install openssl@3 mcp-publisher`):

   ```bash
   O=/opt/homebrew/opt/openssl@3/bin/openssl
   $O genpkey -algorithm Ed25519 -out ~/ai-know-mcp.pem    # keep it out of the repository
   echo "v=MCPv1; k=ed25519; p=$($O pkey -in ~/ai-know-mcp.pem -pubout -outform DER | tail -c 32 | base64)"
   # add that line as a TXT record on ai-know.org (@), wait until `dig TXT ai-know.org` shows it
   MCP_PRIVATE_KEY="$($O pkey -in ~/ai-know-mcp.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')" \
     mcp-publisher login dns --domain ai-know.org
   mcp-publisher publish docs/mcp-registry/knowledge.server.json
   mcp-publisher publish docs/mcp-registry/docs.server.json
   ```

2. Add an `mcp.json` with the two addresses next to the root `plugin.json`.
3. Update [`agent-readiness.md`](agent-readiness.md): the "Not possible on GitHub Pages" list is then done.
