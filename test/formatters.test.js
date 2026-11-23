const test = require("node:test");
const assert = require("node:assert/strict");
const { formatMoney, formatNumber, slugify } = require("../src/utils/formatters");

test("slugify converts Russian titles to stable URL slugs", () => {
  assert.equal(slugify("Мой удивительный мир"), "moy-udivitelnyy-mir");
});

test("slugify removes duplicate separators", () => {
  assert.equal(slugify("ASTRA: Echoes & Stars"), "astra-echoes-stars");
});

test("formatters return localized values", () => {
  assert.match(formatMoney(1430000), /1\s?430\s?000/);
  assert.match(formatNumber(2841), /2\s?841/);
});
