export interface MattNote { before: string; heading: string; text: string }
export const mattNotes: Record<string, MattNote | undefined>;
export const mattNoteDetails: string;
export function splitForNote(html: string, note: Pick<MattNote, "before">): [string, string] | null;
