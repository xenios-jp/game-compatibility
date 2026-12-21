"use strict";

const h = require("./compat-data.cjs");

// Hold only the affected threads. Leave the original submissions on GitHub
// so a moderator can correct them and remove the hold.
const holds = new Map([
  [18, "Placeholder ID 00000000, edition unconfirmed"],
  [656, "Placeholder title and device, flagged by a reviewer"],
  [882, "Partition utility and repeated junk submissions, not a game test"],
]);
const holdIssue = number => holds.has(number);

// Verified against the Xbox title ID catalog. Executable names can be shared
// across releases, so never infer a game from a file name alone.
const titles = {
  "535107FA": "Deus Ex: Human Revolution",
  "4B4E085C": "Metal Gear Solid V: Ground Zeroes",
  "58410A8D": "Dead Rising 2: Case Zero",
  "584111EC": "NBA Jam: On Fire Edition",
  "58410AC2": "SEGA Rally Online Arcade",
  "5454081A": "Bully: Scholarship Edition",
  "54540832": "Bully: Scholarship Edition",
  "545407D6": "Bully: Scholarship Edition",
  "5454087A": "NBA 2K11",
  "5841085C": "N+",
  "5443000D": "Ninja Gaiden Black (Europe)",
  "454109DB": "FIFA 15",
  "454109C3": "FIFA 14",
  "454108F9": "Harry Potter and the Deathly Hallows: Part 1",
  "4D5308AB": "Gears of War 3",
  "545407EF": "NBA 2K7",
  "534507D6": "Sonic the Hedgehog",
  "54540894": "NBA 2K12",
  "454109DC": "NHL 15",
  "41560905": "The Amazing Spider-Man 2",
  "4156084C": "Transformers: War for Cybertron",
  "4D530004": "Halo: Combat Evolved",
  "4D53005F": "Voodoo Vince",
  "4D530A81": "Minecraft: Xbox 360 Edition",
  "454107E6": "2006 FIFA World Cup",
};
const primary = { "bully-scholarship-edition": "5454081A", bioshock: "545407D8", "call-of-duty-classic": "58410957" };

function cleanGames(games) {
  const normalized = games.map(game => {
    const title = titles[game.titleId] || game.title;
    const slug = titles[game.titleId] ? h.slugify(title) : game.slug || h.slugify(title) || game.titleId.toLowerCase();
    return { ...game, title, slug };
  });
  const owners = new Map();
  for (const { slug, titleId } of normalized) {
    if (!owners.has(slug) || primary[slug] === titleId) owners.set(slug, titleId);
  }
  for (const game of normalized) {
    if (owners.get(game.slug) !== game.titleId) {
      const base = game.slug + "-" + game.titleId.toLowerCase();
      game.slug = base;
      for (let i = 2; owners.has(game.slug); i++) game.slug = base + "-" + i;
      owners.set(game.slug, game.titleId);
    }
  }
  return normalized.sort((a,b) => a.title.localeCompare(b.title, "en") || a.titleId.localeCompare(b.titleId));
}

// A checksum and two mistyped IDs from specific submissions. These are
// NOT global aliases. A corrected issue or another edition keeps its own ID.
const corrections = new Map([
  [81, ["F11B4A49", "454107D9", "Need for Speed - Most Wanted (2005)"]],
  [292, ["54549852", "54540852", "NBA 2K10"]],
  [146, ["454107E3", "454107F7", "NBA Street Homecourt"]],
]);

function identity(issue) {
  const parsed = h.parseIssueTitle(issue.title);
  const correction = corrections.get(issue.number);
  if (parsed && correction && parsed.titleId === correction[0] && parsed.gameName === correction[2]) {
    return { ...parsed, titleId: correction[1], reportedTitleId: parsed.titleId };
  }
  if (parsed) return parsed;
  const { report, errors } = h.normalizeIssueFormReport(issue, h.parseIssueSections(issue.body));
  return errors.length ? null : { titleId: report.titleId, gameName: report.title };
}

function readReport(item, issue) {
  const trusted = ["OWNER","MEMBER","COLLABORATOR"].includes(item.author_association) || item.user?.type === "Bot";
  const row = h.parseReportFromMarkdown(item.body, item.created_at, { trustWorkerMetadata: trusted });
  if (row) {
    const id = item.body.match(/\*\*Title ID\*\*\s*\|\s*`?([0-9a-f]{8})/i)?.[1];
    const info = identity(issue);
    if (id && ![info?.titleId, info?.reportedTitleId].includes(id.toUpperCase())) return null;
    if ((row.platform === "macos" && /^iP(?:hone|ad)/i.test(row.device)) ||
        (row.platform === "ios" && (/^(Mac|iMac)/i.test(row.device) ||
          row.arch !== "arm64" || row.gpuBackend !== "msl"))) return null;
    return row;
  }
  if (item !== issue) return null;

  // Earlier GitHub forms kept headings instead of a Markdown table.
  const sections = h.parseIssueSections(issue.body);
  if (!sections["Compatibility Status"]) return null;
  const { report, errors } = h.normalizeIssueFormReport(issue, sections);
  const info = identity(issue);
  if (!report || ![info?.titleId, info?.reportedTitleId].includes(report.titleId)) return null;
  // Some older forms allowed an unrated test that reached gameplay.
  if (errors.length && !(errors.length === 1 && errors[0].startsWith('Performance "n/a"'))) return null;
  const { device, platform, osVersion, arch, gpuBackend, status, perf, notes, build } = report;
  return { device, platform, osVersion, arch, gpuBackend, status,
    perf: errors.length ? undefined : perf, date: issue.created_at.slice(0, 10),
    notes, source: "github", build: build || undefined };
}

function rebuild(issues, comments, existingGames, releaseBuilds) {
  const previous = new Map(existingGames.map(game => [game.titleId, game]));
  const groups = new Map();
  for (const issue of issues) {
    if (issue.pull_request || holdIssue(issue.number)) continue;
    const info = identity(issue);
    if (!info || info.titleId === "00000000") continue;
    const group = groups.get(info.titleId) || [];
    group.push(issue);
    groups.set(info.titleId, group);
  }

  const games = [];
  for (const [titleId, group] of groups) {
    group.sort((a,b) => b.updated_at.localeCompare(a.updated_at) || b.number - a.number);
    const current = group[0];
    const carry = previous.get(titleId);
    const rows = [];
    for (const issue of group) {
      for (const item of [issue, ...(comments.get(issue.number) || [])]) {
        const report = readReport(item, issue);
        if (!report) continue;
        const original = identity(issue)?.reportedTitleId;
        if (original) report.reportedTitleId = original;
        report.osVersion = report.osVersion.replace(/^(?:iOS|iPadOS|mac\s*OS)\s*(?=\d)/i, "")
          .replace(/\s*\(for mac\s*OS\)$/i, "");
        if (/^\d+(?:\.\d+)+-\d+$/.test(report.osVersion)) report.osVersion = "Unknown";
        rows.push({ report, at: item.created_at });
      }
    }
    rows.sort((a,b) => b.at.localeCompare(a.at));
    const reports = [...new Map(rows.map(({ report }) => [JSON.stringify(report), report])).values()];
    if (!reports.length) continue;
    const latest = reports[0];
    const { device, platform, osVersion, arch, gpuBackend } = latest;
    const title = carry?.title || identity(current).gameName;
    games.push(h.decorateGame({
      slug: carry?.slug || h.slugify(title), title, titleId,
      status: latest.status, perf: latest.perf || "n/a", tags: carry?.tags || [],
      platforms: [...new Set(reports.map(r => r.platform))],
      lastReport: { device, platform, osVersion, arch, gpuBackend },
      updatedAt: latest.date, notes: latest.notes, reports, screenshots: carry?.screenshots || [],
      issueNumber: current.number, issueUrl: current.html_url,
    }, releaseBuilds));
  }
  return cleanGames(games);
}
module.exports = { rebuild, cleanGames, holdIssue, identity, readReport };
