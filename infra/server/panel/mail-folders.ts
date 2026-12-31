/** 048/FR-008: the folders of an account. The page reads this file too. */
export const folders = ['inbox', 'sent', 'archive', 'spam', 'trash'] as const;
export type Folder = (typeof folders)[number];
