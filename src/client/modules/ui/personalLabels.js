import {say,texts} from "../../../shared/words/say.js";
import {hrText} from "../hr/home/labels.js";
export const personalText = (language) => (key) =>
  texts.has(key) ? say(language, key) : hrText(language)(key);
