import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { agentName } from "./person";
import { requestProblem } from "@/lib/request-problem";

/** Connects a commission profile to a login. The server checks the pair first and shows what would change. */
export function LinkLoginDialog({ agent: bindAgent, onClose }: { agent: { id: number; firstName: string; lastName: string }; onClose: () => void }) {
  const { toast } = useToast();
  const [loginQuery,setLoginQuery]=useState("");
  const loginOptions=useQuery<{items:{id:string;name:string;email:string}[];more:boolean}>({
    queryKey:["/api/agent-login-options?q="+encodeURIComponent(loginQuery)],staleTime:0,retry:false,gcTime:0
  });
  const [bindUserId, setBindUserId] = useState("");
  const [bindPreview, setBindPreview] = useState<Record<string, unknown> | null>(null);
  const [binding, setBinding] = useState(false);
  async function bindLogin(previewOnly: boolean) {
    if (binding) return;
    setBinding(true);
    try {
      const response = await apiRequest("POST", `/api/agents/${bindAgent.id}/bind-user`, { userId: bindUserId, previewOnly, ...(previewOnly ? {} : { review: bindPreview?.review }) });
      if (previewOnly) { setBindPreview(await response.json()); return; }
      toast({ title: `Login linked to ${agentName(bindAgent)}` });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents/readiness"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents/readiness?view=setup"] });
      onClose();
    } catch (error) { setBindPreview({ valid: false, message: requestProblem(error, "The login was not linked. Check your connection, then try again.") }); }
    finally { setBinding(false); }
  }
  return <Dialog open onOpenChange={(open) => { if (!open) { onClose(); } }}>
  <DialogContent data-testid="dialog-bind-user">
    <DialogHeader><DialogTitle>Link a login to {agentName(bindAgent)}</DialogTitle><DialogDescription>The login decides which records this agent sees.</DialogDescription></DialogHeader>
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium">Search active sales rep logins
          <Input value={loginQuery} maxLength={100} onChange={e=>{setLoginQuery(e.target.value);setBindPreview(null);setBindUserId("")}}
            placeholder="Search by name or email" className="mt-1"/>
        </label>
        <label className="mt-3 grid gap-1 text-sm">Login
          <select data-testid="input-bind-user-id" className="min-w-0 h-11 rounded-md border px-2 bg-card" value={bindUserId}
            onChange={e=>{setBindUserId(e.target.value);setBindPreview(null)}}>
            <option value="">{loginOptions.isLoading?"Loading…":"Select a rep"}</option>
            {loginOptions.data?.items.map(x=><option key={x.id} value={x.id}>{x.name} · {x.email}</option>)}
          </select>
        </label>
        {loginOptions.isError?<Button variant="outline" onClick={()=>loginOptions.refetch()}>Retry login search</Button>:
         loginOptions.data?.more?<p className="text-sm">Showing the first 25 results. Narrow the search to find more.</p>:
         loginOptions.data&&!loginOptions.data.items.length?<p className="text-sm">No active rep found. An admin can invite a rep from Settings, under People.</p>:null}
      </div>
      {bindPreview && (
        <div className="rounded-lg border p-3 text-sm space-y-1 bg-muted/30" data-testid="bind-preview-result">
          {(bindPreview as any).valid ? (
            <>
              <div><strong>{(bindPreview as any).userEmail}</strong> can be linked to <strong>{(bindPreview as any).agentName}</strong>.</div>
              {(bindPreview as any).currentUserId && (
                <div className="text-muted-foreground text-xs">This replaces the login linked now.</div>
              )}
            </>
          ) : (
            <div className="text-destructive">{(bindPreview as any).message}</div>
          )}
        </div>
      )}
    </div>
    <DialogFooter className="crm-dialog-footer gap-2">
      <Button type="button" variant="outline" onClick={() => onClose()}>Cancel</Button>
      {bindPreview?.valid && bindPreview.userId === bindUserId && bindPreview.agentId === bindAgent.id
        ? <Button disabled={binding} data-testid="button-confirm-bind" onClick={() => void bindLogin(false)}>{binding ? "Linking…" : "Link login"}</Button>
        : <Button disabled={!bindUserId || binding} data-testid="button-preview-bind" onClick={() => void bindLogin(true)}>{binding ? "Checking…" : "Check"}</Button>}
    </DialogFooter>
  </DialogContent>
</Dialog>;
}
