export type Report = {
  queue: string | null; message?: string; sender?: string; recipient?: string;
  state: string; status: string | null; reporting: string | null; remote: string | null; smtp: string | null;
};
export function reports(raw: string, original: string): Report[];
