const projects = require("./demoProjects");
const { legacyCategoryCovers, retireLegacyDemoProjects } = require("./legacyDemoCatalog");

const categories = [
  ["rpg", "RPG", "Большие миры, выбор и развитие героя", "ash-oath"],
  ["action", "Экшн", "Динамика, реакция и зрелищные сражения", "skyline-relay"],
  ["adventure", "Приключения", "Путешествия, загадки и сильные истории", "tide-station"],
  ["strategy", "Стратегии", "Тактика, управление и сложные решения", "delta-district"],
  ["simulator", "Симуляторы", "Системные миры и необычные профессии", "glassworks-shift"],
  ["horror", "Хорроры", "Мрачные тайны и тревожная атмосфера", "platform-minus-one"],
  ["art", "Искусство", "Иллюстрация, артбуки и авторские визуальные проекты", "blue-herbarium"],
  ["design", "Дизайн", "Предметы, пространства и цифровые эксперименты", "clay-modules"],
  ["comics", "Комиксы", "Графические романы, вебтуны и независимые серии", "midnight-greenhouse"],
  ["film", "Кино", "Авторские фильмы, анимация и документальные истории", "shoreline-voices"],
  ["board-games", "Настольные игры", "Новые миры, правила и игры для компании", "market-of-spices"],
  ["music", "Музыка", "Альбомы, концертные проекты и независимые сцены", "brass-after-dark"],
  ["publishing", "Книги и журналы", "Книги, зины и независимые издательские проекты", "reading-the-city"],
  ["technology", "Технологии", "Полезные устройства и инструменты для творчества", "pixel-weather"],
];

function coverUrl(slug) {
  return `/images/demo-projects/${slug}.webp`;
}

function seedDemoCatalog(db) {
  db.transaction(() => {
    const migration = "demo-catalog-v3";
    if (db.prepare("SELECT 1 FROM app_migrations WHERE name = ?").get(migration)) return;

    const insertCategory = db.prepare(`
      INSERT INTO categories (slug, name, description, image_url, sort_order)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO NOTHING
    `);
    const updateCategoryCover = db.prepare("UPDATE categories SET image_url = ? WHERE slug = ? AND image_url = ?");
    categories.forEach(([slug, name, description, coverSlug], index) => {
      const cover = coverUrl(coverSlug);
      if (insertCategory.run(slug, name, description, cover, index + 1).changes) return;
      for (const oldCover of legacyCategoryCovers[slug] || []) updateCategoryCover.run(cover, slug, oldCover);
    });

    retireLegacyDemoProjects(db);

    const categoryIds = new Map(db.prepare("SELECT slug, id FROM categories").all().map(({ slug, id }) => [slug, id]));
    const projectExists = db.prepare("SELECT 1 FROM projects WHERE slug = ?");
    const insertProject = db.prepare(`
      INSERT INTO projects (
        category_id, slug, title, subtitle, excerpt, description, platform, image_url, hero_image_url,
        goal_amount, pledged_amount, backers_count, days_left, featured
      ) VALUES (@categoryId, @slug, @title, @subtitle, @excerpt, @description, @platform, @cover, @cover,
        @goal, @pledged, @backers, @days, @featured)
    `);
    const insertReward = db.prepare("INSERT INTO rewards (project_id, amount, title, description, estimated_delivery) VALUES (?, ?, ?, ?, ?)");

    for (const project of projects) {
      let slug = project.slug;
      for (let suffix = 1; projectExists.get(slug); suffix += 1) {
        slug = `${project.slug}-demo${suffix === 1 ? "" : `-${suffix}`}`;
      }
      const { lastInsertRowid } = insertProject.run({
        ...project,
        slug,
        categoryId: categoryIds.get(project.category),
        cover: coverUrl(project.slug),
        featured: project.featured || 0,
      });
      for (const reward of project.rewards) insertReward.run(lastInsertRowid, ...reward);
    }

    db.prepare("INSERT INTO app_migrations (name) VALUES (?)").run(migration);
  }).immediate();
}

module.exports = seedDemoCatalog;
