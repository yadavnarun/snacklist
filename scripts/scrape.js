import * as cheerio from "cheerio";

const BASE_URL = "https://github.com/trending";
const DELAY_MS = 1500;
const PERIODS = ["daily", "weekly"];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const MAX_RETRIES = 3;

async function fetchPage(url, attempt = 1) {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  if (res.status === 429 && attempt < MAX_RETRIES) {
    const retryAfter = parseInt(res.headers.get("retry-after") || "10", 10);
    const backoff = retryAfter * 1000 * attempt;
    console.warn(`Rate limited on ${url}, retrying in ${backoff / 1000}s (attempt ${attempt}/${MAX_RETRIES})`);
    await sleep(backoff);
    return fetchPage(url, attempt + 1);
  }

  if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
  return res.text();
}

function findFirst($el, selectors) {
  for (const sel of selectors) {
    const found = $el.find(sel);
    if (found.length) return found;
  }
  return $el.find(selectors[0]);
}

const SEL = {
  row: ["article.Box-row", "article[class*='Box-row']", ".Box article", "[data-hpc] article"],
  name: ["h2 a", "h1 a", ".h3 a"],
  desc: ["p.col-9", "p"],
  lang: ['[itemprop="programmingLanguage"]', ".programmingLanguage", "span[itemprop='programmingLanguage']"],
  langColor: [".repo-language-color", "[class*='repo-language-color']", ".language-color"],
  stars: ['a[href$="/stargazers"]', 'a[href*="stargazers"]'],
  forks: ['a[href$="/forks"]', 'a[href*="forks"]', 'a[href$="/network/members"]'],
  delta: [".float-sm-right", ".d-inline-block.float-sm-right", "[class*='float-sm']"],
  avatars: ['a[data-hovercard-type="user"] img', "span a img", ".avatar-user"],
};

/** @param {string} [date]  snapshot date (YYYY-MM-DD); the run passes one so every file of a run agrees with its key. */
export function parseRepos(html, period, language, date = new Date().toISOString().split("T")[0]) {
  const $ = cheerio.load(html);
  const repos = [];

  const rowSelector = SEL.row.find((s) => $(s).length > 0) || SEL.row[0];

  $(rowSelector).each((i, el) => {
    const $el = $(el);

    const nameEl = findFirst($el, SEL.name);
    const fullName = nameEl
      .text()
      .replace(/\s+/g, "")
      .replace(/\n/g, "")
      .trim();
    if (!fullName) return;

    const description = findFirst($el, SEL.desc).text().trim() || "";

    const langEl = findFirst($el, SEL.lang);
    const repoLanguage = langEl.text().trim() || null;
    const langColorEl = findFirst($el, SEL.langColor);
    const languageColor =
      langColorEl.css("background-color") ||
      langColorEl.attr("style")?.match(/background-color:\s*([^;]+)/)?.[1] ||
      null;

    const starsText = findFirst($el, SEL.stars)
      .first()
      .text()
      .trim()
      .replace(/,/g, "");
    const stars = parseInt(starsText, 10) || 0;

    const forksText = findFirst($el, SEL.forks)
      .first()
      .text()
      .trim()
      .replace(/,/g, "");
    const forks = parseInt(forksText, 10) || 0;

    const deltaText = findFirst($el, SEL.delta)
      .text()
      .trim();
    const deltaMatch = deltaText.match(
      /([\d,]+)\s+stars?\s+(today|this week|this month)/i
    );
    const todayStars = deltaMatch
      ? parseInt(deltaMatch[1].replace(/,/g, ""), 10)
      : 0;

    const builtBy = [];
    findFirst($el, SEL.avatars)
      .each((_, img) => {
        const avatar = $(img).attr("src") || "";
        const alt = $(img).attr("alt") || "";
        const username = alt.startsWith("@") ? alt.slice(1) : alt;
        if (username)
          builtBy.push({ username, avatar: avatar.split("?")[0] });
      });

    repos.push({
      rank: i + 1,
      name: fullName,
      url: `https://github.com/${fullName}`,
      description,
      language: repoLanguage,
      languageColor,
      stars,
      forks,
      todayStars,
      builtBy: builtBy.slice(0, 5),
    });
  });

  return {
    date,
    period,
    language: language || "all",
    fetchedAt: new Date().toISOString(),
    repos,
  };
}

function extractActiveLanguages(snapshots) {
  const langs = new Set();
  for (const { data } of snapshots) {
    for (const repo of data.repos) {
      if (repo.language) {
        langs.add(repo.language.toLowerCase());
      }
    }
  }
  return [...langs].sort();
}

function langToSlug(lang) {
  return lang.toLowerCase().replace(/[#+]/g, (c) => {
    if (c === "#") return "%23";
    if (c === "+") return "%2B";
    return c;
  }).replace(/\s+/g, "-");
}

export async function scrapeAll() {
  const allSnapshots = [];
  const failures = []; // pages that errored (network/HTTP), distinct from pages that parsed empty
  const today = new Date().toISOString().split("T")[0];

  for (const period of PERIODS) {
    console.log(`Scraping ${period} trending (all languages)...`);
    try {
      const html = await fetchPage(`${BASE_URL}?since=${period}`);
      allSnapshots.push({
        key: `snapshots/${today}/${period}-all.json`,
        data: parseRepos(html, period, "all", today),
      });
    } catch (err) {
      failures.push(`${period}/all`);
      console.error(`Failed to scrape ${period}/all: ${err.message}`);
    }
    await sleep(DELAY_MS);
  }

  const activeLanguages = extractActiveLanguages(allSnapshots);
  console.log(
    `Found ${activeLanguages.length} active languages in trending: ${activeLanguages.join(", ")}`
  );

  for (const period of PERIODS) {
    for (const lang of activeLanguages) {
      const slug = langToSlug(lang);
      console.log(`Scraping ${period} trending for ${lang}...`);
      try {
        const url = `${BASE_URL}/${slug}?since=${period}`;
        const html = await fetchPage(url);
        allSnapshots.push({
          key: `snapshots/${today}/${period}-${lang.toLowerCase()}.json`,
          data: parseRepos(html, period, lang, today),
        });
      } catch (err) {
        failures.push(`${period}/${lang}`);
        console.error(`Failed to scrape ${period}/${lang}: ${err.message}`);
      }
      await sleep(DELAY_MS);
    }
  }

  console.log(`Scraped ${allSnapshots.length} snapshots total`);
  return { snapshots: allSnapshots, languages: activeLanguages, date: today, failures };
}

if (process.argv[1]?.endsWith("scrape.js")) {
  scrapeAll().then((result) => {
    console.log(
      `Done: ${result.snapshots.length} snapshots, ${result.languages.length} languages`
    );
  });
}
