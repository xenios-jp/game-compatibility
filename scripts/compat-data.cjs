"use strict";

const DEVICE_NAMES = require("../data/device-names.json");

const STATUS_RANK = {
  playable: 4,
  ingame: 3,
  intro: 2,
  loads: 1,
  nothing: 0,
};

const VALID_STATUSES = Object.keys(STATUS_RANK);
const VALID_PERFS = ["great", "ok", "poor", "n/a"];
const VALID_PLATFORMS = ["ios", "macos"];
const VALID_ARCHS = ["arm64", "x86_64"];
const VALID_GPU_BACKENDS = ["msl", "msc"];
const VALID_CHANNELS = ["release", "preview", "self-built"];
const VALID_STAGES = ["alpha", "beta", "rc", "stable"];
const REPORT_METADATA_PREFIX = "xenios-report-meta:";
const SOURCE_FOOTERS = {
  app: "*Submitted via XeniOS in-app reporter*",
  discord: "*Submitted via Discord /report*",
  github: "*Submitted via GitHub issue*",
};
// Only reviewed aliases belong in the model picker. Never infer a missing
// screen size or choose a chip from an ambiguous report.
const aliases = {
  "Macbook Pro M1 2021 (16GB RAM)": "MacBook Pro (M1)",
  "m5 pro": "Mac (M5 Pro)",
  "MacBook M2 16GB": "MacBook (M2)",
  "MacBook Air 1": "MacBook Air",
  "Mac Studio M4 Max": "Mac Studio (M4 Max)",
  "iPad Pro 11 inch 4th Gen": "iPad Pro 11-inch (4th generation)",
  "iPad Pro 11-inch 3": "iPad Pro 11-inch (3rd generation)",
  "iPad Air 4": "iPad Air (4th generation)",
  "2020 MacBook Pro M1 16GB": "MacBook Pro (M1)",
  "MacBook Air M1": "MacBook Air (M1)",
  "Mac Air M3 8gb": "MacBook Air (M3)",
  "M1 Max Studio 32G RAM": "Mac Studio (M1 Max)",
  "iPad Pro M4": "iPad Pro (M4)",
  "16 Pro Max": "iPhone 16 Pro Max",
  "17 Pro": "iPhone 17 Pro",
  "iPad 9": "iPad (9th generation)",
  "iPad 10": "iPad (10th generation)",
  "iPad Mini (A17 Pro)": "iPad mini (A17 Pro)",
  "iPad Air 5": "iPad Air (5th generation)",
  "iPad Air gen 6 (M2)": "iPad Air (M2)",
  "iPad Air(13 inch)": "iPad Air 13-inch",
  "iPad Pro M2": "iPad Pro (M2)",
  "iPad Pro M5": "iPad Pro (M5)",
  "iPad Pro 11 inch 5th Gen": "iPad Pro 11-inch (5th generation)",
  "iPad Pro 12.9-inch 4": "iPad Pro 12.9-inch (4th generation)",
  "iPad Pro 12.9-inch 5": "iPad Pro 12.9-inch (5th generation)",
  "M1 iMac (2021)": "iMac (M1)",
  "M2 Mac mini": "Mac mini (M2)",
  "Mac Mini (M1) (Base Model)": "Mac mini (M1)",
  "Mac mini m4 16 256": "Mac mini (M4)",
  "MacBoo Pro M4": "MacBook Pro (M4)",
  "Macbook Air M2 2022": "MacBook Air (M2)",
  "MacBook Air M5": "MacBook Air (M5)",
  "MacBook Neo 8/512": "MacBook Neo",
  "Macbook Neo A18 Pro": "MacBook Neo",
  "MacBook Pro M1": "MacBook Pro (M1)",
  "MacBook Pro M1 Pro (32 GB)": "MacBook Pro (M1 Pro)",
  "MacBook Pro M4 Pro/Max": "MacBook Pro (M4 Pro/Max)",
  "MacBook Pro M5": "MacBook Pro (M5)",
};

// Keep machine IDs in their own namespace. iPhone1,2 and iPhone 12
// otherwise collapse to the same key. Preserve decimal screen sizes too.
function key(value) {
  const lower = value.trim().toLowerCase();
  if (/^[a-z]+\d+\s*,\s*\d+$/.test(lower)) return lower.replace(/\s/g, "");
  return lower.replace(/[^a-z0-9.]+/g, "");
}

const lookup = new Map();
for (const [input, label] of [...Object.entries(DEVICE_NAMES), ...Object.entries(aliases)]) {
  const canonical = Object.hasOwn(aliases, label) ? aliases[label] : label;
  lookup.set(key(input), canonical);
  lookup.set(key(label), canonical);
  lookup.set(key(canonical), canonical);
}

function canonicalizeDeviceName(raw) {
  const value = String(raw || "").trim();
  if (/^(arm64|x86_64)$/i.test(value)) return "Unknown model";
  return lookup.get(key(value)) ?? value;
}

function slugify(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function parseIssueSections(body) {
  const sections = {};
  const text = String(body || "");
  const sectionRegex = /###\s+(.+)\s*\n([\s\S]*?)(?=\n###|\s*$)/g;
  let match;
  while ((match = sectionRegex.exec(text)) !== null) {
    const key = match[1].trim();
    const value = match[2].trim();
    if (value && value !== "_No response_") {
      sections[key] = value;
    }
  }
  return sections;
}

function normalizeStatus(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("playable")) return "playable";
  if (lower.includes("ingame") || lower.includes("in-game") || lower.includes("in game")) {
    return "ingame";
  }
  if (lower.includes("intro")) return "intro";
  if (lower.includes("loads")) return "loads";
  if (lower.includes("nothing") || lower.includes("doesn't boot") || lower.includes("doesnt boot")) {
    return "nothing";
  }
  return null;
}

function normalizePerf(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("great")) return "great";
  if (lower.includes("ok")) return "ok";
  if (lower.includes("poor")) return "poor";
  if (lower.includes("n/a") || lower.includes("not applicable")) return "n/a";
  return null;
}

function normalizePlatform(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("ios")) return "ios";
  if (lower.includes("macos")) return "macos";
  return null;
}

function normalizeArch(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("arm64")) return "arm64";
  if (lower.includes("x86_64") || lower.includes("x86")) return "x86_64";
  return null;
}

function normalizeGpuBackend(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("msl")) return "msl";
  if (lower.includes("msc")) return "msc";
  return null;
}

function normalizeChannel(raw) {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("self-built") || lower.includes("self built") || lower.includes("custom")) {
    return "self-built";
  }
  if (lower.includes("preview") || lower.includes("beta") || lower.includes("testflight")) {
    return "preview";
  }
  if (lower.includes("release") || lower.includes("official")) {
    return "release";
  }
  return null;
}

function normalizeStage(raw) {
  const lower = String(raw || "").toLowerCase().trim();
  return VALID_STAGES.includes(lower) ? lower : null;
}

function parseIssueTitle(title) {
  const match = String(title || "").match(/^\[?([A-Fa-f0-9]{8})\]?\s*[—–-]\s*(.+?)$/);
  if (!match) {
    return null;
  }
  let gameName = match[2].trim();
  const wrapped = gameName.match(/^\[(.+)\]$/);
  if (wrapped) {
    gameName = wrapped[1].trim();
  }
  return {
    titleId: match[1].toUpperCase(),
    gameName,
  };
}

function normalizeIssueFormText(raw) {
  const value = String(raw || "").trim();
  return value === "_No response_" ? "" : value;
}

function normalizeIssueFormTitleId(raw) {
  return normalizeIssueFormText(raw)
    .replace(/^`+|`+$/g, "")
    .replace(/^\[|\]$/g, "")
    .trim()
    .toUpperCase();
}

function sanitizeBuildFragment(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-|-$/g, "");
}

function makeBuildId(platform, channel, appVersion, buildNumber) {
  const parts = [
    sanitizeBuildFragment(platform),
    sanitizeBuildFragment(channel),
    sanitizeBuildFragment(appVersion),
    sanitizeBuildFragment(buildNumber),
  ].filter(Boolean);
  return parts.length >= 3 ? parts.join("-") : null;
}

function encodeReportMetadata(source, build) {
  return Buffer.from(JSON.stringify({ source, build }), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeReportMetadata(text) {
  const match = String(text || "").match(/<!--\s*xenios-report-meta:([A-Za-z0-9_-]+)\s*-->/i);
  if (!match) {
    return null;
  }
  try {
    const normalized = match[1].replace(/-/g, "+").replace(/_/g, "/");
    const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
    return JSON.parse(Buffer.from(normalized + padding, "base64").toString("utf8"));
  } catch (_error) {
    return null;
  }
}

function normalizeWorkerBuildMetadata(build, platform) {
  if (!build || typeof build !== "object") {
    return null;
  }

  if (build.channel === "self-built" && !build.official) {
    return coerceUnverifiedBuild(build, platform);
  }
  const channel = VALID_CHANNELS.includes(build.channel) ? build.channel : null;
  const appVersion = String(build.appVersion || "").trim();
  const buildNumber = String(build.buildNumber || "").trim();
  const stage = normalizeStage(build.stage);
  const commitShort = String(build.commitShort || "").trim();
  const publishedAt = String(build.publishedAt || "").trim();
  const buildId =
    String(build.buildId || "").trim() ||
    makeBuildId(platform, channel || "self-built", appVersion, buildNumber) ||
    null;

  if (!channel && !appVersion && !buildNumber && !stage && !commitShort && !buildId) {
    return null;
  }

  return {
    buildId: buildId || undefined,
    channel: channel || "self-built",
    official: Boolean(build.official),
    appVersion: appVersion || undefined,
    buildNumber: buildNumber || undefined,
    stage: stage || undefined,
    commitShort: commitShort || undefined,
    publishedAt: publishedAt || undefined,
  };
}

// Keep only supported version components. Never promote typed metadata to
// official or infer a build number when two supplied numbers conflict.
function cleanVersionFields(version, number) {
  const raw = String(version || "").trim();
  const field = String(number || "").trim();
  const pattern = /^(?:preview\s+)?(\d+(?:\.\d+){0,3})(?:[- (]+(\d+)\)?)?(?:\s+(?:preview|silicon))?$/i;
  const versionParts = raw.match(pattern);
  const combined = field.match(/^(\d+(?:\.\d+)+)-(\d+)$/);
  const appVersion = versionParts?.[1] || combined?.[1];
  const embedded = versionParts?.[2];
  const separate = /^\d+$/.test(field) ? field : combined?.[2];
  const conflict = (separate && embedded && separate !== embedded) ||
    (combined && combined[1] !== appVersion);
  return { appVersion, buildNumber: conflict ? undefined : separate || embedded };
}

function coerceUnverifiedBuild(build, platform) {
  if (!build) {
    return null;
  }

  const { appVersion, buildNumber } = cleanVersionFields(build.appVersion, build.buildNumber);
  const stage = normalizeStage(build.stage);
  const commit = String(build.commitShort || "").trim();
  const commitShort = /^[0-9a-f]{6,40}$/i.test(commit) ? commit : undefined;
  const publishedAt = String(build.publishedAt || "").trim();
  const buildId =
    makeBuildId(platform, "self-built", appVersion, buildNumber) ||
    null;

  return {
    buildId: buildId || undefined,
    channel: "self-built",
    official: false,
    appVersion: appVersion || undefined,
    buildNumber: buildNumber || undefined,
    stage: stage || undefined,
    commitShort: commitShort || undefined,
    publishedAt: publishedAt || undefined,
  };
}

function parseBuildFromSections(sections, platform) {
  const channel =
    normalizeChannel(sections["Build Channel"] || sections["Release Channel"] || sections["Channel"]) ||
    "release";
  const appVersion = String(
    sections["XeniOS Version"] || sections["App Version"] || sections["Version"] || ""
  ).trim();
  const buildNumber = String(sections["Build Number"] || sections["Build"] || "").trim();
  const stage = normalizeStage(sections["Build Stage"] || sections["Stage"] || "");
  const commitShort = String(
    sections["Commit Short"] || sections["Commit"] || sections["Commit Hash"] || ""
  ).trim();
  const buildId =
    makeBuildId(platform, channel, appVersion, buildNumber) ||
    String(sections["Build ID"] || "").trim() ||
    null;

  if (!buildId && !appVersion && !buildNumber && !stage && !commitShort) {
    return null;
  }

  return {
    buildId: buildId || undefined,
    channel,
    official: channel !== "self-built",
    appVersion: appVersion || undefined,
    buildNumber: buildNumber || undefined,
    stage: stage || undefined,
    commitShort: commitShort || undefined,
  };
}

function parseMarkdownTableFields(text) {
  const fields = {};
  const lines = String(text || "").split("\n");
  let inTable = false;

  for (const line of lines) {
    if (line.includes("| Field | Value |")) {
      inTable = true;
      continue;
    }
    if (inTable && /^\|[\s-]+\|[\s-]+\|$/.test(line.trim())) {
      continue;
    }
    if (inTable && line.trim().startsWith("|")) {
      const cells = line.split("|").map((cell) => cell.trim()).filter(Boolean);
      if (cells.length >= 2) {
        const key = cells[0].replace(/\*\*/g, "").trim();
        const value = cells[1].replace(/`/g, "").trim();
        if (key && value) {
          fields[key] = value;
        }
      }
      continue;
    }
    if (inTable) {
      break;
    }
  }

  return fields;
}

function parseSource(text) {
  const lower = String(text || "").toLowerCase();
  if (lower.includes("submitted via xenios in-app reporter") || lower.includes("submitted via app")) {
    return "app";
  }
  if (lower.includes("submitted via discord")) {
    return "discord";
  }
  if (lower.includes("submitted via github")) {
    return "github";
  }
  return undefined;
}

function extractNotes(text) {
  const match = String(text || "").match(
    /###\s*Notes\s*\n([\s\S]*?)(?=\n---|\n###\s*Screenshots?|\n<!-- xenios-auto -->|$)/i
  );
  return match ? match[1].trim() : "";
}

function extractImageUrls(markdown) {
  const urls = new Set();
  const text = String(markdown || "");
  const markdownImageRegex = /!\[[^\]]*]\((https?:\/\/[^)\s]+)\)/g;
  const directImageRegex = /(https?:\/\/\S+\.(?:png|jpe?g|gif|webp))/gi;
  let match;
  while ((match = markdownImageRegex.exec(text)) !== null) {
    urls.add(match[1]);
  }
  while ((match = directImageRegex.exec(text)) !== null) {
    urls.add(match[1]);
  }
  return [...urls];
}

function parseBuildFromMarkdownFields(fields, platform) {
  const channel = normalizeChannel(fields["Build Channel"] || fields["Channel"]) || null;
  const appVersion = String(fields["XeniOS Version"] || fields["App Version"] || "").trim();
  const buildNumber = String(fields["Build Number"] || "").trim();
  const stage = normalizeStage(fields["Build Stage"] || fields["Stage"] || "");
  const commitShort = String(fields["Commit Short"] || fields["Commit"] || "").trim();
  const buildId =
    makeBuildId(platform, channel || "release", appVersion, buildNumber) ||
    String(fields["Build ID"] || "").trim() ||
    null;

  if (!channel && !appVersion && !buildNumber && !stage && !commitShort && !buildId) {
    return null;
  }

  return {
    buildId: buildId || undefined,
    channel: channel || "release",
    official: (channel || "release") !== "self-built",
    appVersion: appVersion || undefined,
    buildNumber: buildNumber || undefined,
    stage: stage || undefined,
    commitShort: commitShort || undefined,
  };
}

function parseReportFromMarkdown(text, createdAt, options = {}) {
  const trustWorkerMetadata = Boolean(options.trustWorkerMetadata);
  const fields = parseMarkdownTableFields(text);
  const metadata = trustWorkerMetadata ? decodeReportMetadata(text) : null;
  const status = normalizeStatus(fields["Status"] || "");
  const platform = normalizePlatform(fields["Platform"] || "");
  const device = canonicalizeDeviceName(fields["Device"] || "");
  if (!status || !platform || !device) {
    return null;
  }

  let osVersion = String(fields["OS Version"] || "").trim();
  osVersion = osVersion.replace(/^(iOS|iPadOS|macOS)\s*/i, "").trim();
  if (!osVersion) {
    return null;
  }

  const perf = normalizePerf(fields["Performance"] || "");
  const arch = normalizeArch(fields["Architecture"] || "") || "arm64";
  const gpuBackend = normalizeGpuBackend(fields["GPU Backend"] || "") || "msl";
  const notes = extractNotes(text);
  const submittedBy = String(fields["Submitted By"] || "").trim() || undefined;
  const parsedBuild = parseBuildFromMarkdownFields(fields, platform);
  const workerBuild = normalizeWorkerBuildMetadata(metadata && metadata.build, platform);
  const build = workerBuild || coerceUnverifiedBuild(parsedBuild, platform);
  const source = (metadata && typeof metadata.source === "string" ? metadata.source : parseSource(text));

  return {
    device,
    platform,
    osVersion,
    arch,
    gpuBackend,
    status,
    perf: perf || (status === "nothing" ? "n/a" : undefined),
    date: new Date(createdAt).toISOString().slice(0, 10),
    notes,
    source,
    submittedBy,
    build,
  };
}

function compareIsoDateDesc(left, right) {
  return String(right || "").localeCompare(String(left || ""));
}

function getLatestReport(reports) {
  if (!Array.isArray(reports) || reports.length === 0) {
    return null;
  }
  return [...reports].sort((left, right) => compareIsoDateDesc(left.date, right.date))[0] || null;
}

function getBestReport(reports) {
  if (!Array.isArray(reports) || reports.length === 0) {
    return null;
  }

  return reports.reduce((best, report) => {
    if (!best) return report;
    const bestRank = STATUS_RANK[best.status] ?? -1;
    const reportRank = STATUS_RANK[report.status] ?? -1;
    if (reportRank > bestRank) return report;
    if (reportRank === bestRank && String(report.date || "") > String(best.date || "")) {
      return report;
    }
    return best;
  }, null);
}

function currentBuildForPlatform(releaseBuilds, platform, channel) {
  return releaseBuilds &&
    releaseBuilds.platforms &&
    releaseBuilds.platforms[platform] &&
    releaseBuilds.platforms[platform][channel]
    ? releaseBuilds.platforms[platform][channel]
    : null;
}

function reportMatchesChannel(report, releaseBuilds, channel) {
  if (!report || typeof report !== "object") return false;
  if (channel === "all") return true;

  const build = report.build && typeof report.build === "object" ? report.build : null;
  const currentBuild = currentBuildForPlatform(releaseBuilds, report.platform, channel);
  const currentBuildId = currentBuild && typeof currentBuild.buildId === "string"
    ? currentBuild.buildId
    : null;

  if (channel === "preview") {
    if (!build || build.channel !== "preview") return false;
    if (currentBuildId) {
      return build.buildId === currentBuildId;
    }
    return true;
  }

  if (currentBuildId) {
    return Boolean(build && build.channel === "release" && build.buildId === currentBuildId);
  }

  if (!build || !build.channel) {
    return true;
  }

  return build.channel === "release";
}

function buildSummary(channel, reports, releaseBuilds) {
  const matching = Array.isArray(reports)
    ? reports.filter((report) => reportMatchesChannel(report, releaseBuilds, channel))
    : [];
  const latestReport = getLatestReport(matching);
  const bestReport = getBestReport(matching);
  return {
    channel,
    status: bestReport ? bestReport.status : "untested",
    perf: bestReport ? bestReport.perf || null : null,
    notes: latestReport ? latestReport.notes || "" : "",
    updatedAt: latestReport ? latestReport.date : null,
    reportCount: matching.length,
    latestReport,
    bestReport,
  };
}

function decorateGame(rawGame, releaseBuilds) {
  const game = {
    ...rawGame,
    reports: Array.isArray(rawGame.reports) ? rawGame.reports : [],
    tags: Array.isArray(rawGame.tags) ? rawGame.tags : [],
    platforms: Array.isArray(rawGame.platforms) ? rawGame.platforms : [],
    screenshots: Array.isArray(rawGame.screenshots) ? rawGame.screenshots : [],
  };

  const summaries = {
    release: buildSummary("release", game.reports, releaseBuilds),
    preview: buildSummary("preview", game.reports, releaseBuilds),
    all: buildSummary("all", game.reports, releaseBuilds),
  };

  return {
    ...game,
    summaries,
  };
}

function buildLabelsForReport(report) {
  const labels = [
    "compat-report",
    `state:${report.status}`,
    `perf:${report.perf}`,
    `platform:${report.platform}`,
    `gpu:${report.gpuBackend}`,
  ];
  if (report.build && report.build.channel) {
    labels.push(`channel:${report.build.channel}`);
  }
  return [...new Set(labels)];
}

function buildMarkdownReportBody(report, source, screenshotUrls = [], submittedBy) {
  const statusEmoji = {
    playable: "✅",
    ingame: "🟦",
    intro: "🟨",
    loads: "🟧",
    nothing: "🔴",
  };
  const platformDisplay = report.platform === "ios" ? "iOS" : "macOS";
  const build = report.build || null;
  const lines = [
    "## Compatibility Report",
    "",
    "| Field | Value |",
    "|-------|-------|",
    `| **Title** | ${report.title} |`,
    `| **Title ID** | \`${report.titleId}\` |`,
    `| **Status** | ${statusEmoji[report.status]} ${report.status} |`,
    `| **Performance** | ${report.perf} |`,
    `| **Platform** | ${platformDisplay} |`,
    `| **Device** | ${canonicalizeDeviceName(report.device)} |`,
    `| **OS Version** | ${platformDisplay} ${report.osVersion} |`,
    `| **Architecture** | ${report.arch} |`,
    `| **GPU Backend** | ${String(report.gpuBackend || "").toUpperCase()} |`,
  ];

  if (build) {
    if (build.channel) lines.push(`| **Build Channel** | ${build.channel} |`);
    lines.push(`| **Build Trust** | ${build.official ? "Verified CI build" : "Self-built / unverified"} |`);
    if (build.appVersion) lines.push(`| **XeniOS Version** | ${build.appVersion} |`);
    if (build.buildNumber) lines.push(`| **Build Number** | ${build.buildNumber} |`);
    if (build.stage) lines.push(`| **Build Stage** | ${build.stage} |`);
    if (build.commitShort) lines.push(`| **Commit Short** | \`${build.commitShort}\` |`);
  }
  if (submittedBy) {
    lines.push(`| **Submitted By** | ${submittedBy} |`);
  }

  lines.push("", "### Notes", report.notes);

  if (screenshotUrls.length > 0) {
    lines.push("", screenshotUrls.length === 1 ? "### Screenshot" : "### Screenshots");
    screenshotUrls.forEach((url, index) => {
      lines.push(`![screenshot ${index + 1}](${url})`);
    });
  }

  lines.push(
    "",
    "---",
    SOURCE_FOOTERS[source] || SOURCE_FOOTERS.github,
    `<!-- ${REPORT_METADATA_PREFIX}${encodeReportMetadata(source, build || { channel: "self-built", official: false })} -->`,
    "<!-- xenios-auto -->"
  );
  return lines.join("\n");
}

function validateNormalizedReport(report) {
  const errors = [];
  if (!report.titleId || !/^[A-F0-9]{8}$/.test(report.titleId)) {
    errors.push("Title ID must be an 8-character hex value.");
  }
  if (!report.title) errors.push("Title is required.");
  if (report.title && report.title.length > 200) {
    errors.push("Title must be 200 characters or fewer.");
  }
  if (!VALID_STATUSES.includes(report.status)) {
    errors.push(`Status must be one of: ${VALID_STATUSES.join(", ")}.`);
  }
  if (!VALID_PERFS.includes(report.perf)) {
    errors.push(`Performance must be one of: ${VALID_PERFS.join(", ")}.`);
  }
  if (!VALID_PLATFORMS.includes(report.platform)) {
    errors.push(`Platform must be one of: ${VALID_PLATFORMS.join(", ")}.`);
  }
  if (!report.device || report.device === "Unknown model") errors.push("Enter a device model, not its CPU architecture.");
  if (report.titleId === "00000000") errors.push("Enter a nonzero title ID.");
  if ((report.platform === "ios" && /^(?:Mac|iMac)/i.test(report.device)) ||
      (report.platform === "macos" && /^iP(?:hone|ad)/i.test(report.device))) {
    errors.push("Device and platform must match.");
  }
  if (!report.osVersion) errors.push("OS version is required.");
  if (!VALID_ARCHS.includes(report.arch)) {
    errors.push(`Architecture must be one of: ${VALID_ARCHS.join(", ")}.`);
  }
  if (!VALID_GPU_BACKENDS.includes(report.gpuBackend)) {
    errors.push(`GPU backend must be one of: ${VALID_GPU_BACKENDS.join(", ")}.`);
  }
  if (!report.notes) errors.push("Notes are required.");
  if (report.status === "nothing" && report.perf !== "n/a") {
    errors.push('Reports with status "nothing" must use performance "n/a".');
  }
  if (report.status && report.status !== "nothing" && report.perf === "n/a") {
    errors.push('Performance "n/a" is only valid when the game does not boot.');
  }
  if (report.platform === "ios" && report.arch !== "arm64") {
    errors.push("iOS reports can only use ARM64.");
  }
  if (report.platform === "ios" && report.gpuBackend !== "msl") {
    errors.push("iOS reports can only use MSL.");
  }
  if (report.build && report.build.channel && !VALID_CHANNELS.includes(report.build.channel)) {
    errors.push(`Build channel must be one of: ${VALID_CHANNELS.join(", ")}.`);
  }
  return errors;
}

function normalizeIssueFormReport(issue, sections) {
  const formTitleId = normalizeIssueFormTitleId(sections["Title ID"] || "");
  const formGameName = normalizeIssueFormText(sections["Game Name"] || "");
  const hasFormIdentity = Boolean(formTitleId || formGameName);
  const titleInfo = hasFormIdentity
    ? { titleId: formTitleId, gameName: formGameName }
    : parseIssueTitle(issue.title || "");
  if (!titleInfo) {
    return {
      report: null,
      errors: ["Game Name and an 8-character hexadecimal Title ID are required."],
    };
  }

  const platform = normalizePlatform(sections["Platform"] || "");
  const status = normalizeStatus(sections["Compatibility Status"] || "");
  const perf =
    normalizePerf(sections["Performance"] || "") ||
    (status === "nothing" ? "n/a" : null);
  const arch = normalizeArch(sections["Architecture"] || "");
  const gpuBackend = normalizeGpuBackend(sections["GPU Backend"] || "");
  const build = coerceUnverifiedBuild(parseBuildFromSections(sections, platform || "ios"), platform || "ios");

  const report = {
    titleId: titleInfo.titleId,
    title: titleInfo.gameName,
    status,
    perf,
    platform,
    device: canonicalizeDeviceName(sections["Device"] || ""),
    osVersion: String(sections["OS Version"] || "").trim(),
    arch,
    gpuBackend,
    notes: String(sections["Notes"] || "").trim(),
    tags: [],
    build,
  };

  const errors = validateNormalizedReport(report);
  return { report, errors };
}

module.exports = {
  canonicalizeDeviceName,
  cleanVersionFields,
  STATUS_RANK,
  VALID_CHANNELS,
  buildLabelsForReport,
  buildMarkdownReportBody,
  decorateGame,
  extractImageUrls,
  getBestReport,
  getLatestReport,
  makeBuildId,
  normalizeArch,
  normalizeChannel,
  normalizeGpuBackend,
  normalizePerf,
  normalizePlatform,
  normalizeStatus,
  normalizeIssueFormReport,
  parseIssueSections,
  parseIssueTitle,
  parseReportFromMarkdown,
  slugify,
  todayISO,
};
