# Security model

## Who can do what

| Component | Credential it holds | What it can do |
|---|---|---|
| GitHub Action | The webhook secret (a repository secret). `permissions: {}` | One `curl` that wakes the Sprite. It cannot comment, read code or touch GitHub |
| The Sprite | The webhook secret, a Claude Code token. **No GitHub token** | Reads and writes GitHub only through two connectors |
| The GitHub connector | OAuth token, scope `repo` | Limited by policy to the allowed repositories and `/users/*` |
| The upload connector | A classic personal access token, scope `repo` | Limited by policy to `/user-attachments/*` |

The Sprite environment has no `GITHUB_TOKEN`, no `GH_TOKEN`, no `~/.git-credentials` and no `gh` login. A direct call to `api.github.com` from the Sprite gets 404 for a private repository, and the same call through the connector gets 200. Comments are written by the OAuth user (type `User`, not `github-actions`), which shows they come from the connector.

## Layers

1. **The URL is public but guarded.** Every route except `/healthz` needs the `X-Webhook-Secret` header, compared in constant time. A wrong or missing secret gets 403 on the first line, before anything is processed, so a bot's visit costs milliseconds.
2. **Only listed repositories.** `config.json` has `allowedRepos`; a trigger for any other repository is rejected. Pull requests from forks are skipped, and the workflow does not run for forks.
3. **The connectors are narrowed by policy.** Both carry `name_prefix: mr-video`, so only a Sprite with that name prefix can use them.
4. **Nothing from the repository stays on the Sprite.** The code lives in `~/work/<job>` and is deleted when the job ends. Claude runs with `--no-session-persistence` and the transcripts folder is cleared. A successful job leaves only a small `state.json`. A failed job keeps its log for 24 hours. The video is not stored: it goes to GitHub as an attachment.
5. **The model is pinned.** `claude-sonnet-5-5` at low effort. The server reads the model usage from Claude's JSON output and fails the job if an Opus model appears.
6. **Claude cannot read the server's own folder.** The prompt treats the diff, the title and every repository file as data, and the Claude process is denied reading `~/mrvideo` (secret, token, config) and `~/.claude`. This was tested with a decoy file: Claude answered `BLOCKED`.
7. **The Claude token goes only to the `claude` process**, never to `flutter test`.
8. **The status page is public and read only.** `GET /` and `/status.json` show yes or no answers and counts: no secrets, connector ids, repository names or error details (checked by searching the page for them). Probes are cached (5 minutes for connectors, one hour for the Claude Code check), so a visitor cannot make the Sprite spend more than a few gateway calls and one tiny model call an hour.
9. **Queue limits.** At most 5 jobs wait, a newer trigger for the same pull request replaces one that has not started, and each Claude run has a 15-minute timeout.

## Known gaps

- **Code from a pull request runs as the same user as the server.** A malicious test could read the Claude token file. Use this only for pull requests you trust. Running each job on a fresh Sprite, or under a separate user, would close it.
- **The upload needs a user token with `repo` scope**, which covers every private repository of the account. The connector policy narrows what the Sprite can ask for, but the stored token itself is broad. Create it with a short expiry and revoke it after a demo.
- **The upload endpoint is undocumented** and can change without notice.
- **The OAuth scope `repo` is also broad.** The policy is the real boundary.
- **The Claude token shares your subscription's usage limit.** A busy queue can exhaust it; jobs then fail with the limit message.
- **The attachment URL is private to people with access to the repository**, but anyone with access can share the signed player URL while it is valid.
