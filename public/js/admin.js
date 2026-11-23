const adminRoot = document.querySelector(".admin-page");

if (adminRoot) {
  const feedback = document.querySelector("[data-admin-feedback]");
  let activeTab = "users";
  const initialContent = document.querySelector("[data-admin-content]");
  const state = {
    usersPage: Number(initialContent.dataset.usersPage) || 1,
    usersSearch: initialContent.dataset.usersSearch || "",
    projectsPage: Number(initialContent.dataset.projectsPage) || 1,
    projectsSearch: initialContent.dataset.projectsSearch || "",
  };

  function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle("is-error", isError);
  }

  function selectTab(tabName, focus = false) {
    activeTab = tabName;
    document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
      const selected = tab.dataset.adminTab === tabName;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });
    document.querySelectorAll("[data-admin-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.adminPanel !== tabName;
    });
  }

  async function refreshContent() {
    const query = new URLSearchParams(state);
    const response = await fetch(`/admin/fragment?${query}`, { headers: { Accept: "text/html" } });
    if (!response.ok) throw new Error("Не удалось обновить список.");
    const html = await response.text();
    const documentFragment = new DOMParser().parseFromString(html, "text/html");
    const replacement = documentFragment.querySelector("[data-admin-content]");
    const current = document.querySelector("[data-admin-content]");
    if (!replacement || !current) throw new Error("Не удалось обновить интерфейс админки.");
    current.replaceWith(replacement);
    state.usersPage = Number(replacement.dataset.usersPage) || 1;
    state.usersSearch = replacement.dataset.usersSearch || "";
    state.projectsPage = Number(replacement.dataset.projectsPage) || 1;
    state.projectsSearch = replacement.dataset.projectsSearch || "";
    selectTab(activeTab);
  }

  function setImagePreview(dialog, kind, url) {
    const preview = dialog.querySelector(`[data-image-preview="${kind}"]`);
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
    delete preview.dataset.objectUrl;
    preview.src = url || "";
    preview.hidden = !url;
  }

  function renderRewardRows(container, rewards) {
    container.replaceChildren();
    const entries = rewards.length ? rewards : [{}];
    entries.forEach((reward, index) => {
      const card = document.createElement("article");
      card.className = "admin-reward-row";
      const heading = document.createElement("header");
      const title = document.createElement("h4");
      title.textContent = `Уровень награды ${index + 1}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.dataset.removeReward = "";
      remove.textContent = "Удалить уровень";
      heading.append(title, remove);

      const fields = document.createElement("div");
      fields.className = "admin-reward-fields";
      const addField = (labelText, name, type, value, required = true) => {
        const label = document.createElement("label");
        label.textContent = labelText;
        const input = document.createElement(type === "textarea" ? "textarea" : "input");
        input.dataset.rewardField = name;
        input.required = required;
        if (type === "textarea") {
          input.rows = 3;
          input.value = value || "";
        } else {
          input.type = type;
          input.value = value ?? "";
          if (type === "number") {
            input.min = "1";
            input.max = "100000000";
            input.step = "1";
          }
        }
        label.append(input);
        fields.append(label);
      };

      addField("Сумма, ₽", "amount", "number", reward.amount);
      addField("Название награды", "title", "text", reward.title);
      addField("Описание", "description", "textarea", reward.description);
      addField("Срок доставки", "estimated_delivery", "text", reward.estimated_delivery);
      card.append(heading, fields);
      container.append(card);
    });
  }

  function openEditor(entity, record) {
    const dialog = document.querySelector(`[data-admin-dialog="${entity}"]`);
    const form = dialog.querySelector(`[data-admin-edit="${entity}"]`);
    form.reset();

    if (entity === "user") {
      form.action = `/admin/users/${record.id}/edit`;
      form.elements.displayName.value = record.display_name;
      form.elements.email.value = record.email;
      form.elements.role.value = record.role;
      form.elements.password.value = "";
    } else {
      form.action = `/admin/projects/${record.id}/edit`;
      form.elements.currentSlug.value = record.slug;
      form.elements.title.value = record.title;
      form.elements.slug.value = record.slug;
      form.elements.subtitle.value = record.subtitle;
      form.elements.categoryId.value = record.category_id;
      form.elements.ownerId.value = record.owner_id || "";
      form.elements.platform.value = record.platform;
      form.elements.excerpt.value = record.excerpt;
      form.elements.description.value = record.description;
      form.elements.imageUrl.value = record.image_url;
      form.elements.heroImageUrl.value = record.hero_image_url;
      const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
      form.querySelector('[data-project-metric="goal_amount"]').textContent = money.format(record.goal_amount);
      form.querySelector('[data-project-metric="pledged_amount"]').textContent = money.format(record.pledged_amount);
      form.querySelector('[data-project-metric="backers_count"]').textContent = new Intl.NumberFormat("ru-RU").format(record.backers_count);
      form.elements.daysLeft.value = record.days_left;
      form.elements.status.value = record.status;
      form.elements.featured.checked = Boolean(record.featured);
      renderRewardRows(form.querySelector("[data-reward-list]"), record.rewards);
      setImagePreview(dialog, "cover", record.image_url);
      setImagePreview(dialog, "hero", record.hero_image_url);
    }

    dialog.showModal();
  }

  document.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-admin-tab]");
    if (tab) {
      selectTab(tab.dataset.adminTab, true);
      return;
    }

    const userButton = event.target.closest("[data-edit-user]");
    const projectButton = event.target.closest("[data-edit-project]");
    if (userButton || projectButton) {
      const button = userButton || projectButton;
      const entity = userButton ? "user" : "project";
      try {
        openEditor(entity, JSON.parse(button.dataset[entity === "user" ? "editUser" : "editProject"]));
      } catch {
        showFeedback("Не удалось открыть карточку для редактирования.", true);
      }
      return;
    }

    const closeButton = event.target.closest("[data-close-dialog]");
    if (closeButton) closeButton.closest("dialog").close();

    const addReward = event.target.closest("[data-add-reward]");
    if (addReward) {
      const list = addReward.closest("form").querySelector("[data-reward-list]");
      if (list.children.length >= 20) {
        showFeedback("Можно добавить не более 20 уровней наград.", true);
        return;
      }
      renderRewardRows(list, [...list.querySelectorAll(".admin-reward-row")].map((row) => ({
        amount: row.querySelector('[data-reward-field="amount"]').value,
        title: row.querySelector('[data-reward-field="title"]').value,
        description: row.querySelector('[data-reward-field="description"]').value,
        estimated_delivery: row.querySelector('[data-reward-field="estimated_delivery"]').value,
      })).concat([{}]));
    }

    const removeReward = event.target.closest("[data-remove-reward]");
    if (removeReward) {
      const list = removeReward.closest("[data-reward-list]");
      if (list.children.length <= 1) {
        showFeedback("У проекта должен остаться хотя бы один уровень награды.", true);
        return;
      }
      removeReward.closest(".admin-reward-row").remove();
      list.querySelectorAll(".admin-reward-row h4").forEach((heading, index) => {
        heading.textContent = `Уровень награды ${index + 1}`;
      });
    }

    const clearSearch = event.target.closest("[data-clear-search]");
    if (clearSearch) {
      const key = clearSearch.dataset.clearSearch;
      state[`${key}Search`] = "";
      state[`${key}Page`] = 1;
      refreshContent().then(() => showFeedback("Поиск сброшен.")).catch((error) => showFeedback(error.message, true));
    }

    const pageButton = event.target.closest("[data-admin-page]");
    if (pageButton && !pageButton.disabled) {
      const key = pageButton.dataset.adminPage;
      state[`${key}Page`] = Number(pageButton.dataset.page);
      refreshContent().catch((error) => showFeedback(error.message, true));
    }
  });

  document.addEventListener("change", (event) => {
    const input = event.target.closest("[data-image-upload]");
    if (!input || !input.files?.[0]) return;
    const dialog = input.closest("dialog");
    const kind = input.dataset.imageUpload;
    const preview = dialog.querySelector(`[data-image-preview="${kind}"]`);
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
    const objectUrl = URL.createObjectURL(input.files[0]);
    preview.dataset.objectUrl = objectUrl;
    preview.src = objectUrl;
    preview.hidden = false;
  });

  document.addEventListener("keydown", (event) => {
    const tab = event.target.closest("[data-admin-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...document.querySelectorAll("[data-admin-tab]")];
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
        : (tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    selectTab(tabs[nextIndex].dataset.adminTab, true);
  });

  document.addEventListener("submit", async (event) => {
    const searchForm = event.target.closest("[data-admin-search]");
    if (searchForm) {
      event.preventDefault();
      const key = searchForm.dataset.adminSearch;
      state[`${key}Search`] = searchForm.elements.query.value.trim();
      state[`${key}Page`] = 1;
      showFeedback("");
      refreshContent().catch((error) => showFeedback(error.message, true));
      return;
    }

    const form = event.target.closest("[data-admin-form], [data-admin-edit]");
    if (!form) return;
    event.preventDefault();

    if (form.matches('[action$="/delete"]') && !window.confirm("Удалить запись? Это действие нельзя отменить.")) return;

    const submitButton = form.querySelector('button[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    showFeedback("");
    try {
      const isProjectEdit = form.matches('[data-admin-edit="project"]');
      if (isProjectEdit) {
        const rewards = [...form.querySelectorAll(".admin-reward-row")].map((row) => ({
          amount: row.querySelector('[data-reward-field="amount"]').value,
          title: row.querySelector('[data-reward-field="title"]').value,
          description: row.querySelector('[data-reward-field="description"]').value,
          estimated_delivery: row.querySelector('[data-reward-field="estimated_delivery"]').value,
        }));
        form.elements.rewards.value = JSON.stringify(rewards);
      }
      const formData = new FormData(form);
      if (isProjectEdit) {
        form.querySelectorAll('input[type="file"]').forEach((input) => {
          if (!input.files?.[0]?.size) formData.delete(input.name);
        });
      }
      const response = await fetch(form.action, {
        method: "POST",
        headers: isProjectEdit
          ? { Accept: "application/json" }
          : { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", Accept: "application/json" },
        body: isProjectEdit ? formData : new URLSearchParams(formData),
      });
      let result = {};
      try {
        result = await response.json();
      } catch {
        throw new Error("Сервер вернул неожиданный ответ.");
      }
      if (!response.ok) throw new Error(result.error || "Не удалось сохранить изменения.");

      const dialog = form.closest("dialog");
      if (dialog) dialog.close();
      await refreshContent();
      showFeedback("Изменения сохранены.");
    } catch (error) {
      showFeedback(error.message || "Не удалось связаться с сервером.", true);
    } finally {
      if (submitButton?.isConnected) submitButton.disabled = false;
    }
  });
}
