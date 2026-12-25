// Reports whose module checks a download itself. The module gives its reader
// here when it loads, because the core cannot import a module that needs it.
const readers = new Map();
export const ownReport = (module, read) => readers.set(module, read);
export const readOwned = (module, ...asked) => readers.get(module)(...asked);
