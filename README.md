# XeniOS Game Compatibility

Public compatibility tracking for XeniOS lives here.

This repository owns:

- compatibility issues and issue templates
- canonical `data/compatibility.json`
- canonical `data/discussions.json`
- compatibility screenshots stored under `public/compatibility/screenshots/`

The public website at [xenios.jp](https://xenios.jp) mirrors the JSON snapshots from this repo and builds from local committed data only.

## Data flow

1. Users submit compatibility reports through the app, Discord, or this repo's issue form.
2. Reports are written to GitHub issues in this repo.
3. Workflows rebuild the canonical JSON snapshots.
4. The website repo mirrors those snapshots for offline, deterministic site builds.

## Build identity

Reports may include structured build metadata:

- `buildId`
- `channel` (`release`, `preview`, `self-built`)
- `official`
- `appVersion`
- `buildNumber`
- `commitShort`

Compatibility summaries are derived for:

- `release`
- `preview`
- `all`

The current official release/preview build IDs come from the public website manifest at `xenios-jp/xenios.jp/data/release-builds.json`.

## Local maintenance

Rebuild discussions locally:

```bash
GH_TOKEN="$(gh auth token)" node scripts/build-discussions.mjs
```

Run a full rebuild from issues by dispatching the workflow:

```bash
gh workflow run compat-rebuild.yml -R xenios-jp/game-compatibility
```

## Mirror dispatch

If `WEBSITE_REPO_PAT` is configured in this repo's GitHub Actions secrets, compatibility workflows will send a `repository_dispatch` event to `xenios-jp/xenios.jp` after updating canonical data.

### Compatibility data checks

Run `node --test scripts/*.test.cjs` and `actionlint` before publishing workflow changes.
The rebuild groups all open reports by title ID, accepts both form headings and report tables, and removes identical normalized rows. A game can have several issue threads. Only its most recently updated thread is linked as primary. Report dates come from the submission time, including comments.

Maintain reviewed title corrections and temporary issue holds in `scripts/rebuild.cjs`. A hold excludes a thread from the generated data and leaves the GitHub submission intact. Check the thread and remove the hold when corrected. Review model aliases in `scripts/compat-data.cjs` and hardware identifiers in `data/device-names.json`. Keep ambiguous models separate. An architecture alone cannot identify a model.

GitHub is the source of truth. Rebuild from current issues before publishing a snapshot if new reports arrived during maintenance. Never force-push generated data over newer submissions.

### Title identity and reference checks

Count distinct **tested title IDs**, individual **reports**, and **catalog entries** separately. This tracker stores tests. The website also indexes untested titles, including Xbox Live Indie Games, demos and alternate editions. A title ID is not a media ID or an executable checksum. Multiple editions may have the same display name and different results.

Check the ID against the game's own metadata first. Cross-check [x360db](https://github.com/xenia-manager/x360db) and [the Xbox 360 media list](https://github.com/IronRingX/xbox360-gamelist) by ID, name and edition. Check the XEX CRC and media columns separately. Missing reference data alone does not invalidate a submission. Keep different releases separate unless a specific entry is demonstrably misidentified.

Corrections in `scripts/rebuild.cjs` apply only to a matching issue number, submitted ID and title. The source ID remains in `reportedTitleId`. The Most Wanted correction matches the media list's PAL XEX CRC. NBA 2K10 and NBA Street Homecourt use the matching retail title IDs in the media list and x360db. Recheck the issue and remove its exception if the original is corrected.
