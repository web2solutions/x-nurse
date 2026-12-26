/** Where the page finds the reduced atlas and its pictures (decision 0051). */
let folder = '/anatomia/';

/** An application that does not live at the root of its host says where, once, as it starts. */
export const serveAtlasFrom = (base: string): void => { folder = `${base}anatomia/`; };

export const atlasFile = (name: string): string => `${folder}${name}`;
