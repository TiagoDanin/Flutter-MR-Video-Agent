# What this project uses from Fly.io Sprites

Facts first-hand from building this are marked **measured** or **tested**. Facts that come from the Sprites documentation and were not independently checked are marked **docs**.

## The Sprite

A Sprite is a Linux machine with a persistent disk that sleeps when idle and wakes when something calls it. The one used here (`mr-video`):

- 8 CPUs, about 16 GB of RAM, a 99 GB disk. Node 24 and Claude Code 2.1 were already installed; ffmpeg was not. **(measured)**
- A public HTTPS URL, `https://<name>-<id>.sprites.app`, that routes to port 8080 or the first open HTTP port. By default it needs org membership; `sprite url update --auth public` makes it open. **(docs, tested)**

## Waking and sleeping

- A request to the URL wakes a cold Sprite: a cold Sprite answered `/healthz` in **0.95 s**. **(measured)**
- After the last activity, the Sprite went `warm` within about 2 s and `cold` about **65 s** later (polled every 4 s). **(measured)**
- Dormant means no compute billing (**docs**: billed per second of use, free when idle).
- What counts as activity (**docs**): an HTTP or API request in flight, output on an exec session, an open TCP connection, or an active task. A Sprite with no activity goes idle even if a background process is still running, so a job must hold a task (below).

## Services

`sprite-env services create <name> --cmd <bin> --args <args> --http-port 8080` registers a process that survives the Sprite sleeping and restarts when it wakes. **(tested)** This is how `server.mjs` runs. Processes started by `sprite exec` stop when the Sprite sleeps (**docs**).

## Tasks: stay awake while working

The server calls the Sprite's runtime API on a Unix socket, with no token:

```
PUT    http://sprite/v1/tasks/mrvideo-job   {"expire": "5m"}     # renewed every 60 s while a job runs
DELETE http://sprite/v1/tasks/mrvideo-job                        # released when the job ends
```

over `/.sprite/api.sock`. **(tested)** If the server dies, the task expires by itself after 5 minutes and the Sprite can sleep. The maximum per task is 1 hour (**docs**).

## Checkpoints

`POST http://sprite/v1/checkpoint` on the same socket snapshots the disk. The server takes one before any pull-request code lands on disk; the call returned 200. **(tested)** Checkpoints capture the disk, not running processes (**docs**).

## Connectors

A connector stores a credential in Fly's gateway. This project uses two:

| Connector | Provider | Base | What it does |
|---|---|---|---|
| GitHub (OAuth) | `github` | `api.github.com` | Reads the pull request, the author, the commits, the diff and the code; posts and edits the comment |
| `github-uploads` | `custom_api` | `uploads.github.com` | Uploads the MP4 as a GitHub attachment |

The Sprite calls `https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>` with no `Authorization` header. **(tested)**

Access policy (`PUT /v1/oauth/connections/<id>` with `{"access_policy": {...}}`) has `name_prefix`, `sprite_labels`, `allow_all`, `allowed_endpoints` and `blocked_endpoints`. With no policy a connector serves no Sprite. Tested from inside the Sprite: the allowed repository answered 200, another repository of the same account answered 403 `endpoint is not in allowed list`, and so did `/user`. **(tested)**

Other things observed:

- The gateway limits a request to **8 MB** (it says so in the connector's usage snippet). The demo videos are about 2 MB.
- `POST /v1/oauth/connections/custom_api` returns the connection `id` and a `usage_snippet`. The Custom API connector can point at any HTTPS host, which is how a second GitHub host gets in.

## CLI notes

- `sprite api -o ORG /v1/... -- <curl options>` calls the Fly API with your org token. Use `-s` to silence curl's progress bar, and parse the first `{...}` of the output.
- `sprite file push` takes `-p` to create parent folders. Do not use `-r`: it made files with backslashes in their names (tested). Push a tarball.
- Use PowerShell on Windows. Git Bash rewrites the `/home/sprite/...` path.
- `sprite login` creates a token for one organization at a time. Check `sprite org list`.
