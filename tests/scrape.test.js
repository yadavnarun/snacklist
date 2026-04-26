import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseRepos } from "../scripts/scrape.js";

const SAMPLE_HTML = `
<div>
  <article class="Box-row">
    <h2><a href="/octocat/hello-world">
      octocat /
      hello-world
    </a></h2>
    <p>My first repository on GitHub!</p>
    <span itemprop="programmingLanguage">JavaScript</span>
    <span class="repo-language-color" style="background-color: #f1e05a"></span>
    <a href="/octocat/hello-world/stargazers">12,345</a>
    <a href="/octocat/hello-world/forks">1,234</a>
    <span class="d-inline-block float-sm-right">567 stars today</span>
    <a data-hovercard-type="user"><img src="https://avatars.githubusercontent.com/u/1?v=4" alt="@octocat"></a>
  </article>
  <article class="Box-row">
    <h2><a href="/torvalds/linux">
      torvalds /
      linux
    </a></h2>
    <p>Linux kernel source tree</p>
    <span itemprop="programmingLanguage">C</span>
    <span class="repo-language-color" style="background-color: #555555"></span>
    <a href="/torvalds/linux/stargazers">180,000</a>
    <a href="/torvalds/linux/forks">55,000</a>
    <span class="d-inline-block float-sm-right">1,234 stars this week</span>
  </article>
</div>`;

describe("parseRepos", () => {
  it("extracts repos from HTML", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos.length, 2);
    assert.equal(result.period, "daily");
    assert.equal(result.language, "all");
  });

  it("parses repo name correctly", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].name, "octocat/hello-world");
    assert.equal(result.repos[1].name, "torvalds/linux");
  });

  it("parses stars with commas", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].stars, 12345);
    assert.equal(result.repos[1].stars, 180000);
  });

  it("parses forks with commas", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].forks, 1234);
    assert.equal(result.repos[1].forks, 55000);
  });

  it("parses today stars from delta text", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].todayStars, 567);
    assert.equal(result.repos[1].todayStars, 1234);
  });

  it("extracts language", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].language, "JavaScript");
    assert.equal(result.repos[1].language, "C");
  });

  it("extracts language color from style", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].languageColor, "#f1e05a");
    assert.equal(result.repos[1].languageColor, "#555555");
  });

  it("extracts built-by users", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].builtBy.length, 1);
    assert.equal(result.repos[0].builtBy[0].username, "octocat");
    assert.ok(result.repos[0].builtBy[0].avatar.includes("avatars.githubusercontent.com"));
  });

  it("sets rank sequentially", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].rank, 1);
    assert.equal(result.repos[1].rank, 2);
  });

  it("builds correct GitHub URL", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.equal(result.repos[0].url, "https://github.com/octocat/hello-world");
  });

  it("returns date and fetchedAt", () => {
    const result = parseRepos(SAMPLE_HTML, "daily", "all");
    assert.ok(result.date.match(/^\d{4}-\d{2}-\d{2}$/));
    assert.ok(result.fetchedAt.includes("T"));
  });

  it("handles empty HTML", () => {
    const result = parseRepos("<div></div>", "weekly", "python");
    assert.equal(result.repos.length, 0);
    assert.equal(result.period, "weekly");
    assert.equal(result.language, "python");
  });

  it("handles repo with no description", () => {
    const html = `<article class="Box-row">
      <h2><a href="/user/repo">user / repo</a></h2>
      <a href="/user/repo/stargazers">100</a>
      <a href="/user/repo/forks">10</a>
    </article>`;
    const result = parseRepos(html, "daily", "all");
    assert.equal(result.repos[0].description, "");
  });

  it("handles repo with no language", () => {
    const html = `<article class="Box-row">
      <h2><a href="/user/repo">user / repo</a></h2>
      <a href="/user/repo/stargazers">50</a>
      <a href="/user/repo/forks">5</a>
    </article>`;
    const result = parseRepos(html, "daily", "all");
    assert.equal(result.repos[0].language, null);
    assert.equal(result.repos[0].languageColor, null);
  });

  it("defaults language to 'all' when not provided", () => {
    const result = parseRepos("<div></div>", "daily", null);
    assert.equal(result.language, "all");
  });

  it("caps builtBy to 5 users", () => {
    const imgs = Array.from({ length: 8 }, (_, i) =>
      `<a data-hovercard-type="user"><img src="https://a.com/${i}" alt="@user${i}"></a>`
    ).join("");
    const html = `<article class="Box-row">
      <h2><a href="/owner/repo">owner / repo</a></h2>
      <a href="/owner/repo/stargazers">1</a>
      <a href="/owner/repo/forks">0</a>
      ${imgs}
    </article>`;
    const result = parseRepos(html, "daily", "all");
    assert.equal(result.repos[0].builtBy.length, 5);
  });
});
