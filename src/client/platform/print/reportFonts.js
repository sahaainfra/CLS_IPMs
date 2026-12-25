/// <reference types="vite/client" />
import latin from "@fontsource/noto-sans-telugu/files/noto-sans-telugu-latin-400-normal.woff?url";
import bold from "@fontsource/noto-sans-telugu/files/noto-sans-telugu-latin-700-normal.woff?url";
import telugu from "./fonts/telugu.ttf?url";
import hindi from "./fonts/devanagari.ttf?url";
export async function reportFonts() {
  return Promise.all(
    [latin, telugu, hindi, bold].map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw Error("Font unavailable");
      return response.arrayBuffer();
    }),
  );
}
