(() => {
  const editor = document.querySelector("[data-studio-rewards]");
  if (!editor) return;

  const limit = Number(editor.dataset.rewardLimit);
  const list = editor.querySelector("[data-reward-list]");
  const template = editor.querySelector("[data-reward-template]");
  const add = editor.querySelector("[data-reward-add]");
  const count = editor.querySelector("[data-reward-count]");
  const status = editor.querySelector("[data-reward-status]");
  const errorSummary = editor.closest("form").querySelector("[data-form-errors]");

  const errorLinks = (row) => errorSummary?.querySelectorAll(`a[href^="#reward-${row.dataset.rewardIndex}-"]`) || [];

  function updateRows() {
    const rows = Array.from(list.children);
    list.hidden = rows.length === 0;
    add.disabled = rows.length >= limit;
    count.textContent = `Свои награды: ${rows.length} из ${limit}`;

    rows.forEach((row, position) => {
      const number = position + 1;
      row.querySelector("[data-reward-number]").textContent = number;
      const remove = row.querySelector("[data-reward-remove]");
      remove.setAttribute("aria-label", `Удалить награду ${number}`);
      remove.hidden = false;
      for (const link of errorLinks(row)) {
        const message = document.getElementById(`${link.hash.slice(1)}-error`);
        if (message) link.textContent = `Награда ${number}: ${message.textContent}`;
      }
    });
  }

  add.addEventListener("click", () => {
    const usedIndices = new Set(Array.from(list.children, (row) => Number(row.dataset.rewardIndex)));
    const index = Array.from({ length: limit }, (_, i) => i).find((i) => !usedIndices.has(i));
    if (index === undefined) return;

    const row = template.content.firstElementChild.cloneNode(true);
    for (const element of [row, ...row.querySelectorAll("*")]) {
      for (const { name, value } of element.attributes) {
        if (value.includes("__index__")) element.setAttribute(name, value.replaceAll("__index__", index));
      }
    }
    list.append(row);
    updateRows();
    row.querySelector("input").focus();
    status.textContent = `Добавлена награда ${list.children.length}.`;
  });

  list.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-reward-remove]");
    if (!remove) return;

    const row = remove.closest("[data-reward-index]");
    const number = row.querySelector("[data-reward-number]").textContent;
    const neighbor = row.nextElementSibling || row.previousElementSibling;
    for (const link of errorLinks(row)) link.closest("li").remove();
    if (errorSummary && !errorSummary.querySelector("li")) errorSummary.remove();
    row.remove();
    updateRows();
    (neighbor?.querySelector("[data-reward-remove]") || add).focus();
    status.textContent = `Награда ${number} удалена.`;
  });

  updateRows();
  editor.querySelector("[data-reward-controls]").hidden = false;
})();
