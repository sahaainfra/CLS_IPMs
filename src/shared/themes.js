import {say,languages} from "./words/say.js";
const names=key=>Object.fromEntries(languages.map(lang=>[lang,say(lang,key)]));
export const themeNames={blue:names("Light blue"),teal:names("Teal"),violet:names("Violet")};
export const themes = Object.keys(themeNames);
export const defaultTheme = themes[0];
