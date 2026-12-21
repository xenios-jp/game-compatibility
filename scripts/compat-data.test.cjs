const assert = require("node:assert/strict");
const test = require("node:test");

const helpers = require("./compat-data.cjs");

function validSections(overrides = {}) {
  return {
    "Game Name": "Halo 3",
    "Title ID": "4D5307E6",
    Platform: "iOS",
    Device: "iPhone 15",
    "OS Version": "26.0",
    Architecture: "ARM64",
    "GPU Backend": "MSL (Metal Shading Language)",
    "Compatibility Status": "Playable — Game can be played start to finish with minor issues",
    Performance: "Great — Runs at or near full speed",
    "XeniOS Version": "2.0.1",
    "Build Channel": "Release",
    "Build Number": "9730",
    Notes: "Campaign reaches gameplay.",
    ...overrides,
  };
}

test("uses required form identity when the issue title is unchanged", () => {
  const { report, errors } = helpers.normalizeIssueFormReport(
    { title: "[Compatibility Report]" },
    validSections()
  );

  assert.deepEqual(errors, []);
  assert.equal(report.titleId, "4D5307E6");
  assert.equal(report.title, "Halo 3");
  assert.equal(report.build.channel, "self-built");
  assert.equal(report.build.official, false);
});

test("keeps compatibility with reports that encode identity in the title", () => {
  const sections = validSections();
  delete sections["Game Name"];
  delete sections["Title ID"];

  const { report, errors } = helpers.normalizeIssueFormReport(
    { title: "4D5307E6 — Halo 3" },
    sections
  );

  assert.deepEqual(errors, []);
  assert.equal(report.titleId, "4D5307E6");
  assert.equal(report.title, "Halo 3");
});

test("rejects placeholder titles when the identity fields are absent", () => {
  const sections = validSections();
  delete sections["Game Name"];
  delete sections["Title ID"];

  const { report, errors } = helpers.normalizeIssueFormReport(
    { title: "[TITLE_ID] — [GAME_NAME]" },
    sections
  );

  assert.equal(report, null);
  assert.match(errors[0], /Game Name/);
});

test("rejects impossible iOS architecture and GPU combinations", () => {
  const { errors } = helpers.normalizeIssueFormReport(
    { title: "[TITLE_ID] — [GAME_NAME]" },
    validSections({
      Architecture: "x86_64",
      "GPU Backend": "MSC (Metal Shader Converter)",
    })
  );

  assert.ok(errors.includes("iOS reports can only use ARM64."));
  assert.ok(errors.includes("iOS reports can only use MSL."));
});

test("rejects incompatible status and performance combinations", () => {
  const { errors } = helpers.normalizeIssueFormReport(
    { title: "[TITLE_ID] — [GAME_NAME]" },
    validSections({
      "Compatibility Status": "Doesn't Boot — Does not boot or crashes immediately",
      Performance: "Great — Runs at or near full speed",
    })
  );

  assert.ok(errors.some((error) => error.includes('status "nothing"')));
});

const { rebuild, holdIssue } = require("./rebuild.cjs");
const names = require("../data/device-names.json");

test("identifier separators survive, and device labels are idempotent", () => {
  const name = helpers.canonicalizeDeviceName;
  assert.equal(name("iPhone 12"), "iPhone 12");
  assert.equal(name("iPhone13,2"), "iPhone 12");
  assert.notEqual(name("iPhone1,2"), "iPhone 12");
  assert.equal(name("MacBoo Pro M4"), name("MacBook Pro (M4)"));
  assert.equal(name("iPad Air(13 inch)"), "iPad Air 13-inch");
  assert.notEqual(name("iPad Pro M2"), name("iPad Pro 11-inch (M2)"));
  for (const key of Object.keys(names)) assert.equal(name(name(key)), name(key), key);
});

test("unverified version fields never guess between conflicting builds", () => {
  assert.deepEqual(helpers.cleanVersionFields("2.1 (9852)", "9852"), { appVersion: "2.1", buildNumber: "9852" });
  assert.equal(helpers.cleanVersionFields("2.1-9852", "9857").buildNumber, undefined);
});

test("preserve multiple threads and form-only reports, deduplicating copied comments", () => {
  const body = Object.entries(validSections()).map(([k,v]) => "### " + k + "\n\n" + v).join("\n\n");
  const issue = { number: 1, title: "4D5307E6 — Halo 3", created_at: "2026-01-02T00:00:00Z", updated_at: "2026-01-02T00:00:00Z", body };
  const second = { ...issue, number: 2, body: body.replace("iPhone 15", "iPhone 12") };
  const comment = { ...issue, body: "| Field | Value |\n|---|---|\n| **Status** | Intro |\n| **Device** | iPhone 17 |\n| **Platform** | iOS |\n| **OS Version** | 26 |", created_at: "2026-01-02T10:00:00Z" };
  const conflict = { ...comment, body: comment.body.replace("iPhone 17","Mac mini (M2)") };
  const [game] = rebuild([issue,second], new Map([[1,[comment,comment,conflict]]]), [], null);
  assert.deepEqual(game.reports.map(r=>r.device), ["iPhone 17","iPhone 12","iPhone 15"]);
  assert.equal(game.summaries.all.reportCount, 3);
  assert.equal(game.lastReport.device,"iPhone 17");
  assert.ok(holdIssue(656));
});

test("published snapshot has distinct routes, matching discussions and consistent reports", () => {
  const games = require("../data/compatibility.json");
  const { discussions } = require("../data/discussions.json");
  for (const key of ["titleId","slug"]) assert.equal(new Set(games.map(g=>g[key])).size, games.length);
  for (const game of games) {
    assert.ok(game.slug && game.titleId !== "00000000");
    assert.equal(discussions[game.titleId]?.issueNumber, game.issueNumber);
    assert.equal(game.summaries.all.reportCount, game.reports.length);
    assert.equal(game.lastReport.device, game.reports[0].device);
    assert.equal(new Set(game.reports.map(r=>JSON.stringify(r))).size, game.reports.length);
    for (const r of game.reports) {
      assert.equal(helpers.canonicalizeDeviceName(r.device),r.device);
      assert.ok(r.platform === "ios" ? !/^(Mac|iMac)/.test(r.device) : !/^iP/.test(r.device));
    }
  }
});

test("correct a known checksum only for its original issue and retain provenance", () => {
  const issue = { number: 81, title: "F11B4A49 - Need for Speed - Most Wanted (2005)",
    created_at: "2026-03-08T00:00:00Z", updated_at: "2026-03-08T00:00:00Z" };
  const { "Game Name": name, "Title ID": id, ...fields } = validSections();
  issue.body = Object.entries(fields).map(([k,v]) => "### " + k + "\n\n" + v).join("\n\n");
  const [game] = rebuild([issue], new Map(), [], null);
  assert.equal(game.titleId, "454107D9");
  assert.equal(game.reports[0].reportedTitleId, "F11B4A49");
  assert.equal(rebuild([{ ...issue, number: 999 }], new Map(), [], null)[0].titleId, "F11B4A49");
});
