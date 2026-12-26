import type { Request } from "express";

/** True when someone from Liberty or a partner opens a merchant's public link while signed in. Their visit is a check, not the merchant's. */
export const isInternalViewer = (req: Request): boolean =>
  ["admin", "manager", "agent", "partner", "affiliate"].includes(String((req.user as { role?: string } | undefined)?.role));
