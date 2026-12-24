import type {NativeMessageWork} from './native-mailbox-work';
export const SCOTT_GMAIL_ADDRESS = "scott@libertybancard.com";
export const SCOTT_GMAIL_PATH = "/api/inbox/scott-gmail";
export const GMAIL_MESSAGE_ID = /^[A-Za-z0-9_-]{1,128}$/;

export type ScottGmailSummary = {
  id: string;
  context?:NativeMessageWork|null;
  from: string;
  subject: string;
  receivedAt: string | null;
  unread: boolean;
  snippet: string;
};

export type ScottGmailPage = {
  items: ScottGmailSummary[];
  nextPage: string | null;
  lastSyncAt?: string | null;
};

export type ScottGmailMessage = ScottGmailSummary & {
  body: string;
  clipped: boolean;
  attachments: string[];
  replyTo: string | null;
  gmailUrl: string;
};

export const SCOTT_GMAIL_URL = "https://mail.google.com/mail/?authuser=" + encodeURIComponent(SCOTT_GMAIL_ADDRESS);
