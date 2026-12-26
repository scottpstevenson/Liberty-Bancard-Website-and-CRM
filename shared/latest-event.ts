/** One note, call, meeting or message as the contact summary lists it. */
export type LatestEvent = {
  id: string;
  kind: "note" | "call" | "meeting" | "text" | "email" | "message";
  /** "you", a colleague's name, "them" for the contact, or null when nobody was recorded. */
  who: string | null;
  text: string | null;
  outcome?: string | null;
  at: string;
};
