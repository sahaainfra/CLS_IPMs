import {say,texts} from "../../../shared/words/say.js";
import {personalText} from "../ui/personalLabels.js";
export const words = (language) => (key) => {
  const name = key==="record" ? "record|button" : key==="day" ? "day|count" : key;
  return texts.has(name) ? say(language, name) : personalText(language)(name);
};
