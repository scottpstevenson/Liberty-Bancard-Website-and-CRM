import {savedViewColumns,normalizeViewLayout} from "@shared/crm-records-contracts";
import {SavedViewSharing} from "@/components/crm/SavedViewSharing";
import { useState,useEffect,useRef } from "react";
import { savedView } from "@shared/liberty-saved-view";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Bookmark, X, Save, Pencil, Copy, Pin } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { SavedFilter } from "@shared/schema";

interface SavedFilterBarProps {
  entityType: string;
  currentFilters: Record<string, unknown>;
  onApplyFilter: (filters: Record<string, unknown>) => void;
}

type WorkspaceView=SavedFilter&{version:number;pinned:boolean;editable:boolean;archivedAt:string|null;layout:{version:1;columns:string[];sorts:{field:string;direction:'asc'|'desc'}[];viewType:'table'|'board'}};
export default function SavedFilterBar({ entityType, currentFilters, onApplyFilter }: SavedFilterBarProps) {
  const { toast } = useToast();
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [filterName, setFilterName] = useState("");
  const [archived,setArchived]=useState(false);
  const [editing,setEditing]=useState<WorkspaceView|null>(null);
  const [viewName,setViewName]=useState('');
  const [columns,setColumns]=useState('');
  const [sortField,setSortField]=useState('');
  const [sortDirection,setSortDirection]=useState<'asc'|'desc'>('asc');
  const [viewType,setViewType]=useState<'table'|'board'>('table');
  const [activeFilterId, setActiveFilterId] = useState<number | null>(null);

  const { data: savedFilters,isError,refetch } = useQuery<WorkspaceView[]>({
    queryKey: ["/api/saved-filters", { entityType,archived }],
    queryFn: async () => {
      const res = await fetch(`/api/records/views?entityType=${entityType}&archived=${archived}`, { credentials: "include" });
      if (!res.ok) throw new Error("Saved views unavailable");
      return res.json();
    },
  });

  const createFilterMutation = useMutation({
    mutationFn: async (data: { name: string; entityType: string; filters: Record<string, unknown> }) => {
      const res = await apiRequest("POST", "/api/saved-filters", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-filters"] });
      setSaveDialogOpen(false);
      setFilterName("");
      toast({ title: "Filter saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to save filter", description: err.message, variant: "destructive" });
    },
  });

  const duplicateView=useMutation({mutationFn:(filter:WorkspaceView)=>apiRequest('POST',`/api/records/views/${filter.id}/duplicate`,{name:(filter.name+' copy').slice(0,90),commandId:crypto.randomUUID()}),onSuccess:()=>{void queryClient.invalidateQueries({queryKey:['/api/saved-filters']});},onError:(e:Error)=>toast({title:'View not duplicated',description:e.message,variant:'destructive'})});
  const editView=useMutation({mutationFn:async({filter,updates}:{filter:WorkspaceView;updates:Record<string,unknown>})=>apiRequest('PATCH',`/api/records/views/${filter.id}`,{...updates,expectedVersion:filter.version,commandId:crypto.randomUUID()}),
    onSuccess:()=>{setEditing(null);void queryClient.invalidateQueries({queryKey:['/api/saved-filters']});},
    onError:(e:Error)=>toast({title:'View not updated',description:e.message,variant:'destructive'})});
  const deleteFilterMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/saved-filters/${id}`);
    },
    onSuccess: (_data, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-filters"] });
      if (activeFilterId === deletedId) {
        setActiveFilterId(null);
      }
      toast({ title: "View archived" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to delete filter", description: err.message, variant: "destructive" });
    },
  });

  const hasActiveFilters = Object.values(currentFilters).some(v => v !== "" && v !== "all" && v !== undefined && v !== null);

  const handleSave = () => {
    if (!filterName.trim()) return;
    createFilterMutation.mutate({
      name: filterName.trim(),
      entityType,
      filters: currentFilters,
    });
  };

  const appliedView=useRef<string|null>(null);
  const handleApply = (filter: WorkspaceView) => {
    if(filter.entityType!==entityType||!savedView.safeParse(filter).success){
      toast({title:"This saved view uses an older format. Save a new view.",variant:"destructive"});return;
    }
    setActiveFilterId(filter.id);
    onApplyFilter(filter.filters as Record<string, unknown>);
    const url=new URL(window.location.href);url.searchParams.set('savedView',String(filter.id));window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    const presentation=normalizeViewLayout(entityType,filter.layout);
    if(presentation.needsReview)toast({title:'Saved preferences need review',description:'Obsolete columns or sorts were ignored. The saved filters still apply.'});
    window.dispatchEvent(new CustomEvent('crm:saved-view-layout',{detail:{entityType,layout:presentation.layout}}));
  };

  useEffect(()=>{
    if(archived||!savedFilters)return;
    const raw=new URLSearchParams(window.location.search).get('savedView');if(!raw||!/^\d+$/.test(raw))return;
    const key=entityType+':'+raw;if(appliedView.current===key)return;appliedView.current=key;
    const view=savedFilters.find(v=>v.id===Number(raw));
    if(view)handleApply(view);else toast({title:'Saved view unavailable',description:'Your current filters remain in place.'});
  },[savedFilters,archived,entityType]);
  const handleClearActive = () => {
    setActiveFilterId(null);
    onApplyFilter({});
    const url=new URL(window.location.href);url.searchParams.delete('savedView');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  };

  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="saved-filter-bar">
      {isError&&<button type="button" className="text-sm underline" onClick={()=>refetch()}>Saved views unavailable · Retry</button>}
      {!!savedFilters?.length&&<Bookmark className="w-4 h-4 text-muted-foreground shrink-0" />}

      {savedFilters && savedFilters.length > 0 && (
        savedFilters.map((filter) => (
          <div key={filter.id} className="flex items-center gap-0.5" data-testid={`saved-filter-${filter.id}`}>
            <Badge
              variant={activeFilterId === filter.id ? "default" : "outline"}
              className="cursor-pointer gap-1"
              role="button" tabIndex={0}
              onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();handleApply(filter)}}}
              onClick={() => handleApply(filter)}
              data-testid={`button-apply-filter-${filter.id}`}
            >
              {filter.pinned?'★ ':''}{filter.name}{!filter.editable?' · Shared':''}
            </Badge>
            {!archived&&<Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Duplicate ${filter.name}`} disabled={duplicateView.isPending} onClick={()=>duplicateView.mutate(filter)}><Copy className="h-3 w-3"/></Button>}
            {filter.editable&&<><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit view ${filter.name}`} onClick={()=>{setEditing(filter);setViewName(filter.name);setColumns(normalizeViewLayout(entityType,filter.layout).layout.columns.join(', '));setSortField(normalizeViewLayout(entityType,filter.layout).layout.sorts[0]?.field??'');setSortDirection(normalizeViewLayout(entityType,filter.layout).layout.sorts[0]?.direction??'asc');setViewType(normalizeViewLayout(entityType,filter.layout).layout.viewType);}}><Pencil className="h-3 w-3"/></Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`${filter.pinned?'Unpin':'Pin'} ${filter.name}`} disabled={editView.isPending} onClick={()=>editView.mutate({filter,updates:{pinned:!filter.pinned}})}><Pin className="h-3 w-3"/></Button>
            {archived?<Button variant="outline" size="sm" disabled={editView.isPending} onClick={()=>editView.mutate({filter,updates:{archived:false}})}>Restore</Button>:<Button
              variant="ghost"
              size="icon"
              className="h-5 w-5"
              onClick={(e) => { e.stopPropagation(); deleteFilterMutation.mutate(filter.id); }}
              aria-label={`Archive view ${filter.name}`}
              data-testid={`button-delete-filter-${filter.id}`}
            >
              <X className="h-3 w-3" />
            </Button>}</>}
          </div>
        ))
      )}

      <Button variant="ghost" size="sm" onClick={()=>setArchived(v=>!v)}>{archived?'Active views':'Archived views'}</Button>
      <Dialog open={!!editing} onOpenChange={open=>{if(!open)setEditing(null);}}><DialogContent><DialogHeader><DialogTitle>Edit saved view</DialogTitle></DialogHeader>
      <label className="text-sm">View name<Input value={viewName} onChange={e=>setViewName(e.target.value)} maxLength={90}/></label>
      <fieldset className="grid grid-cols-2 gap-2"><legend className="text-sm mb-2">Saved column preferences</legend>{Object.entries(savedViewColumns[entityType]??{}).map(([key,label])=><label key={key} className="text-sm flex gap-2 items-center"><input type="checkbox" checked={columns.split(',').map(v=>v.trim()).includes(key)} onChange={e=>{const chosen=columns.split(',').map(v=>v.trim()).filter(Boolean).filter(v=>v!==key);if(e.target.checked)chosen.push(key);setColumns(chosen.join(', '));}}/>{label}</label>)}</fieldset>
      <label className="text-sm">Saved sort preference<select className="block w-full border rounded p-2" value={sortField} onChange={e=>setSortField(e.target.value)}><option value="">Workspace default</option>{Object.entries(savedViewColumns[entityType]??{}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="text-sm">Direction<select className="block w-full border rounded p-2" value={sortDirection} onChange={e=>setSortDirection(e.target.value as 'asc'|'desc')}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      <label className="text-sm">View type<select className="block w-full border rounded p-2" value={viewType} onChange={e=>setViewType(e.target.value as 'table'|'board')}><option value="table">Table</option><option value="board">Board</option></select></label>
      <p className="text-xs text-muted-foreground">Saved preferences travel with this view. Use Reset to return to workspace defaults.</p>
      <Button disabled={!viewName.trim()||editView.isPending} onClick={()=>editing&&editView.mutate({filter:editing,updates:{name:viewName.trim(),layout:{version:1,columns:columns.split(',').map(v=>v.trim()).filter(Boolean),sorts:sortField.trim()?[{field:sortField.trim(),direction:sortDirection}]:[],viewType}}})}>Save view</Button>
      {editing&&!editing.archivedAt&&<SavedViewSharing viewId={editing.id}/>}
      </DialogContent></Dialog>
      {activeFilterId && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleClearActive}
          data-testid="button-clear-filter"
        >
          Reset
        </Button>
      )}

      {hasActiveFilters && (
        <Button
          variant="outline"
          size="sm"
          className="gap-1"
          onClick={() => setSaveDialogOpen(true)}
          data-testid="button-save-filter"
        >
          <Save className="w-3 h-3" />
          Save Filter
        </Button>
      )}

      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent data-testid="dialog-save-filter">
          <DialogHeader>
            <DialogTitle>Save Current Filter</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <Input
              placeholder="Filter name..."
              value={filterName}
              onChange={(e) => setFilterName(e.target.value)}
              data-testid="input-filter-name"
              onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSaveDialogOpen(false)} data-testid="button-cancel-save-filter">
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={!filterName.trim() || createFilterMutation.isPending}
                data-testid="button-confirm-save-filter"
              >
                {createFilterMutation.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
