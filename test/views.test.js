const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const ejs = require("ejs");
const { formatMoney, formatNumber } = require("../src/utils/formatters");

const categories = [
  { slug: "rpg", name: "RPG", projects_count: 2 },
  { slug: "art", name: "Искусство", projects_count: 3 },
];

function projectFixture(overrides = {}) {
  return {
    slug: "test-project",
    title: "Тестовый проект",
    excerpt: "Независимая идея, которую можно поддержать.",
    category_slug: "art",
    category_name: "Искусство",
    image_url: "/images/creative-placeholder",
    pledged_amount: 268800,
    goal_amount: 420000,
    backers_count: 186,
    progress: 64,
    days_left: 19,
    featured: 0,
    ...overrides,
  };
}

function renderProjects(overrides = {}) {
  const values = {
    title: "Проекты",
    description: "Каталог независимых идей",
    currentPath: "/projects",
    currentUser: null,
    csrfToken: "test-token",
    year: 2026,
    formatMoney,
    formatNumber,
    categories,
    projects: [projectFixture()],
    filters: { query: "", category: "", sort: "recommended" },
    ...overrides,
  };

  return ejs.renderFile(path.join(__dirname, "../views/pages/projects.ejs"), {
    ...values,
    pagination: {
      currentPage: 1,
      totalPages: 1,
      totalItems: values.projects.length,
      ...(overrides.pagination || {}),
    },
  });
}

function anchors(html) {
  return [...html.matchAll(/<a\s+([^>]+)>([\s\S]*?)<\/a>/g)].map((match) => {
    const href = match[1].match(/href="([^"]*)"/)[1].replaceAll("&amp;", "&");
    return { attributes: match[1], content: match[2], url: new URL(href, "http://astra.local") };
  });
}

test("catalog exposes native filters and immediately readable project cards", async () => {
  const html = await renderProjects();

  assert.match(html, /<details[^>]*data-responsive-filters[^>]*open/);
  assert.match(html, /<summary/);
  assert.match(html, /<article class="project-card"/);
  assert.doesNotMatch(html, /class="project-card reveal"/);
  assert.doesNotMatch(html, /class="active-filters"/);
});

test("catalog omits the intro and launch-project button while retaining native filters", async () => {
  const html = await renderProjects();

  assert.doesNotMatch(html, /project-category-nav/);
  assert.doesNotMatch(html, /browse-categories/);
  assert.doesNotMatch(html, /projects-directory|projects-intro/);
  assert.doesNotMatch(html, /Запустить свой проект/);
  assert.doesNotMatch(html, /href="\/developers\/create"/);
  assert.match(html, /<fieldset class="project-filter-block category-filter-options"/);
});

test("catalog pagination preserves filters and marks the active page", async () => {
  const html = await renderProjects({
    filters: { query: "Арт & свет", category: "art", sort: "popular" },
    pagination: { currentPage: 5, totalPages: 10, totalItems: 92 },
  });
  const navigation = html.match(/<nav class="catalog-pagination"[\s\S]*?<\/nav>/)[0];
  const links = anchors(navigation);
  const currentPage = links.find((link) => link.url.searchParams.get("page") === "5");
  const previousPage = links.find((link) => link.attributes.includes('aria-label="Предыдущая страница"'));
  const nextPage = links.find((link) => link.attributes.includes('aria-label="Следующая страница"'));
  const counter = html.match(/class="projects-result-count"[\s\S]*?<\/p>/)[0];

  assert.match(currentPage.attributes, /aria-current="page"/);
  for (const link of [previousPage, nextPage]) {
    assert.ok(link);
    assert.equal(link.url.searchParams.get("q"), "Арт & свет");
    assert.equal(link.url.searchParams.get("category"), "art");
    assert.equal(link.url.searchParams.get("sort"), "popular");
  }
  assert.equal(previousPage.url.searchParams.get("page"), "4");
  assert.equal(nextPage.url.searchParams.get("page"), "6");
  assert.match(navigation, /catalog-pagination-ellipsis/);
  assert.match(counter, /<strong>92<\/strong>/);
});

test("removing a filter chip retains the other applied filters", async () => {
  const html = await renderProjects({ filters: { query: "Арт & свет", category: "art", sort: "popular" } });
  const links = anchors(html);
  const removeCategory = links.find((link) => link.attributes.includes('aria-label="Убрать фильтр: Искусство"'));
  const removeQuery = links.find((link) => link.attributes.includes('— убрать поисковый запрос"'));

  assert.ok(removeCategory);
  assert.equal(removeCategory.url.searchParams.has("category"), false);
  assert.equal(removeCategory.url.searchParams.get("q"), "Арт & свет");
  assert.equal(removeCategory.url.searchParams.get("sort"), "popular");
  assert.ok(removeQuery);
  assert.equal(removeQuery.url.searchParams.has("q"), false);
  assert.equal(removeQuery.url.searchParams.get("category"), "art");
  assert.equal(removeQuery.url.searchParams.get("sort"), "popular");
});

test("result counts use the correct Russian word form", async () => {
  for (const [count, word] of [[1, "проект"], [2, "проекта"], [11, "проектов"], [21, "проект"], [24, "проекта"], [112, "проектов"]]) {
    const projects = Array.from({ length: count }, (_, index) => projectFixture({ slug: `project-${index}` }));
    const html = await renderProjects({ projects });
    const counter = html.match(/class="projects-result-count"[\s\S]*?<\/p>/)[0];

    assert.match(counter, new RegExp(`<strong>${count}</strong>\\s*<span>${word}</span>`));
  }
});

test("empty results retain the applied filters and provide a route back to the catalog", async () => {
  const html = await renderProjects({ projects: [], filters: { query: "Ничего похожего", category: "", sort: "recommended" } });

  assert.match(html, /Пока ничего не найдено/);
  assert.match(html, /class="active-filters"/);
  assert.match(html, /aria-label="Поиск: «Ничего похожего» — убрать поисковый запрос"/);
  assert.match(html, /href="\/projects">Посмотреть все проекты/);
  assert.doesNotMatch(html, /<article class="project-card"/);
});

test("shared project cards render the real funding, goal and participant values", async () => {
  const html = await ejs.renderFile(path.join(__dirname, "../views/partials/project-card.ejs"), {
    project: projectFixture(), formatMoney, formatNumber,
  });
  const text = html.replaceAll(/\s+/g, " ");

  assert.ok(text.includes(formatMoney(268800).replaceAll(/\s+/g, " ")));
  assert.ok(text.includes(formatMoney(420000).replaceAll(/\s+/g, " ")));
  assert.match(html, /aria-valuenow="64"/);
  assert.match(html, /186/);
  assert.match(html, /19 дн\. осталось/);
  assert.doesNotMatch(html, /В фокусе/);
  assert.doesNotMatch(html, /class="project-time is-ending"/);
});

test("card labels reflect featured and ending projects without changing the project data", async () => {
  const html = await ejs.renderFile(path.join(__dirname, "../views/partials/project-card.ejs"), {
    project: projectFixture({ featured: 1, days_left: 3 }), formatMoney, formatNumber,
  });

  assert.match(html, /В фокусе/);
  assert.match(html, /aria-label="Тестовый проект Искусство В фокусе — открыть проект"/);
  assert.match(html, /class="project-time is-ending"/);
  assert.match(html, /3 дн\. осталось/);
});

test("project text and search queries remain HTML-escaped", async () => {
  const payload = '\"><script>alert("test")</script>';
  const html = await renderProjects({
    projects: [projectFixture({ title: payload, excerpt: payload })],
    filters: { query: payload, category: "", sort: "recommended" },
  });

  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;/);
});

test("home copy retains word spacing when responsive line breaks are hidden", async () => {
  const html = await ejs.renderFile(path.join(__dirname, "../views/pages/home.ejs"), {
    title: "ASTRA",
    description: "Независимые идеи",
    currentPath: "/",
    currentUser: null,
    csrfToken: "test-token",
  });
  const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replaceAll(/<br\s*\/?\s*>/g, "");
  const copy = html.match(/<p class="hero-copy[^>]*>([\s\S]*?)<\/p>/)[1].replaceAll(/<br\s*\/?\s*>/g, "");

  assert.equal(heading, "Дайте идее найти свой мир");
  assert.equal(copy, "Игры, искусство, дизайн и истории. Поддерживайте то, чего ещё нет.");
});
