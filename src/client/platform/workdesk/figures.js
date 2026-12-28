import { isValidElement } from "react";

// Tables show words on the left and figures on the right. A table that gets its
// columns as data asks here which of them hold figures; a table written out by
// hand puts the class "num" on the heading and on the cell.

/** The words of a node that may carry markup. */
export function plainWords(node) {
  if (node == null || typeof node === "boolean") return "";
  if (Array.isArray(node)) return node.map(plainWords).join("");
  return isValidElement(node)
    ? plainWords(/** @type {any} */ (node.props).children)
    : String(node);
}

const amount =
  /^[-−+(]*\s*(?:₹|Rs\.?)?\s*[-−+]?(\d[\d,]*(?:\.\d+)?)\s*(%|(?:\/\s?)?[^\d\s—·/]{1,12}(?:\s?\/\s?[^\d\s]{1,10})?)?\)?$/u;
const month = /^(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)/i;

// A second line under the figure, such as the budget share, stays out of it.
function firstLine(node) {
  if (Array.isArray(node)) return node.map(firstLine).join("");
  if (!isValidElement(node)) return plainWords(node);
  return node.type === "small"
    ? ""
    : firstLine(/** @type {any} */ (node.props).children);
}

/** A quantity, an amount or a share. A code, a year or a date is not a figure. */
export function isFigure(node) {
  if (typeof node === "number") return true;
  const found = firstLine(node).trim().match(amount);
  if (!found) return false;
  const [whole, digits, unit = ""] = found;
  if (month.test(unit)) return false;
  return !(/^\d{4,}$/.test(digits) && !unit && !/[₹(+−-]/.test(whole));
}

/** Which columns of these rows hold figures, as a list of booleans. */
export function figureColumns(rows) {
  const columns = [];
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  for (let i = 0; i < width; i++) {
    const filled = rows
      .map((cells) => cells[i])
      .filter((cell) => !/^[—–-]?$/.test(firstLine(cell).trim()));
    columns.push(
      filled.length > 0 &&
        filled.filter(isFigure).length >= filled.length * 0.7,
    );
  }
  return columns;
}

/** The class of a heading or cell in a column. */
export const num = (figure) => (figure ? "num" : undefined);
