const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const projectRoot = path.resolve(__dirname, "../..");
const configuredPath = process.env.DATABASE_PATH || "./data/astra.sqlite";
const databasePath = path.resolve(projectRoot, configuredPath);

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
db.function("UNICODE_LOWER", (value) => String(value || "").toLocaleLowerCase("ru-RU"));

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'creator', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL,
    description TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT 'PC',
    image_url TEXT NOT NULL,
    hero_image_url TEXT NOT NULL,
    goal_amount INTEGER NOT NULL CHECK(goal_amount > 0),
    pledged_amount INTEGER NOT NULL DEFAULT 0 CHECK(pledged_amount >= 0),
    backers_count INTEGER NOT NULL DEFAULT 0 CHECK(backers_count >= 0),
    days_left INTEGER NOT NULL DEFAULT 30 CHECK(days_left >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft', 'active', 'funded', 'closed')),
    featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0, 1)),
    owner_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS project_contributions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    estimated_delivery TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category_id);
  CREATE INDEX IF NOT EXISTS idx_projects_status_created ON projects(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_projects_featured ON projects(featured, status);
  CREATE INDEX IF NOT EXISTS idx_project_contributions_project_user ON project_contributions(project_id, user_id);
  CREATE INDEX IF NOT EXISTS idx_project_contributions_user ON project_contributions(user_id);

  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
`);

const userColumns = db.prepare("PRAGMA table_info(users)").all();
const creatorProfileColumns = [
["creator_specialization", "TEXT NOT NULL DEFAULT ''"],
["creator_bio", "TEXT NOT NULL DEFAULT ''"],
["creator_portfolio_url", "TEXT NOT NULL DEFAULT ''"],
["creator_confirmed_at", "TEXT"],
];
creatorProfileColumns.forEach(([name, definition]) => {
if (!userColumns.some((column) => column.name === name)) {
  db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
}
});

const projectColumns = db.prepare("PRAGMA table_info(projects)").all();
if (!projectColumns.some((column) => column.name === "owner_id")) {
  db.exec("ALTER TABLE projects ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
}

function seedDatabase() {
  const existingCategories = db.prepare("SELECT COUNT(*) AS count FROM categories").get().count;
  if (existingCategories > 0) return;

  const categories = [
    ["rpg", "RPG", "Большие миры, выбор и развитие героя", "/images/game-art/optimized/fortress-city.webp", 1],
    ["action", "Экшн", "Динамика, реакция и зрелищные сражения", "/images/game-art/optimized/wizard-copter.webp", 2],
    ["adventure", "Приключения", "Путешествия, загадки и сильные истории", "/images/game-art/optimized/elven-city.webp", 3],
    ["strategy", "Стратегии", "Тактика, управление и сложные решения", "/images/game-art/optimized/dark-castle.webp", 4],
    ["simulator", "Симуляторы", "Системные миры и необычные профессии", "/images/game-art/optimized/wizard-copter.webp", 5],
    ["horror", "Хорроры", "Мрачные тайны и тревожная атмосфера", "/images/game-art/optimized/dark-castle.webp", 6]
  ];

  const projects = [
    {
      category: "rpg", slug: "echoes-of-astralis", title: "Echoes of Astralis", subtitle: "Там, где память становится магией",
      excerpt: "Погрузитесь в мир, где звёзды ближе, чем кажутся, а забытые города хранят воспоминания древних богов.",
      description: "Echoes of Astralis — сюжетная RPG о путешествии через разрушенные небесные города. Исследуйте руины, собирайте осколки чужих воспоминаний и решайте, каким станет мир после возвращения звёзд. Каждая найденная история меняет отношения героев, доступные пути и финал путешествия.",
      platform: "PC · PlayStation 5", image: "/images/game-art/optimized/fortress-city.webp",
      hero: "/images/game-art/optimized/dark-castle.webp", goal: 2000000, pledged: 1430000, backers: 2841, days: 14, featured: 1
    },
    {
      category: "rpg", slug: "wilderness", title: "Wilderness", subtitle: "Мир помнит каждый выбор",
      excerpt: "Фэнтезийное приключение о живом мире, который меняется вместе с вами.",
      description: "Нелинейная RPG о земле без карт. Природа реагирует на действия игрока, поселения растут или исчезают, а спутники помнят каждое обещание.",
      platform: "PC", image: "/images/game-art/optimized/elven-city.webp",
      hero: "/images/game-art/optimized/elven-city.webp", goal: 1200000, pledged: 540000, backers: 973, days: 28, featured: 0
    },
    {
      category: "action", slug: "neon-veil", title: "Neon Veil", subtitle: "У памяти есть цена",
      excerpt: "Научная фантастика о памяти, мегаполисе и цене цифрового бессмертия.",
      description: "Стремительный immersive-sim в городе, где воспоминания стали валютой. Взламывайте нейросети, меняйте прошлое персонажей и скрывайтесь от архитекторов сознания.",
      platform: "PC · Xbox Series", image: "/images/game-art/optimized/wizard-copter.webp",
      hero: "/images/game-art/optimized/wizard-copter.webp", goal: 1800000, pledged: 1404000, backers: 3218, days: 9, featured: 0
    },
    {
      category: "adventure", slug: "the-last-harbor", title: "The Last Harbor", subtitle: "Нанесите небо на карту",
      excerpt: "Последняя гавань среди парящих островов ждёт своего картографа.",
      description: "Медитативное приключение о воздушной экспедиции. Управляйте кораблём, составляйте карты и возвращайте имена островам, забытым после Великой Бури.",
      platform: "PC · Nintendo Switch", image: "/images/game-art/optimized/elven-city.webp",
      hero: "/images/game-art/optimized/elven-city.webp", goal: 950000, pledged: 589000, backers: 1104, days: 17, featured: 0
    },
    {
      category: "strategy", slug: "citadel-zero", title: "Citadel Zero", subtitle: "Последний город — ваша ответственность",
      excerpt: "Градостроительная стратегия о крепости на краю замёрзшего мира.",
      description: "Стройте город вокруг древнего реактора, распределяйте тепло и договаривайтесь с фракциями, пока за стенами крепости меняется климат.",
      platform: "PC", image: "/images/game-art/optimized/fortress-city.webp",
      hero: "/images/game-art/optimized/fortress-city.webp", goal: 1500000, pledged: 1215000, backers: 2460, days: 21, featured: 0
    },
    {
      category: "horror", slug: "below-the-roots", title: "Below the Roots", subtitle: "Лес слышит вас",
      excerpt: "Камерный фолк-хоррор о деревне, которой нет ни на одной карте.",
      description: "Исследуйте лес, записывайте местные легенды и не позволяйте существу под корнями узнать ваше настоящее имя.",
      platform: "PC", image: "/images/game-art/optimized/dark-castle.webp",
      hero: "/images/game-art/optimized/dark-castle.webp", goal: 700000, pledged: 301000, backers: 711, days: 33, featured: 0
    }
  ];

  const rewards = {
    "echoes-of-astralis": [
      [700, "Искра", "Цифровая копия игры и роль участника в Discord.", "Декабрь 2027"],
      [1800, "Звёздный странник", "Игра, цифровой артбук и саундтрек.", "Декабрь 2027"],
      [6500, "Хранитель архива", "Все награды и имя в титрах игры.", "Февраль 2028"]
    ]
  };

  const insertCategory = db.prepare("INSERT INTO categories (slug, name, description, image_url, sort_order) VALUES (?, ?, ?, ?, ?)");
  const insertProject = db.prepare(`
    INSERT INTO projects (
      category_id, slug, title, subtitle, excerpt, description, platform, image_url,
      hero_image_url, goal_amount, pledged_amount, backers_count, days_left, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertReward = db.prepare("INSERT INTO rewards (project_id, amount, title, description, estimated_delivery) VALUES (?, ?, ?, ?, ?)");

  db.transaction(() => {
    categories.forEach((category) => insertCategory.run(...category));
    const categoryIds = Object.fromEntries(db.prepare("SELECT slug, id FROM categories").all().map((row) => [row.slug, row.id]));

    projects.forEach((project) => {
      const result = insertProject.run(
        categoryIds[project.category], project.slug, project.title, project.subtitle, project.excerpt,
        project.description, project.platform, project.image, project.hero, project.goal,
        project.pledged, project.backers, project.days, project.featured,
      );

      const projectRewards = rewards[project.slug] || [
        [500, "Первый шаг", "Цифровая копия игры после релиза.", "После релиза"],
        [1500, "Исследователь", "Игра, саундтрек и цифровой артбук.", "После релиза"]
      ];
      projectRewards.forEach(([amount, title, description, delivery]) => {
        insertReward.run(result.lastInsertRowid, amount, title, description, delivery);
      });
    });
  })();
}

seedDatabase();

function seedCreativeCatalog() {
  const image = "/images/game-art/optimized/elven-city.webp";
  const projectPlaceholder = "/images/creative-placeholder";
  const categories = [
    ["art", "Искусство", "Иллюстрация, артбуки и авторские визуальные проекты", image, 7],
    ["design", "Дизайн", "Предметы, пространства и цифровые эксперименты", image, 8],
    ["comics", "Комиксы", "Графические романы, вебтуны и независимые серии", image, 9],
    ["film", "Кино", "Авторские фильмы, анимация и документальные истории", image, 10],
    ["board-games", "Настольные игры", "Новые миры, правила и игры для компании", image, 11],
    ["music", "Музыка", "Альбомы, концертные проекты и независимые сцены", image, 12],
    ["publishing", "Книги и журналы", "Книги, зины и независимые издательские проекты", image, 13],
    ["technology", "Технологии", "Полезные устройства и инструменты для творчества", image, 14],
  ];
  const projects = [
    {
      category: "art", slug: "atlas-of-small-wonders", title: "Атлас тихих чудес", subtitle: "Иллюстрированный путеводитель по невидимому",
      excerpt: "Авторский артбук с рисунками, заметками и историями о маленьких деталях вокруг нас.",
      description: "«Атлас тихих чудес» — иллюстрированная книга о повседневных наблюдениях, случайных находках и местах, мимо которых обычно проходят. Поддержка поможет завершить серию рисунков, подготовить печатное издание и сделать доступную цифровую версию.",
      format: "Артбук · печатное издание", goal: 420000, pledged: 268800, backers: 186, days: 19,
    },
    {
      category: "design", slug: "modular-light", title: "Свет по частям", subtitle: "Модульная лампа для небольших пространств",
      excerpt: "Соберите собственную настольную лампу из простых модулей и направьте свет туда, где он нужен.",
      description: "«Свет по частям» — компактная модульная лампа, созданная для гибких рабочих мест и маленьких квартир. Кампания поможет изготовить первую серию, проверить варианты креплений и подготовить понятные инструкции по сборке.",
      format: "Предметный дизайн · первый тираж", goal: 680000, pledged: 374000, backers: 243, days: 27,
    },
    {
      category: "comics", slug: "night-city-comics", title: "Город после дождя", subtitle: "Комикс о ночной смене и случайных встречах",
      excerpt: "Графическая история о городе, который раскрывается только тем, кто не спешит домой.",
      description: "«Город после дождя» — независимый графический роман о ночных маршрутах, небольших кафе и людях, чьи пути пересекаются на короткое время. Средства нужны на финальные главы, цветокоррекцию и печать первого тома.",
      format: "Комикс · печатный и цифровой выпуск", goal: 550000, pledged: 319000, backers: 312, days: 12,
    },
    {
      category: "film", slug: "last-train-film", title: "Последний трамвай", subtitle: "Короткий фильм о дороге домой",
      excerpt: "Камерная история, снятая за одну ночь на улицах, которые обычно остаются за кадром.",
      description: "«Последний трамвай» — независимый короткометражный фильм о случайных попутчиках и решениях, которые проще принять до рассвета. Кампания поддержит съёмочную смену, монтаж, звук и доступный онлайн-показ.",
      format: "Короткометражное кино", goal: 900000, pledged: 612000, backers: 427, days: 16,
    },
    {
      category: "board-games", slug: "wild-gardens", title: "Дикие сады", subtitle: "Настольная игра о городе, который растёт",
      excerpt: "Создавайте зелёные уголки, договаривайтесь с соседями и меняйте облик общего двора.",
      description: "«Дикие сады» — семейная настольная игра о совместном создании городского сада. Игроки планируют участки, подбирают растения и решают общие задачи. Сбор поможет протестировать правила, изготовить прототипы и выпустить первую партию.",
      format: "Настольная игра · первый тираж", goal: 740000, pledged: 481000, backers: 398, days: 22,
    },
    {
      category: "music", slug: "songs-between-worlds", title: "Песни между мирами", subtitle: "Новый альбом камерного ансамбля",
      excerpt: "Десять оригинальных композиций на стыке акустики, полевых записей и электроники.",
      description: "«Песни между мирами» — независимый музыкальный альбом, записанный небольшой командой музыкантов и звукоинженеров. Поддержка позволит завершить запись, сведение, мастеринг и выпустить альбом на цифровых площадках.",
      format: "Музыкальный альбом", goal: 360000, pledged: 241000, backers: 164, days: 31,
    },
    {
      category: "publishing", slug: "weaving-tales", title: "Нити историй", subtitle: "Независимый журнал о людях и ремёслах",
      excerpt: "Первый выпуск журнала с репортажами, фотографиями и историями мастерских из разных городов.",
      description: "«Нити историй» — независимый журнал о людях, которые сохраняют ремёсла и придумывают новые. Кампания поможет оплатить работу авторов и фотографов, редактуру и печать первого выпуска на бумаге.",
      format: "Журнал · печатный выпуск", goal: 310000, pledged: 201500, backers: 146, days: 25,
    },
    {
      category: "technology", slug: "open-studio-toolkit", title: "Открытая мастерская", subtitle: "Набор простых инструментов для творческих студий",
      excerpt: "Небольшой открытый контроллер и набор уроков для интерактивных инсталляций и мастерских.",
      description: "«Открытая мастерская» — доступный контроллер с открытой документацией, который помогает связывать датчики, свет и звук в творческих проектах. Сбор нужен для производства тестовой партии и подготовки обучающих материалов.",
      format: "Открытый электронный проект", goal: 590000, pledged: 301000, backers: 221, days: 20,
    },
  ];

  const insertCategory = db.prepare("INSERT OR IGNORE INTO categories (slug, name, description, image_url, sort_order) VALUES (?, ?, ?, ?, ?)");
  const insertProject = db.prepare(`
    INSERT OR IGNORE INTO projects (
      category_id, slug, title, subtitle, excerpt, description, platform, image_url,
      hero_image_url, goal_amount, pledged_amount, backers_count, days_left, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  const insertReward = db.prepare("INSERT INTO rewards (project_id, amount, title, description, estimated_delivery) VALUES (?, ?, ?, ?, ?)");

  db.transaction(() => {
    categories.forEach((category) => insertCategory.run(...category));
    const categoryIds = Object.fromEntries(db.prepare("SELECT slug, id FROM categories").all().map((row) => [row.slug, row.id]));

    projects.forEach((project) => {
      const result = insertProject.run(
        categoryIds[project.category], project.slug, project.title, project.subtitle, project.excerpt,
        project.description, project.format, projectPlaceholder, projectPlaceholder, project.goal, project.pledged,
        project.backers, project.days,
      );
      if (!result.changes) return;

      insertReward.run(result.lastInsertRowid, 500, "Поддержать проект", "Помочь авторам приблизить идею к воплощению.", "После завершения проекта");
      insertReward.run(result.lastInsertRowid, 1500, "Ранний участник", "Поддержка проекта и доступ к материалам о его создании.", "После завершения проекта");
    });
  })();
}

seedCreativeCatalog();

const curatedImages = {
  categories: {
    rpg: "/images/game-art/optimized/fortress-city.webp",
    action: "/images/game-art/optimized/wizard-copter.webp",
    adventure: "/images/game-art/optimized/elven-city.webp",
    strategy: "/images/game-art/optimized/dark-castle.webp",
    simulator: "/images/game-art/optimized/wizard-copter.webp",
    horror: "/images/game-art/optimized/dark-castle.webp",
  },
  projects: {
    "echoes-of-astralis": ["/images/game-art/optimized/fortress-city.webp", "/images/game-art/optimized/dark-castle.webp"],
    wilderness: ["/images/game-art/optimized/elven-city.webp", "/images/game-art/optimized/elven-city.webp"],
    "neon-veil": ["/images/game-art/optimized/wizard-copter.webp", "/images/game-art/optimized/wizard-copter.webp"],
    "the-last-harbor": ["/images/game-art/optimized/elven-city.webp", "/images/game-art/optimized/elven-city.webp"],
    "citadel-zero": ["/images/game-art/optimized/fortress-city.webp", "/images/game-art/optimized/fortress-city.webp"],
    "below-the-roots": ["/images/game-art/optimized/dark-castle.webp", "/images/game-art/optimized/dark-castle.webp"],
  },
};

const updateCategoryImage = db.prepare("UPDATE categories SET image_url = ? WHERE slug = ?");
const updateProjectImages = db.prepare("UPDATE projects SET image_url = ?, hero_image_url = ? WHERE slug = ?");
db.transaction(() => {
  Object.entries(curatedImages.categories).forEach(([slug, image]) => updateCategoryImage.run(image, slug));
  Object.entries(curatedImages.projects).forEach(([slug, [image, hero]]) => updateProjectImages.run(image, hero, slug));
})();

function seedTestAdmin() {
  const existing = db.prepare("SELECT id FROM users WHERE display_name = ? COLLATE NOCASE OR email = ? COLLATE NOCASE").get("Yoshimru", "yoshimru@astra.local");
  const passwordHash = bcrypt.hashSync("test", 12);
  if (existing) {
    db.prepare(`
      UPDATE users
      SET display_name = 'Yoshimru', email = 'yoshimru@astra.local', password_hash = ?, role = 'admin'
      WHERE id = ?
    `).run(passwordHash, existing.id);
  } else {
    db.prepare(`
      INSERT INTO users (display_name, email, password_hash, role)
      VALUES ('Yoshimru', 'yoshimru@astra.local', ?, 'admin')
    `).run(passwordHash);
  }
}

seedTestAdmin();

module.exports = db;
