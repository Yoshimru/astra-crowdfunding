const header = document.querySelector("#site-header");
const menuToggle = document.querySelector(".menu-toggle");
const mobileMenu = document.querySelector("#mobile-menu");
const mobileLinks = mobileMenu.querySelectorAll("a");
const searchDialog = document.querySelector(".search-dialog");
const searchOpen = document.querySelector(".search-open");
const searchClose = document.querySelector(".search-close");
const searchBackdrop = document.querySelector(".search-backdrop");
const searchInput = document.querySelector("#site-search");
let previousFocus = null;

function updateHeader() {
  header.classList.toggle("scrolled", !document.body.classList.contains("home-page") || window.scrollY > 24);
}

function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Открыть меню");
  mobileMenu.classList.remove("is-open");
  document.body.classList.remove("menu-open");
}

function toggleMenu() {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Открыть меню" : "Закрыть меню");
  mobileMenu.classList.toggle("is-open", !isOpen);
  document.body.classList.toggle("menu-open", !isOpen);
}

function openSearch() {
  previousFocus = document.activeElement;
  searchDialog.hidden = false;
  document.body.classList.add("dialog-open");
  window.requestAnimationFrame(() => searchInput.focus());
}

function closeSearch() {
  searchDialog.hidden = true;
  document.body.classList.remove("dialog-open");
  previousFocus?.focus();
}

function handleDialogKeydown(event) {
  if (event.key === "Escape") {
    closeSearch();
    return;
  }

  if (event.key !== "Tab") return;
  const focusable = searchDialog.querySelectorAll("button, input, a[href]");
  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

window.addEventListener("scroll", updateHeader, { passive: true });
updateHeader();

menuToggle.addEventListener("click", toggleMenu);
mobileLinks.forEach((link) => link.addEventListener("click", closeMenu));

searchOpen.addEventListener("click", openSearch);
searchClose.addEventListener("click", closeSearch);
searchBackdrop.addEventListener("click", closeSearch);
searchDialog.addEventListener("keydown", handleDialogKeydown);

window.addEventListener("resize", () => {
  if (window.innerWidth > 1050) closeMenu();
});

const profileTabRoot = document.querySelector("[data-profile-tabs]");
if (profileTabRoot) {
  const profileTablist = profileTabRoot.querySelector("[data-profile-tablist]");
  const profileTabButtons = profileTablist ? [...profileTablist.querySelectorAll("[data-profile-tab]")] : [];
  const profilePanels = [...profileTabRoot.querySelectorAll("[data-profile-panel]")];

  function getProfileTabFromHash() {
    const target = document.getElementById(window.location.hash.slice(1));
    return target?.closest("[data-profile-panel]")?.dataset.profilePanel;
  }

  function selectProfileTab(tabName, { focus = false, updateHash = false, hashTargetId = "" } = {}) {
    const selectedTab = profileTabButtons.find((tab) => tab.dataset.profileTab === tabName);
    if (!selectedTab) return false;

    profileTabButtons.forEach((tab) => {
      const selected = tab === selectedTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    profilePanels.forEach((panel) => {
      panel.hidden = panel.dataset.profilePanel !== tabName;
    });
    if (focus) selectedTab.focus();

    const targetId = hashTargetId || (tabName === "account" ? "account" : "my-projects");
    const hash = `#${targetId}`;
    if (updateHash && window.location.hash !== hash) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${hash}`);
    }

    return true;
  }

  if (profileTablist && profileTabButtons.length && profilePanels.length) {
    profileTablist.hidden = false;
    selectProfileTab(getProfileTabFromHash() || profileTabRoot.dataset.profileInitialTab);

    profileTablist.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-profile-tab]");
      if (tab && profileTablist.contains(tab)) selectProfileTab(tab.dataset.profileTab, { updateHash: true });
    });

    profileTablist.addEventListener("keydown", (event) => {
      const currentTab = event.target.closest("[data-profile-tab]");
      if (!currentTab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const currentIndex = profileTabButtons.indexOf(currentTab);
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? profileTabButtons.length - 1
          : (currentIndex + (event.key === "ArrowRight" ? 1 : profileTabButtons.length - 1)) % profileTabButtons.length;
      selectProfileTab(profileTabButtons[nextIndex].dataset.profileTab, { focus: true, updateHash: true });
    });

    profileTabRoot.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-profile-tab-select]");
      if (!trigger) return;
      const target = document.getElementById(trigger.hash.slice(1));
      if (!target || !profileTabRoot.contains(trigger) || !target.closest("[data-profile-panel]")) return;
      event.preventDefault();
      if (!selectProfileTab(trigger.dataset.profileTabSelect, { updateHash: true, hashTargetId: trigger.hash.slice(1) })) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "instant" });
    });

    window.addEventListener("hashchange", () => {
      const tabName = getProfileTabFromHash();
      if (tabName) selectProfileTab(tabName);
    });
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menuToggle.focus();
  }
});

const responsiveFilters = document.querySelector("[data-responsive-filters]");

if (responsiveFilters) {
  const compactCatalog = window.matchMedia("(max-width: 900px)");
  const syncFiltersLayout = () => {
    responsiveFilters.open = !compactCatalog.matches;
  };

  syncFiltersLayout();
  compactCatalog.addEventListener("change", syncFiltersLayout);

  const categoryList = responsiveFilters.querySelector(".category-options-list");
  const selectedOption = categoryList.querySelector("input:checked")?.closest(".filter-option");
  if (selectedOption && !compactCatalog.matches) {
    categoryList.scrollTop = Math.max(0, selectedOption.offsetTop - categoryList.clientHeight / 2);
  }
}


const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const revealElements = document.querySelectorAll(".reveal");
const motionElements = document.querySelectorAll("[data-motion]");
const enteringElements = document.querySelectorAll(".scene-enter");
const motionButtons = document.querySelectorAll("[data-motion-toggle]");
const ambientScenes = document.querySelectorAll("[data-ambient-scene]");
let motionPausedByUser = false;

try {
  motionPausedByUser = window.localStorage.getItem("astra-motion-paused") === "true";
} catch {
  // Motion controls still work when browser storage is unavailable.
}

function syncMotionPreference() {
  const paused = motionPausedByUser || prefersReducedMotion.matches;
  document.body.classList.toggle("motion-paused", paused);
  motionButtons.forEach((button) => {
    button.hidden = prefersReducedMotion.matches;
    button.querySelector("span").textContent = paused ? "Возобновить анимации" : "Остановить анимации";
    button.querySelector("use").setAttribute("href", paused ? "#icon-play" : "#icon-pause");
  });

  if (paused) {
    revealElements.forEach((element) => element.classList.add("is-visible"));
    enteringElements.forEach((element) => element.classList.remove("scene-enter"));
    motionElements.forEach((element) => element.classList.remove("motion-in"));
  }
}

syncMotionPreference();
prefersReducedMotion.addEventListener("change", syncMotionPreference);

motionButtons.forEach((button) => button.addEventListener("click", () => {
  motionPausedByUser = !motionPausedByUser;
  try {
    window.localStorage.setItem("astra-motion-paused", String(motionPausedByUser));
  } catch {
    // Keep the preference for this page even if storage is blocked.
  }
  syncMotionPreference();
}));

function syncPageVisibility() {
  document.body.classList.toggle("motion-suspended", document.hidden);
}

document.addEventListener("visibilitychange", syncPageVisibility);
syncPageVisibility();

ambientScenes.forEach((scene) => {
  const syncSceneFocus = () => {
    scene.classList.toggle("scene-focused", scene.contains(document.activeElement) && !document.activeElement.closest("[data-motion-toggle]"));
  };
  scene.addEventListener("focusin", syncSceneFocus);
  scene.addEventListener("focusout", () => queueMicrotask(syncSceneFocus));
});

if ("IntersectionObserver" in window) {
  const ambientObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => entry.target.classList.toggle("scene-offscreen", !entry.isIntersecting));
  });
  ambientScenes.forEach((scene) => ambientObserver.observe(scene));
}

if (prefersReducedMotion.matches || motionPausedByUser || !("IntersectionObserver" in window)) {
  revealElements.forEach((element) => element.classList.add("is-visible"));
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        if (entry.target.classList.contains("reveal")) entry.target.classList.add("is-visible");
        if (entry.target.hasAttribute("data-motion") && !prefersReducedMotion.matches && !motionPausedByUser) entry.target.classList.add("motion-in");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6%" },
  );

  revealElements.forEach((element, index) => {
    element.style.transitionDelay = `${Math.min(index % 6, 4) * 55}ms`;
    observer.observe(element);
  });
  motionElements.forEach((element) => observer.observe(element));
}

document.querySelectorAll("[data-password-toggle]").forEach((button) => {
  const input = document.getElementById(button.dataset.passwordToggle);
  if (!input) return;
  button.hidden = false;
  button.addEventListener("click", () => {
    const visible = input.type === "password";
    input.type = visible ? "text" : "password";
    button.setAttribute("aria-pressed", String(visible));
    button.querySelector("use").setAttribute("href", visible ? "#icon-eye-off" : "#icon-eye");
    const label = input.id === "passwordConfirm" ? "повтор пароля" : "пароль";
    button.title = `${visible ? "Скрыть" : "Показать"} ${label}`;
  });
});

const formErrors = document.querySelector("[data-form-errors]");
if (formErrors) {
  window.requestAnimationFrame(() => {
    formErrors.focus({ preventScroll: true });
    formErrors.scrollIntoView({ block: "center", behavior: "instant" });
  });
  formErrors.querySelectorAll('a[href^="#"]').forEach((link) => link.addEventListener("click", (event) => {
    const input = document.getElementById(link.hash.slice(1));
    if (!input) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: "center", behavior: "instant" });
  }));
}

document.querySelectorAll("[data-orbital-figure]").forEach((figure) => {
  const center = 50;
  const minOrbitRadius = 30;
  const maxOrbitRadius = 46;
  const orbitSpeeds = { games: 0.15, art: 0.12, design: 0.14, stories: 0.13 };
  const map = figure.querySelector(".orbital-map");
  const connections = map.querySelector("[data-orbital-connections]");
  const points = [...figure.querySelectorAll("[data-orbital-point]")].map((element) => {
    const id = element.dataset.orbitalPoint;
    const caption = figure.querySelector(`[data-orbital-caption="${id}"]`);
    const x = Number(element.dataset.orbitX) / 4;
    const y = Number(element.dataset.orbitY) / 4;
    const angularVelocity = orbitSpeeds[id];

    if (!caption) throw new Error(`Missing orbital caption for "${id}".`);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`Invalid orbital coordinates for "${id}".`);
    if (!Number.isFinite(angularVelocity)) throw new Error(`Missing orbital speed for "${id}".`);

    const offsetX = x - center;
    const offsetY = y - center;
    return {
      id,
      element,
      caption,
      x,
      y,
      angle: Math.atan2(offsetY, offsetX),
      radius: Math.hypot(offsetX, offsetY),
      baseAngularVelocity: angularVelocity,
      angularVelocity,
      pointerId: null,
      isDragging: false,
      offsetX: 0,
      offsetY: 0,
      lastDragTime: 0,
      captionPadding: 0,
      pendingPosition: null,
    };
  });
  const pointsById = new Map(points.map((point) => [point.id, point]));

  const applyPosition = (point) => {
    point.element.style.setProperty("--point-x", `${point.x}%`);
    point.element.style.setProperty("--point-y", `${point.y}%`);
    point.caption.style.setProperty("--point-x", `${Math.min(100 - point.captionPadding, Math.max(point.captionPadding, point.x))}%`);
    point.caption.style.setProperty("--point-y", `${point.y}%`);
    point.caption.classList.toggle("orbital-caption--below", point.y < center);
  };

  const updateConnections = () => {
    const coordinates = (id) => {
      const point = pointsById.get(id);
      return `${(point.x * 4).toFixed(1)} ${(point.y * 4).toFixed(1)}`;
    };

    const games = coordinates("games");
    const art = coordinates("art");
    const design = coordinates("design");
    const stories = coordinates("stories");
    connections.setAttribute("d", `M${games} L200 200 L${art} M200 200 L${design} M200 200 L${stories} M${games} L${art} L${stories} L${design} Z`);
  };

  const updateCaptionPadding = () => {
    const figureWidth = figure.getBoundingClientRect().width;
    points.forEach((point) => {
      point.captionPadding = point.caption.getBoundingClientRect().width / figureWidth * 50 + 2;
      applyPosition(point);
    });
  };

  const pointerPosition = (event) => {
    const bounds = map.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) / bounds.width * 100,
      y: (event.clientY - bounds.top) / bounds.height * 100,
    };
  };

  const queuePosition = (point, x, y, source) => {
    point.pendingPosition = { x, y, source };
  };

  const applyPendingPosition = (point, now) => {
    const pending = point.pendingPosition;
    if (!pending) return false;
    point.pendingPosition = null;

    const offsetX = pending.x - center;
    const offsetY = pending.y - center;
    const distance = Math.hypot(offsetX, offsetY);
    const nextRadius = Math.min(maxOrbitRadius, Math.max(minOrbitRadius, distance));
    const targetAngle = distance ? Math.atan2(offsetY, offsetX) : point.angle;
    const angleDelta = Math.atan2(Math.sin(targetAngle - point.angle), Math.cos(targetAngle - point.angle));

    if (pending.source === "pointer" && point.isDragging) {
      const elapsed = (now - point.lastDragTime) / 1000;
      if (elapsed > 0) {
        const measuredVelocity = Math.min(1.5, Math.max(-1.5, angleDelta / elapsed));
        point.angularVelocity += (measuredVelocity - point.angularVelocity) * 0.45;
      }
      point.lastDragTime = now;
    }

    point.angle += angleDelta;
    point.radius = nextRadius;
    point.x = center + Math.cos(point.angle) * point.radius;
    point.y = center + Math.sin(point.angle) * point.radius;
    applyPosition(point);
    return true;
  };

  updateCaptionPadding();

  points.forEach((point) => {
    const { element } = point;
    applyPosition(point);

    element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || point.pointerId !== null || point.isDragging) return;
      event.preventDefault();
      const position = pointerPosition(event);
      point.offsetX = point.x - position.x;
      point.offsetY = point.y - position.y;
      point.pointerId = event.pointerId;
      point.isDragging = true;
      point.angularVelocity = 0;
      point.lastDragTime = performance.now();
      element.classList.add("is-dragging");
      element.setPointerCapture(event.pointerId);
    });

    element.addEventListener("pointermove", (event) => {
      if (event.pointerId !== point.pointerId) return;
      const position = pointerPosition(event);
      queuePosition(point, position.x + point.offsetX, position.y + point.offsetY, "pointer");
    });

    const finishDrag = (event) => {
      if (event.pointerId !== point.pointerId) return;
      if (applyPendingPosition(point, performance.now())) updateConnections();
      point.pointerId = null;
      point.isDragging = false;
      element.classList.remove("is-dragging");
    };

    element.addEventListener("pointerup", finishDrag);
    element.addEventListener("pointercancel", finishDrag);
    element.addEventListener("lostpointercapture", finishDrag);

    element.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 4 : 1;
      const movement = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key];

      if (!movement) return;
      event.preventDefault();
      if (!point.isDragging) {
        point.isDragging = true;
        point.angularVelocity = 0;
      }
      const currentX = point.pendingPosition ? point.pendingPosition.x : point.x;
      const currentY = point.pendingPosition ? point.pendingPosition.y : point.y;
      queuePosition(point, currentX + movement[0], currentY + movement[1], "keyboard");
    });

    element.addEventListener("keyup", (event) => {
      if (!event.key.startsWith("Arrow")) return;
      if (applyPendingPosition(point, performance.now())) updateConnections();
      point.isDragging = false;
    });

    element.addEventListener("blur", () => {
      if (applyPendingPosition(point, performance.now())) updateConnections();
      point.isDragging = false;
    });
  });

  updateConnections();

  window.addEventListener("resize", updateCaptionPadding, { passive: true });

  let previousFrame = performance.now();
  const animatePoints = (now) => {
    const elapsed = Math.min((now - previousFrame) / 1000, 0.05);
    previousFrame = now;
    const motionPaused = prefersReducedMotion.matches
      || document.hidden
      || document.body.classList.contains("motion-paused")
      || document.body.classList.contains("motion-suspended");
    let updated = false;

    points.forEach((point) => {
      if (applyPendingPosition(point, now)) updated = true;
      if (motionPaused || point.isDragging) return;

      const inertia = 1 - Math.exp(-elapsed / 1.4);
      point.angularVelocity += (point.baseAngularVelocity - point.angularVelocity) * inertia;
      point.angle += point.angularVelocity * elapsed;
      point.x = center + Math.cos(point.angle) * point.radius;
      point.y = center + Math.sin(point.angle) * point.radius;
      applyPosition(point);
      updated = true;
    });

    if (updated) updateConnections();
    window.requestAnimationFrame(animatePoints);
  };

  window.requestAnimationFrame(animatePoints);
});
