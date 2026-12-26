import {say,texts} from "../words/say.js";
export const registrationText = (language,fallback) => key => {
 const name=key==="Open" ? "Open|button" : key==="Loading" ? "Loading|page" : key;
 return texts.has(name) ? say(language,name) : fallback?.(key) ?? key;
};
