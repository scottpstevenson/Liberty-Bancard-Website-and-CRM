import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

const WHO = { admin: "administrators", manager: "managers", agent: "sales reps" } as const;
type Role = keyof typeof WHO;

/** Mounts a page only for the roles its server routes accept. Anyone else is told who can open it, because trying again would never work. */
export function RoleGate({ roles, page, children }: { roles: readonly Role[]; page: string; children: ReactNode }) {
  const { user } = useAuth();
  if (roles.includes(user?.role as Role)) return <>{children}</>;
  return (
    <div role="status" className="rounded-lg border bg-card p-6 text-sm" data-testid="page-role-denied">
      <p className="font-medium">Only {roles.map((role) => WHO[role]).join(" and ")} can open {page}</p>
      <p className="mt-1 text-muted-foreground">Ask {roles.includes("manager") ? "your manager" : "an administrator"} if you need something from it.</p>
    </div>
  );
}
