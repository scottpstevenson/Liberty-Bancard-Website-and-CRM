import { plural } from "@shared/crm-format";
import type { Agent } from "@shared/schema";
import type { AccountUser } from "@/components/crm/UserOperationsActions";

export type PersonAccount = AccountUser & { authProvider: string | null; emailVerified: string | null; totpEnabled: boolean | null; createdAt: string | null; lastActiveAt: string | null; accountState: "active" | "deactivated" };
export type PersonAgent = Omit<Agent, "createdAt" | "updatedAt" | "hireDate"> & { createdAt: string | null; updatedAt: string | null; hireDate: string | null };
/** One person: their login, their commission profile, or both. Managers never receive the login half. */
export type Person = { key: string; name: string; email: string | null; state: "active" | "off" | "pending" | "archived"; isTest: boolean; hasLogin: boolean; account: PersonAccount | null; agent: PersonAgent | null };
export type TwoFactorSummary = { staff: number; without: number; people: string[] };
export type PeopleResponse = { items: Person[]; total: number; twoFactor: TwoFactorSummary | null };

export function formatCurrency(value: string | number | null | undefined): string {
  const num = parseFloat(String(value || "0"));
  if (isNaN(num)) return "$0";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num);
}

export function roleBadgeLabel(role: string): string {
  switch (role) {
    case "sales_rep": case "agent": return "Sales rep";
    case "manager": return "Manager";
    case "iso_agent": return "ISO agent";
    default: return role;
  }
}

export const STATE_LABEL: Record<Person["state"], string> = { active: "Active", off: "Login off", pending: "Pending", archived: "Archived" };
/** A profile is active, waiting to start, or archived. Archived is stored as "inactive". */
export const statusLabel = (status: string | null | undefined) => status === "active" || !status ? "Active" : status === "pending" ? "Pending" : "Archived";
export const agentName = (agent: { firstName: string; lastName: string }) => `${agent.firstName} ${agent.lastName}`.trim();
const LOGIN_ISSUES: Record<string, string> = {
  unbound: "No login linked",
  wrong_role: "Linked login isn’t a sales rep",
  login_conflict: "Linked login needs review",
  user_missing: "Linked login no longer exists",
  no_quota: "No quota set",
  no_territory: "No territory set",
};
export const issueLabel = (reason: string) => LOGIN_ISSUES[reason] ?? reason.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());

export function sinceText(value: string | null): string {
  if (!value) return "Not recorded";
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${plural(hours, "hour")} ago` : `${plural(Math.floor(hours / 24), "day")} ago`;
}
