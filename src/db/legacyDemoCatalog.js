const gameArt = "/images/game-art/optimized";
const demoArt = "/images/demo-projects";
const fortress = `${gameArt}/fortress-city.webp`;
const castle = `${gameArt}/dark-castle.webp`;
const elvenCity = `${gameArt}/elven-city.webp`;
const copter = `${gameArt}/wizard-copter.webp`;
const creativePlaceholder = "/images/creative-placeholder";

// Frozen defaults from the first two catalogs. Only exact stock content can be retired.
const legacyGameRewards = [
  [500, "Первый шаг", "Цифровая копия игры после релиза.", "После релиза"],
  [1500, "Исследователь", "Игра, саундтрек и цифровой артбук.", "После релиза"],
];
const legacyCreativeRewards = [
  [500, "Поддержать проект", "Помочь авторам приблизить идею к воплощению.", "После завершения проекта"],
  [1500, "Ранний участник", "Поддержка проекта и доступ к материалам о его создании.", "После завершения проекта"],
];

const legacyCategoryCovers = {
  rpg: [fortress],
  action: [copter, `${demoArt}/neon-veil.webp`],
  adventure: [elvenCity],
  strategy: [castle, `${demoArt}/citadel-zero.webp`],
  simulator: [copter, `${demoArt}/radio-night-shift.webp`],
  horror: [castle, `${demoArt}/below-the-roots.webp`],
  art: [elvenCity, `${demoArt}/atlas-of-small-wonders.webp`],
  design: [elvenCity, `${demoArt}/modular-light.webp`],
  comics: [elvenCity, `${demoArt}/night-city-comics.webp`],
  film: [elvenCity, `${demoArt}/last-train-film.webp`],
  "board-games": [elvenCity, `${demoArt}/wild-gardens.webp`],
  music: [elvenCity, `${demoArt}/songs-between-worlds.webp`],
  publishing: [elvenCity, `${demoArt}/weaving-tales.webp`],
  technology: [elvenCity, `${demoArt}/open-studio-toolkit.webp`],
};

const projects = [
  {
    category: "rpg", slug: "echoes-of-astralis", title: "Echoes of Astralis", subtitle: "Там, где память становится магией",
    excerpt: "Погрузитесь в мир, где звёзды ближе, чем кажутся, а забытые города хранят воспоминания древних богов.",
    description: "Echoes of Astralis — сюжетная RPG о путешествии через разрушенные небесные города. Исследуйте руины, собирайте осколки чужих воспоминаний и решайте, каким станет мир после возвращения звёзд. Каждая найденная история меняет отношения героев, доступные пути и финал путешествия.",
    platform: "PC · PlayStation 5", cover: fortress, hero: castle, goal: 2000000, pledged: 1430000, backers: 2841, days: 14, featured: 1,
    rewards: [
      [700, "Искра", "Цифровая копия игры и роль участника в Discord.", "Декабрь 2027"],
      [1800, "Звёздный странник", "Игра, цифровой артбук и саундтрек.", "Декабрь 2027"],
      [6500, "Хранитель архива", "Все награды и имя в титрах игры.", "Февраль 2028"],
    ],
  },
  {
    category: "rpg", slug: "wilderness", title: "Wilderness", subtitle: "Мир помнит каждый выбор",
    excerpt: "Фэнтезийное приключение о живом мире, который меняется вместе с вами.",
    description: "Нелинейная RPG о земле без карт. Природа реагирует на действия игрока, поселения растут или исчезают, а спутники помнят каждое обещание.",
    platform: "PC", legacyCover: elvenCity, goal: 1200000, pledged: 540000, backers: 973, days: 28,
    rewards: [
      [650, "Тропы без карт", "Цифровая копия игры для PC.", "Октябрь 2027"],
      [1600, "Полевой дневник", "Игра и иллюстрированный бестиарий с заметками путешественников.", "Октябрь 2027"],
    ],
  },
  {
    category: "action", slug: "neon-veil", title: "Neon Veil", subtitle: "У памяти есть цена",
    excerpt: "Научная фантастика о памяти, мегаполисе и цене цифрового бессмертия.",
    description: "Стремительный immersive-sim в городе, где воспоминания стали валютой. Взламывайте нейросети, меняйте прошлое персонажей и скрывайтесь от архитекторов сознания.",
    platform: "PC · Xbox Series", legacyCover: copter, goal: 1800000, pledged: 1404000, backers: 3218, days: 9,
    rewards: [
      [750, "Ключ от города", "Цифровая копия игры для PC.", "Ноябрь 2027"],
      [1900, "Архив района", "Игра, саундтрек и цифровой сборник эскизов мегаполиса.", "Ноябрь 2027"],
    ],
  },
  {
    category: "adventure", slug: "the-last-harbor", title: "The Last Harbor", subtitle: "Нанесите небо на карту",
    excerpt: "Последняя гавань среди парящих островов ждёт своего картографа.",
    description: "Медитативное приключение о воздушной экспедиции. Управляйте кораблём, составляйте карты и возвращайте имена островам, забытым после Великой Бури.",
    platform: "PC · Nintendo Switch", cover: elvenCity, goal: 950000, pledged: 589000, backers: 1104, days: 17,
    rewards: [
      [650, "Место на борту", "Цифровая копия игры для PC.", "Сентябрь 2027"],
      [1450, "Атлас островов", "Игра и цифровой атлас с картами, эскизами и заметками о мире.", "Сентябрь 2027"],
    ],
  },
  {
    category: "strategy", slug: "citadel-zero", title: "Citadel Zero", subtitle: "Последний город — ваша ответственность",
    excerpt: "Градостроительная стратегия о крепости на краю замёрзшего мира.",
    description: "Стройте город вокруг древнего реактора, распределяйте тепло и договаривайтесь с фракциями, пока за стенами крепости меняется климат.",
    platform: "PC", legacyCover: fortress, goal: 1500000, pledged: 1215000, backers: 2460, days: 21,
    rewards: [
      [700, "Первая зимовка", "Цифровая копия игры для PC.", "Декабрь 2027"],
      [1700, "Чертежи цитадели", "Игра и цифровой альбом с планами зданий и устройством города.", "Декабрь 2027"],
    ],
  },
  {
    category: "horror", slug: "below-the-roots", title: "Below the Roots", subtitle: "Лес слышит вас",
    excerpt: "Камерный фолк-хоррор о деревне, которой нет ни на одной карте.",
    description: "Исследуйте лес, записывайте местные легенды и не позволяйте существу под корнями узнать ваше настоящее имя.",
    platform: "PC", legacyCover: castle, goal: 700000, pledged: 301000, backers: 711, days: 33,
    rewards: [
      [550, "За опушкой", "Цифровая копия игры для PC.", "Август 2027"],
      [1350, "Голоса из леса", "Игра, саундтрек и цифровой сборник деревенских легенд.", "Август 2027"],
    ],
  },
  {
    category: "art", slug: "atlas-of-small-wonders", title: "Атлас тихих чудес", subtitle: "Иллюстрированный путеводитель по невидимому",
    excerpt: "Авторский артбук с рисунками, заметками и историями о маленьких деталях вокруг нас.",
    description: "«Атлас тихих чудес» — иллюстрированная книга о повседневных наблюдениях, случайных находках и местах, мимо которых обычно проходят. Поддержка поможет завершить серию рисунков, подготовить печатное издание и сделать доступную цифровую версию.",
    platform: "Артбук · печатное издание", goal: 420000, pledged: 268800, backers: 186, days: 19,
    rewards: [
      [450, "Цифровой атлас", "Артбук в PDF с акварелями и авторскими заметками.", "Май 2027"],
      [1900, "Бумажный атлас", "Печатный артбук и набор из трёх открыток с иллюстрациями.", "Июль 2027"],
    ],
  },
  {
    category: "design", slug: "modular-light", title: "Свет по частям", subtitle: "Модульная лампа для небольших пространств",
    excerpt: "Соберите собственную настольную лампу из простых модулей и направьте свет туда, где он нужен.",
    description: "«Свет по частям» — компактная модульная лампа, созданная для гибких рабочих мест и маленьких квартир. Кампания поможет изготовить первую серию, проверить варианты креплений и подготовить понятные инструкции по сборке.",
    platform: "Предметный дизайн · первый тираж", goal: 680000, pledged: 374000, backers: 243, days: 27,
    rewards: [
      [550, "Чертежи и прототипы", "Цифровой альбом со схемами сборки и фотографиями прототипов.", "Июнь 2027"],
      [3900, "Лампа из первого тиража", "Настольная лампа, два сменных крепления и инструкция по сборке.", "Сентябрь 2027"],
    ],
  },
  {
    category: "comics", slug: "night-city-comics", title: "Город после дождя", subtitle: "Комикс о ночной смене и случайных встречах",
    excerpt: "Графическая история о городе, который раскрывается только тем, кто не спешит домой.",
    description: "«Город после дождя» — независимый графический роман о ночных маршрутах, небольших кафе и людях, чьи пути пересекаются на короткое время. Средства нужны на финальные главы, цветокоррекцию и печать первого тома.",
    platform: "Комикс · печатный и цифровой выпуск", goal: 550000, pledged: 319000, backers: 312, days: 12,
    rewards: [
      [500, "Цифровой том", "Первый том графического романа в PDF и черновые эскизы обложки.", "Июнь 2027"],
      [1700, "Печатный том", "Первый том в мягкой обложке и открытка с ночным городом.", "Август 2027"],
    ],
  },
  {
    category: "film", slug: "last-train-film", title: "Последний трамвай", subtitle: "Короткий фильм о дороге домой",
    excerpt: "Камерная история, снятая за одну ночь на улицах, которые обычно остаются за кадром.",
    description: "«Последний трамвай» — независимый короткометражный фильм о случайных попутчиках и решениях, которые проще принять до рассвета. Кампания поддержит съёмочную смену, монтаж, звук и доступный онлайн-показ.",
    platform: "Короткометражное кино", goal: 900000, pledged: 612000, backers: 427, days: 16,
    rewards: [
      [400, "Билет на премьеру", "Доступ к закрытому онлайн-показу с субтитрами.", "Октябрь 2027"],
      [1200, "За кадром", "Онлайн-показ, раскадровки и запись разговора со съёмочной группой.", "Октябрь 2027"],
    ],
  },
  {
    category: "board-games", slug: "wild-gardens", title: "Дикие сады", subtitle: "Настольная игра о городе, который растёт",
    excerpt: "Создавайте зелёные уголки, договаривайтесь с соседями и меняйте облик общего двора.",
    description: "«Дикие сады» — семейная настольная игра о совместном создании городского сада. Игроки планируют участки, подбирают растения и решают общие задачи. Сбор поможет протестировать правила, изготовить прототипы и выпустить первую партию.",
    platform: "Настольная игра · первый тираж", goal: 740000, pledged: 481000, backers: 398, days: 22,
    rewards: [
      [550, "Сад на бумаге", "Правила, карточки и поле для самостоятельной печати.", "Май 2027"],
      [2700, "Коробка первого тиража", "Настольная игра с полем, деревянными жетонами и картами растений.", "Сентябрь 2027"],
    ],
  },
  {
    category: "music", slug: "songs-between-worlds", title: "Песни между мирами", subtitle: "Новый альбом камерного ансамбля",
    excerpt: "Десять оригинальных композиций на стыке акустики, полевых записей и электроники.",
    description: "«Песни между мирами» — независимый музыкальный альбом, записанный небольшой командой музыкантов и звукоинженеров. Поддержка позволит завершить запись, сведение, мастеринг и выпустить альбом на цифровых площадках.",
    platform: "Музыкальный альбом", goal: 360000, pledged: 241000, backers: 164, days: 31,
    rewards: [
      [450, "Альбом в FLAC", "Десять композиций без сжатия с потерями и цифровой буклет.", "Июль 2027"],
      [1350, "Студийная сессия", "Альбом, буклет и записи двух акустических репетиций.", "Июль 2027"],
    ],
  },
  {
    category: "publishing", slug: "weaving-tales", title: "Нити историй", subtitle: "Независимый журнал о людях и ремёслах",
    excerpt: "Первый выпуск журнала с репортажами, фотографиями и историями мастерских из разных городов.",
    description: "«Нити историй» — независимый журнал о людях, которые сохраняют ремёсла и придумывают новые. Кампания поможет оплатить работу авторов и фотографов, редактуру и печать первого выпуска на бумаге.",
    platform: "Журнал · печатный выпуск", goal: 310000, pledged: 201500, backers: 146, days: 25,
    rewards: [
      [390, "Электронный выпуск", "Первый выпуск журнала в PDF с репортажами и фотосериями.", "Май 2027"],
      [1250, "Выпуск на бумаге", "Печатный экземпляр журнала и открытка с фотографией из репортажа.", "Июль 2027"],
    ],
  },
  {
    category: "technology", slug: "open-studio-toolkit", title: "Открытая мастерская", subtitle: "Набор простых инструментов для творческих студий",
    excerpt: "Небольшой открытый контроллер и набор уроков для интерактивных инсталляций и мастерских.",
    description: "«Открытая мастерская» — доступный контроллер с открытой документацией, который помогает связывать датчики, свет и звук в творческих проектах. Сбор нужен для производства тестовой партии и подготовки обучающих материалов.",
    platform: "Открытый электронный проект", goal: 590000, pledged: 301000, backers: 221, days: 20,
    rewards: [
      [600, "Уроки для мастерской", "Ранний доступ к урокам и трём примерам интерактивных инсталляций.", "Июнь 2027"],
      [3200, "Набор для прототипа", "Контроллер, датчик света, соединительные провода и руководство.", "Сентябрь 2027"],
    ],
  },
  {
    category: "simulator", slug: "radio-night-shift", title: "Ночная частота", subtitle: "Одна студия, один город, одна ночь в эфире",
    excerpt: "Симулятор ведущего маленькой радиостанции: собирайте эфир из музыки, прогнозов погоды и звонков ночных слушателей.",
    description: "До рассвета вы отвечаете за эфир районного радио. Подбирайте записи из фонотеки, принимайте звонки и восстанавливайте сигнал, когда на город опускается гроза. Сбор поможет записать голоса слушателей, добавить три ночные смены и выпустить игру с русскими субтитрами.",
    platform: "PC · симулятор радиостанции", goal: 520000, pledged: 286000, backers: 208, days: 24,
    rewards: [
      [590, "Ночная смена", "Цифровая копия игры для PC.", "Сентябрь 2027"],
      [1490, "Радиоархив", "Игра, саундтрек и цифровой журнал с вырезанными звонками и заметками ведущих.", "Сентябрь 2027"],
    ],
  },
];

function isStockRewardSet(actual, expected) {
  return actual.length === expected.length && actual.every((reward, index) => {
    const [amount, title, description, estimatedDelivery] = expected[index];
    return reward.amount === amount && reward.title === title && reward.description === description && reward.estimated_delivery === estimatedDelivery;
  });
}

function matchesStockProject(actual, expected) {
  if (!actual || actual.title !== expected.title || actual.subtitle !== expected.subtitle ||
      actual.excerpt !== expected.excerpt || actual.description !== expected.description ||
      actual.platform !== expected.platform || actual.goal_amount !== expected.goal ||
      actual.days_left !== expected.days || actual.featured !== (expected.featured || 0)) return false;

  const cover = expected.cover || `${demoArt}/${expected.slug}.webp`;
  if (actual.image_url === cover && actual.hero_image_url === (expected.hero || cover)) return true;
  const originalCover = expected.legacyCover || creativePlaceholder;
  return !expected.cover && expected.slug !== "radio-night-shift" &&
    actual.image_url === originalCover && actual.hero_image_url === originalCover;
}

function retireLegacyDemoProjects(db) {
  const findProject = db.prepare(`
    SELECT p.*, EXISTS (SELECT 1 FROM project_contributions WHERE project_id = p.id) AS has_contributions
    FROM projects p JOIN categories c ON c.id = p.category_id
    WHERE p.slug = ? AND c.slug = ? AND p.owner_id IS NULL AND p.status = 'active'
  `);
  const findRewards = db.prepare("SELECT * FROM rewards WHERE project_id = ? ORDER BY amount, id");
  const deleteUnbacked = db.prepare(`
    DELETE FROM projects WHERE id = ?
      AND NOT EXISTS (SELECT 1 FROM project_contributions WHERE project_id = projects.id)
  `);
  const closeProject = db.prepare("UPDATE projects SET status = 'closed' WHERE id = ?");

  for (const project of projects) {
    const existing = findProject.get(project.slug, project.category);
    if (!matchesStockProject(existing, project)) continue;

    const rewards = findRewards.all(existing.id);
    const originalRewards = project.cover || project.legacyCover ? legacyGameRewards : legacyCreativeRewards;
    const hadOriginalRewards = !["echoes-of-astralis", "radio-night-shift"].includes(project.slug);
    if (!isStockRewardSet(rewards, project.rewards) && !(hadOriginalRewards && isStockRewardSet(rewards, originalRewards))) continue;

    // Keep funded history and receipts. Leave manually adjusted counters alone when there is no contribution history.
    if (existing.has_contributions) closeProject.run(existing.id);
    else if (existing.pledged_amount === project.pledged && existing.backers_count === project.backers) deleteUnbacked.run(existing.id);
  }
}

module.exports = { legacyCategoryCovers, retireLegacyDemoProjects };
