const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ejs = require("ejs");

const styles = fs.readFileSync(path.join(__dirname, "../public/css/styles.css"), "utf8");
const scripts = fs.readFileSync(path.join(__dirname, "../public/js/main.js"), "utf8");

function renderHome(currentUser = null) {
  return ejs.renderFile(path.join(__dirname, "../views/pages/home.ejs"), {
    title: "ASTRA",
    description: "Независимые идеи",
    currentPath: "/",
    currentUser,
    csrfToken: "test-token",
  });
}

test("home routes guests to creator signup and reserves project launch for authors", async () => {
  const html = await renderHome();

  assert.match(html, /class="black-hole"[^>]*aria-hidden="true"/);
  assert.equal([...html.matchAll(/class="infall-theme"/g)].length, 8);
  for (const theme of ["Игры", "Искусство", "Дизайн", "Комиксы", "Кино", "Музыка", "Книги", "Технологии"]) {
    assert.match(html, new RegExp(`<span class="infall-label">${theme}</span>`));
  }
  assert.match(html, /href="\/projects"/);
  assert.match(html, /href="\/categories"/);
  assert.match(html, /href="\/register">Стать автором/);
  assert.doesNotMatch(html, /href="\/developers\/create"/);
  const creatorHtml = await renderHome({ role: "creator" });
  assert.match(creatorHtml, /href="\/developers\/create">Запустить свой проект/);
  assert.doesNotMatch(html, /cosmic-pulse|pulse-one|pulse-two/);
});

test("home motion has an accessible pause control, focus suspension and a no-JavaScript fallback", async () => {
  const html = await renderHome();

  assert.match(html, /<section class="hero"[^>]*data-ambient-scene/);
  assert.match(html, /<button[^>]*data-motion-toggle/);
  assert.match(html, /class="container hero-content scene-enter"/);
  assert.doesNotMatch(html, /class="[^"]*reveal/);
  assert.match(html, /<noscript>[\s\S]*?\.home-page[\s\S]*?animation: none !important/);
  assert.match(styles, /:is\(\.scene-focused, \.scene-offscreen\)[^\n]*\.black-hole/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.home-page/);
});

test("the black hole has front and rear disk layers around a steady shaded core", async () => {
  const html = await renderHome();

  assert.match(html, /class="accretion-back"/);
  assert.match(html, /class="accretion-plane accretion-plane--front"/);
  assert.match(html, /class="accretion-bands"/);
  assert.match(html, /class="accretion-ribbon"/);
  assert.match(styles, /\.event-horizon \{[^}]*radial-gradient[^}]*inset -12px/);
  assert.doesNotMatch(styles, /\.event-horizon(?:[^{}]*)\{[^}]*animation:/);
  assert.match(styles, /\.accretion-plane--front \{[^}]*clip-path: inset\(50% 0 0\)/);
  assert.match(styles, /\.accretion-plane--front \{[^}]*mask-image: linear-gradient\(transparent 50%, #000 58%\)/);
});

test("about orbital points are draggable and keep their captions and constellation connected", async () => {
  const html = await ejs.renderFile(path.join(__dirname, "../views/partials/orbital-figure.ejs"));
  const points = ["games", "art", "design", "stories"];

  assert.equal([...html.matchAll(/data-orbital-point="/g)].length, points.length);
  assert.equal([...html.matchAll(/data-orbital-caption="/g)].length, points.length);
  assert.match(html, /data-orbital-connections/);
  for (const point of points) {
    assert.ok(html.includes(`data-orbital-point="${point}"`));
    assert.ok(html.includes(`data-orbital-caption="${point}"`));
  }
  assert.match(styles, /\.orbital-caption \{[^}]*transition: top 160ms/);
  assert.match(styles, /\.orbital-point::before \{[^}]*content: ""[^}]*background: var\(--gold-bright\)/);
  assert.match(styles, /\.orbital-caption--below/);
  assert.match(scripts, /addEventListener\("pointerdown"/);
  assert.match(scripts, /setPointerCapture/);
  assert.match(scripts, /const minOrbitRadius = 30;/);
  assert.match(scripts, /const maxOrbitRadius = 46;/);
  assert.match(scripts, /baseAngularVelocity/);
  assert.match(scripts, /1 - Math\.exp\(-elapsed \/ 1\.4\)/);
  assert.match(scripts, /ArrowLeft/);
  assert.match(scripts, /connections\.setAttribute\("d"/);
});

test("incoming labels gain blur only near the core and fade through a soft mask", () => {
  const fade = styles.match(/@keyframes theme-infall \{([\s\S]*?)\n\}/)[1];
  const turn = styles.match(/@keyframes infall-counterturn \{([\s\S]*?)\n\}/)[1];

  assert.match(fade, /60% \{ opacity: 0\.85/);
  assert.match(fade, /72% \{ opacity: 0\.55/);
  assert.match(fade, /80% \{ opacity: 0\.16/);
  assert.match(fade, /88% \{ opacity: 0;/);
  assert.match(turn, /60% \{ filter: blur\(0\)/);
  assert.match(turn, /72% \{ filter: blur\(1\.5px\)/);
  assert.match(turn, /80% \{ filter: blur\(3px\)/);
  assert.match(styles, /\.infall-field \{[^}]*mask-image: radial-gradient\(circle closest-side, transparent/);
  assert.match(styles, /\.infall-field \{[^}]*z-index: 8;/);
  assert.match(styles, /\.infall-label \{[^}]*background: #06100f;/);
});

test("a bounded decorative particle field uses inward motion and fewer particles on phones", async () => {
  const html = await renderHome();
  const dust = styles.match(/@keyframes particle-infall \{([\s\S]*?)\n\}/)[1];

  assert.equal([...html.matchAll(/class="particle-track"/g)].length, 42);
  assert.equal([...html.matchAll(/class="gravity-particle gravity-particle--emerald"/g)].length, 14);
  assert.match(dust, /translateX\(calc\(var\(--particle-radius\) \* 0\.82\)\)/);
  assert.match(dust, /translateX\(calc\(var\(--particle-radius\) \* 0\.56\)\)/);
  assert.match(dust, /100% \{ opacity: 0;[^}]*translateX\(0\)/);
  assert.doesNotMatch(dust, /\b(?:width|height|top|left|filter):/);
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*?\.particle-track:nth-child\(n \+ 25\) \{ display: none;/);
});

test("site styles contain no pulsing, breathing or twinkling animation cycles", () => {
  assert.doesNotMatch(styles, /(?:@keyframes|animation(?:-name)?:)[^;{}]*(?:pulse|breathe|twinkle)/i);
  assert.doesNotMatch(styles, /\.cosmic-pulse|\.status-pulse/);
  assert.doesNotMatch(styles, /,\s*\}/, "Removing animation selectors must not leave incomplete CSS rules");
});

test("ambient nebula drift translates without repeatedly expanding or contracting", () => {
  const driftAnimations = [...styles.matchAll(/@keyframes nebula-[\w-]+\s*\{([\s\S]*?)\n\}/g)];

  assert.equal(driftAnimations.length, 3);
  for (const animation of driftAnimations) {
    assert.match(animation[1], /translate3d/);
    assert.doesNotMatch(animation[1], /scale\(|opacity:/);
  }
});

test("the OpenCode directory has an explicit gitignore rule", () => {
  const ignoreRules = fs.readFileSync(path.join(__dirname, "../.gitignore"), "utf8").split(/\r?\n/);

  assert.ok(ignoreRules.includes(".opencode/"));
});
