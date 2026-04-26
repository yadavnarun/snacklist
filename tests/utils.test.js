import { describe, it } from "node:test";
import assert from "node:assert/strict";

function sanitizeColor(color) {
  if (!color) return null;
  return /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : null;
}

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function timeAgo(dateStr) {
  if (!dateStr) return "never";
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function isConsecutive(dateA, dateB) {
  const a = new Date(dateA);
  const b = new Date(dateB);
  const diff = (b - a) / (1000 * 60 * 60 * 24);
  return diff === 1;
}

function langToSlug(lang) {
  return lang.toLowerCase().replace(/[#+]/g, (c) => {
    if (c === "#") return "%23";
    if (c === "+") return "%2B";
    return c;
  }).replace(/\s+/g, "-");
}

describe("sanitizeColor", () => {
  it("allows valid 3-char hex", () => {
    assert.equal(sanitizeColor("#abc"), "#abc");
  });

  it("allows valid 6-char hex", () => {
    assert.equal(sanitizeColor("#f1e05a"), "#f1e05a");
  });

  it("allows valid 8-char hex (with alpha)", () => {
    assert.equal(sanitizeColor("#f1e05aff"), "#f1e05aff");
  });

  it("rejects rgb values", () => {
    assert.equal(sanitizeColor("rgb(255, 0, 0)"), null);
  });

  it("rejects CSS injection attempts", () => {
    assert.equal(sanitizeColor("#abc; background-image: url(evil)"), null);
  });

  it("rejects empty string", () => {
    assert.equal(sanitizeColor(""), null);
  });

  it("returns null for null/undefined", () => {
    assert.equal(sanitizeColor(null), null);
    assert.equal(sanitizeColor(undefined), null);
  });

  it("rejects hex without hash", () => {
    assert.equal(sanitizeColor("f1e05a"), null);
  });

  it("rejects non-hex characters", () => {
    assert.equal(sanitizeColor("#xyz123"), null);
  });
});

describe("formatNum", () => {
  it("returns number as string below 1000", () => {
    assert.equal(formatNum(0), "0");
    assert.equal(formatNum(999), "999");
    assert.equal(formatNum(1), "1");
  });

  it("formats thousands with k suffix", () => {
    assert.equal(formatNum(1000), "1k");
    assert.equal(formatNum(1500), "1.5k");
    assert.equal(formatNum(12345), "12.3k");
  });

  it("drops trailing .0", () => {
    assert.equal(formatNum(2000), "2k");
    assert.equal(formatNum(10000), "10k");
  });

  it("handles large numbers", () => {
    assert.equal(formatNum(100000), "100k");
    assert.equal(formatNum(1000000), "1000k");
  });
});

describe("timeAgo", () => {
  it("returns 'never' for falsy input", () => {
    assert.equal(timeAgo(null), "never");
    assert.equal(timeAgo(""), "never");
    assert.equal(timeAgo(undefined), "never");
  });

  it("returns minutes for recent dates", () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60000).toISOString();
    assert.equal(timeAgo(fiveMinAgo), "5m ago");
  });

  it("returns hours for dates within 24h", () => {
    const threeHoursAgo = new Date(Date.now() - 3 * 3600000).toISOString();
    assert.equal(timeAgo(threeHoursAgo), "3h ago");
  });

  it("returns days for older dates", () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString();
    assert.equal(timeAgo(twoDaysAgo), "2d ago");
  });
});

describe("isConsecutive", () => {
  it("returns true for consecutive dates", () => {
    assert.equal(isConsecutive("2026-04-26", "2026-04-27"), true);
  });

  it("returns false for same date", () => {
    assert.equal(isConsecutive("2026-04-26", "2026-04-26"), false);
  });

  it("returns false for non-consecutive dates", () => {
    assert.equal(isConsecutive("2026-04-25", "2026-04-27"), false);
  });

  it("returns false for reverse order", () => {
    assert.equal(isConsecutive("2026-04-27", "2026-04-26"), false);
  });

  it("handles month boundaries", () => {
    assert.equal(isConsecutive("2026-03-31", "2026-04-01"), true);
  });

  it("handles year boundaries", () => {
    assert.equal(isConsecutive("2025-12-31", "2026-01-01"), true);
  });
});

describe("langToSlug", () => {
  it("lowercases language", () => {
    assert.equal(langToSlug("JavaScript"), "javascript");
  });

  it("encodes C#", () => {
    assert.equal(langToSlug("C#"), "c%23");
  });

  it("encodes C++", () => {
    assert.equal(langToSlug("C++"), "c%2B%2B");
  });

  it("replaces spaces with hyphens", () => {
    assert.equal(langToSlug("Objective C"), "objective-c");
  });

  it("handles simple names", () => {
    assert.equal(langToSlug("python"), "python");
    assert.equal(langToSlug("rust"), "rust");
  });
});
