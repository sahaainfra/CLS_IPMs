// The check at the door. Only the first 64 KB of a model file are read, and only
// as text: what a designer wrote in it is data, never a link or a command.
import { wrongFile } from "../../../shared/bim.js";
import { check } from "../eng/validators.js";
export const headBytes = 64 * 1024;
// The parameters of one line of the header. A quote inside a text is doubled.
function parameters(text, name) {
  const start = new RegExp("(?:^|[;\\s])" + name + "\\s*\\(").exec(text);
  if (!start) return null;
  const found = [];
  let depth = 1,
    value = null;
  for (let i = start.index + start[0].length; i < text.length; i++) {
    const c = text[i];
    if (value !== null) {
      if (c !== "'") value += c;
      else if (text[i + 1] === "'") {
        value += c;
        i++;
      } else {
        found.at(-1).push(value);
        value = null;
      }
    } else if (c === "'") {
      if (!found.length) found.push([]);
      value = "";
    } else if (c === "(") depth++;
    else if (c === ")") {
      if (!--depth) return found;
    } else if (c === "," && depth === 1) {
      if (!found.length) found.push([]);
      found.push([]);
    }
  }
  return null;
}
// Letters outside ASCII are written as \X2\0C35\X0\ in these files.
const readable = (text) =>
  text
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, hex) =>
      hex.replace(/.{4}/g, (h) => String.fromCharCode(parseInt(h, 16))),
    )
    .replace(/[\p{C}]/gu, " ")
    .trim()
    .slice(0, 120);
export function readHeader(bytes) {
  const text = bytes.subarray(0, headBytes).toString("latin1");
  check(/^ISO-10303-21\s*;/.test(text), 422, wrongFile);
  const schema = parameters(text, "FILE_SCHEMA")?.[0]?.[0];
  check(/^IFC\d[A-Z0-9_]{0,20}$/i.test(schema ?? ""), 422, wrongFile);
  // Name, time, author, organisation, preprocessor, software, authorisation.
  const software = parameters(text, "FILE_NAME")?.[5]?.[0];
  return { schema: schema.toUpperCase(), software: readable(software ?? "") || null };
}
