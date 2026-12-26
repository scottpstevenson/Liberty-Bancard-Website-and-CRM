import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import { sinceText } from "./person";

type UserSessionRecord = { id: string; ip: string | null; userAgent: string | null; createdAt: string | null; lastActiveAt: string | null };

function parseUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg/.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "another device";
  return `${browser} on ${device}`;
}

export function SessionsPanel({ userId, currentUserId }: { userId: string; currentUserId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ["/api/admin/users", userId, "sessions"];
  const { data: sessions, isLoading, isError, refetch } = useQuery<UserSessionRecord[]>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", `/api/admin/users/${userId}/sessions`)).json(),
  });
  const signOut = useMutation({
    mutationFn: async (sessionId: string | null) => { await apiRequest("DELETE", sessionId ? `/api/admin/sessions/${sessionId}` : `/api/admin/users/${userId}/sessions`); },
    onSuccess: (_result, sessionId) => {
      void queryClient.invalidateQueries({ queryKey });
      toast({ title: sessionId ? "Signed out of that device" : "Signed out of every device" });
    },
    onError: (error: Error) => toast({ title: "Not signed out", description: requestProblem(error, "Check your connection, then try again."), variant: "destructive" }),
  });
  if (isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading devices…</p>;
  if (isError) return <p role="alert" className="text-sm">The device list could not be loaded. <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button></p>;
  if (!sessions?.length) return <p className="text-sm text-muted-foreground">Not signed in on any device</p>;
  const own = userId === currentUserId;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Signed in on {plural(sessions.length, "device")}</span>
        {!own && <Button variant="outline" size="sm" onClick={() => signOut.mutate(null)} disabled={signOut.isPending} data-testid={`button-revoke-all-sessions-${userId}`}>Sign out of every device</Button>}
      </div>
      <ul className="divide-y rounded-md border bg-card">
        {sessions.map(s => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid={`row-session-${s.id}`}>
            <span><span className="font-medium">{parseUserAgent(s.userAgent)}</span> <span className="text-muted-foreground">Last used {sinceText(s.lastActiveAt).toLowerCase()}, signed in {sinceText(s.createdAt).toLowerCase()}{s.ip && `, from ${s.ip}`}</span></span>
            {!own && <Button variant="ghost" size="sm" onClick={() => signOut.mutate(s.id)} disabled={signOut.isPending} data-testid={`button-revoke-session-${s.id}`}>Sign out</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
