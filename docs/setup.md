# Set it up from scratch

This is everything needed to go from nothing to a pull request that gets a demo video comment: accounts, tokens, the Sprite, the connectors, the trigger and the test. Every command below was run for real while building this project, on Windows with PowerShell and Git Bash. Where a step is a trap, it says so.

Names used below: org `MYORG`, Sprite `mr-video`, repository `OWNER/REPO` (a Flutter app).

## 0. What you need

| Thing | Why |
|---|---|
| A Fly.io account | Sprites run there |
| The `sprite` CLI | Creates the Sprite and pushes files. Install: `iwr https://sprites.dev/install.ps1 -useb \| iex` (Windows) or `curl -fsSL https://sprites.dev/install.sh \| sh` |
| A GitHub repository with a Flutter app | The pull requests to film |
| `gh` (GitHub CLI), logged in | Sets repository secrets, opens pull requests |
| Node 20+ | Runs the helper scripts (the Sprite already has Node 24) |
| A Claude subscription | The Sprite runs Claude Code to write each scenario |

Use PowerShell, not Git Bash, to talk to the Sprite. Git Bash rewrites `mr-video:/home/sprite/...` into a Windows path and `sprite file push` then fails with `directory \home\sprite does not exist`. (`MSYS_NO_PATHCONV=1` also works.)

## 1. Log in and create the Sprite

```powershell
sprite login -o MYORG          # opens the browser; this step is yours (login and 2FA)
sprite create -o MYORG --skip-console mr-video
sprite exec -o MYORG -s mr-video -- bash -c 'nproc; free -m | sed -n 2p; node -v; claude --version'
```

`sprite login` without `-o` may create a token for a different organization than the one you meant. Check with `sprite org list` and `sprite list -o MYORG`.

The Sprite used here had 8 CPUs, about 16 GB of RAM, a 99 GB disk, Node 24 and Claude Code preinstalled. It had no ffmpeg.

## 2. Put the code on the Sprite

`sprite file push -r` created files with backslashes in their names instead of folders. Push a tarball and extract it inside the Sprite:

```powershell
tar -czf $env:TEMP\skill.tgz -C skills flutter-mr-video          # run from the repository root
sprite file push -o MYORG -s mr-video -p $env:TEMP\skill.tgz mr-video:/home/sprite/skill.tgz
sprite exec -o MYORG -s mr-video -- bash -c 'mkdir -p /home/sprite/skills /home/sprite/examples /home/sprite/mrvideo && tar -xzf /home/sprite/skill.tgz -C /home/sprite/skills && rm /home/sprite/skill.tgz'
sprite file push -o MYORG -s mr-video -p server\server.mjs   mr-video:/home/sprite/mrvideo/server.mjs
sprite file push -o MYORG -s mr-video -p server\status.mjs   mr-video:/home/sprite/mrvideo/status.mjs
sprite file push -o MYORG -s mr-video -p server\bootstrap.sh mr-video:/home/sprite/bootstrap.sh
sprite file push -o MYORG -s mr-video -p examples\pure_engine_demo_app.dart mr-video:/home/sprite/examples/pure_engine_demo_app.dart
# repeat the last line for the other two files in examples/
```

Install ffmpeg and Flutter (a long command: keep it in the foreground, because the open connection keeps the Sprite awake):

```powershell
sprite exec -o MYORG -s mr-video -- bash /home/sprite/bootstrap.sh
```

`bootstrap.sh` installs ffmpeg and Flutter 3.41.1. Other Flutter versions are installed on demand: the server reads `.fvmrc` from the pull request and installs that version under `~/sdk/` the first time it is needed (about 1 GB, then cached on the Sprite's disk).

## 3. Tokens and secrets

| Secret | Where it lives | How to get it |
|---|---|---|
| Webhook secret | Sprite file `~/mrvideo/secret` (mode 600) and the repository secret `SPRITE_SECRET` | Any random string: `openssl rand -hex 32` or `[Convert]::ToHexString((1..32 \| % {Get-Random -Max 256}))` |
| Claude Code token | Sprite file `~/mrvideo/claude_token` (mode 600) | `claude setup-token` on your machine; it opens the browser and prints a one-year token. It uses your subscription |
| GitHub OAuth | Inside the Fly connector (never on the Sprite) | Step 4 |
| GitHub personal access token | Inside the Fly Custom API connector (never on the Sprite) | Step 4. Classic token, scope `repo`, 30 days |

Write the two files from your machine without printing them:

```powershell
[IO.File]::WriteAllText("$env:TEMP\secret", "<your secret>")
sprite file push -o MYORG -s mr-video -p $env:TEMP\secret mr-video:/home/sprite/mrvideo/secret
# same for claude_token
sprite exec -o MYORG -s mr-video -- bash -c 'chmod 600 /home/sprite/mrvideo/secret /home/sprite/mrvideo/claude_token'
Remove-Item $env:TEMP\secret
```

The Claude token shares the usage limit of your subscription. When the 5-hour limit is hit, jobs fail with the message `You've hit your 5-hour limit`. This is not an expired session: the same token works again after the reset.

## 4. The two connectors

A connector keeps a credential inside Fly's gateway. The Sprite calls `https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>` with no `Authorization` header: the gateway recognises the Sprite and adds the credential. Calls from outside a running Sprite get 401.

You need two, because the OAuth GitHub connector forwards everything to `api.github.com`, and GitHub only accepts a video attachment at `uploads.github.com`. Letting the OAuth connector pass `/user-attachments/*` does not help: the request reaches `api.github.com/user-attachments/assets`, which does not exist (404, tested).

Run these from your machine. `sprite api` calls the Fly API with your org token; pass curl options after `--`.

**a) GitHub OAuth connector** (reads pull requests and posts the comment):

```powershell
sprite api -o MYORG "/v1/oauth/github/authorize?scopes=repo" -- -s     # prints { authorize_url, state }
# open authorize_url in the browser and approve (your step)
sprite api -o MYORG /v1/oauth/connections -- -s                          # note the connection id
```

The `repo` scope covers every private repository of the account. The access policy is what narrows the Sprite to one repository:

```powershell
$policy = '{"access_policy":{"name_prefix":"mr-video","allowed_endpoints":["/repos/OWNER/REPO/*","/users/*"]}}'
[IO.File]::WriteAllText("$env:TEMP\policy.json", $policy)
sprite api -o MYORG /v1/oauth/connections/<GITHUB_CONNECTION_ID> -- -s -X PUT -H "Content-Type: application/json" -d "@$env:TEMP\policy.json"
```

The `PUT` response did not echo the policy back, so verify it from inside the Sprite (step 8).

**b) Custom API connector** for the upload:

```json
{
  "name": "github-uploads",
  "base_api_url": "https://uploads.github.com",
  "access_token": "<classic PAT with the repo scope>",
  "auth_method": "header",
  "auth_header_prefix": "Bearer",
  "access_policy": {
    "name_prefix": "mr-video",
    "allowed_endpoints": ["/user-attachments/*"]
  }
}
```

```powershell
sprite api -o MYORG /v1/oauth/connections/custom_api -- -s -X POST -H "Content-Type: application/json" -d "@$env:TEMP\custom.json"
```

The response carries the connection `id` and a `usage_snippet`. Delete `custom.json` afterwards. The upload endpoint is undocumented and needs a user token: a GitHub App installation token (what an Action's `GITHUB_TOKEN` is) was reported to get a 404 there. The gateway limits a request to 8 MB; the demo videos are about 2 MB.

## 5. Configure the server and start it

`~/mrvideo/config.json` on the Sprite (mode 600):

```json
{
  "connectionId": "<GITHUB_CONNECTION_ID>",
  "uploadBase": "https://api.sprites.dev/v1/gateway/custom_api/<CUSTOM_CONNECTION_ID>",
  "allowedRepos": ["OWNER/REPO"]
}
```

```powershell
sprite exec -o MYORG -s mr-video -- sprite-env services create mrvideo --cmd node --args /home/sprite/mrvideo/server.mjs --http-port 8080
sprite url update -o MYORG -s mr-video --auth public
sprite info -o MYORG -s mr-video          # shows the public URL
```

The URL is public on purpose, so GitHub's runner can reach it; every route except `/healthz` needs the secret. A service survives the Sprite sleeping and comes back when it wakes.

Open the Sprite URL in a browser: it is a status page that runs a doctor (see step 8). Right after starting, the connector and Claude Code rows may say "checking..." for a few seconds; the page refreshes itself.

## 6. Wake it from CI

**GitHub Actions** (tested): copy `ci/github-actions.yml` to `.github/workflows/mr-video.yml` in the Flutter repository, and set the secrets:

```powershell
"https://<your-sprite>.sprites.app" | gh secret set SPRITE_URL --repo OWNER/REPO
"<your secret>"                     | gh secret set SPRITE_SECRET --repo OWNER/REPO
```

The workflow is one `curl` with `permissions: {}`. It does not wait for the Sprite, because a pipeline that waits is billed for the waiting (the first version of this project did, at 84 to 89 s per run, and was wrong).

**GitLab CI** (reference, not tested): `ci/gitlab-ci.yml` sends the same trigger. The server does not talk to GitLab yet; see `docs/limits-and-lessons.md`.

## 7. Open a pull request

Any change to a Flutter screen will do. Open the pull request: the Action finishes in a few seconds, and about a minute and a half later the Sprite comments with the video.

## 8. Verify it (the proof commands)

From inside the Sprite (`sprite exec ... -- bash -c '...'`):

```bash
G=https://api.sprites.dev/v1/gateway/github/<GITHUB_CONNECTION_ID>
curl -s -o /dev/null -w "%{http_code}\n" $G/repos/OWNER/REPO/pulls?per_page=1     # 200: allowed
curl -s -o /dev/null -w "%{http_code}\n" $G/repos/OWNER/OTHER-REPO/pulls          # 403: outside the policy
curl -s -o /dev/null -w "%{http_code}\n" $G/user                                  # 403: outside the policy
curl -s -o /dev/null -w "%{http_code}\n" https://api.github.com/repos/OWNER/REPO/pulls   # 404: no direct access
echo "GITHUB_TOKEN='${GITHUB_TOKEN:-}' GH_TOKEN='${GH_TOKEN:-}'"                  # both empty
```

From outside, open `https://<your-sprite>.sprites.app/` in a browser. The status page lists the tools and the skill files found on the Sprite, whether both connectors answer, whether Claude Code is authenticated (a tiny real call, at most once an hour), the configuration and the last jobs. `/status.json` has the same data. The page is public, so it shows only yes or no answers and counts, never a secret, a connector id or a repository name. The same checks by hand:

```powershell
curl.exe -s https://<your-sprite>.sprites.app/healthz                                          # {"ok":true,...}
curl.exe -s -o NUL -w "%{http_code}" https://<your-sprite>.sprites.app/jobs/00000000-0000-0000-0000-000000000000                       # 403 (no secret)
curl.exe -s -o NUL -w "%{http_code}" -H "X-Webhook-Secret: <secret>" https://<your-sprite>.sprites.app/jobs/00000000-0000-0000-0000-000000000000   # 404
```

After a job: `~/work` is empty, `~/mrvideo/jobs/<id>/` holds only `state.json` (and `log.txt` if the job failed), `tasks` is empty (`curl --unix-socket /.sprite/api.sock http://sprite/v1/tasks`), and the job's `state.json` shows `claude-sonnet-5-5` as the only model and the cost.

Check that the Sprite sleeps: `sprite api -o MYORG /v1/sprites/mr-video -- -s` shows `status`. It went from `warm` to `cold` about 65 s after the last activity.

## 9. Clean up after a demo

Revoke the GitHub personal access token (github.com/settings/tokens): the upload connector stops working until you create another. Delete the connectors you no longer need. `sprite destroy -o MYORG -s mr-video` removes the Sprite and everything on it.
