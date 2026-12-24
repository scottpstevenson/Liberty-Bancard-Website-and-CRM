import {publishSavedViewLayout,useSavedViewLayout} from "@/hooks/use-saved-view-layout";
import {useCrmActorIdentity} from "@/hooks/use-crm-query";
import {useSearch} from "wouter";
import {defaultSavedLayout,requiredViewColumns,viewSortFields} from "@shared/saved-view-presentation";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
  const actor=useCrmActorIdentity(),search=useSearch(),currentLayout=useSavedViewLayout(entityType);
  const currentActor=useRef(actor);currentActor.current=actor;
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
  useEffect(()=>{setEditing(null);setSaveDialogOpen(false);setFilterName("");setActiveFilterId(null);},[actor]);


  const { data: savedFilters,isError,refetch } = useQuery<WorkspaceView[]>({
    queryKey: ["/api/saved-filters", { entityType,archived }],
    queryFn: async () => {
      const res = await fetch(`/api/records/views?entityType=${entityType}&archived=${archived}`, { credentials: "include" });
      if (!res.ok) throw new Error("Saved views unavailable");
      return res.json();
    },
  });

  const createFilterMutation = useMutation({
    onMutate:()=>actor,
    mutationFn: async (data: { name: string; entityType: string; filters: Record<string, unknown>;layout:typeof currentLayout;commandId:string }) => {
      const res=await apiRequest('POST','/api/records/views',data);return res.json();
    },
    onSuccess: (created,data,submitted) => {
      if(submitted!==currentActor.current)return;
      handleApply({...data,id:created.id});
      queryClient.invalidateQueries({ queryKey: ["/api/saved-filters"] });
      setSaveDialogOpen(false);
      setFilterName("");creationIntent.current={fingerprint:"",commandId:crypto.randomUUID()};
      toast({ title: "Filter saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to save filter", description: err.message, variant: "destructive" });
    },
  });

  const duplicateView=useMutation({onMutate:()=>actor,mutationFn:(filter:WorkspaceView)=>apiRequest('POST',`/api/records/views/${filter.id}/duplicate`,{name:(filter.name+' copy').slice(0,90),commandId:crypto.randomUUID()}),onSuccess:(_result,_variables,submitted)=>{if(submitted!==currentActor.current)return;void queryClient.invalidateQueries({queryKey:['/api/saved-filters']});},onError:(e:Error)=>toast({title:'View not duplicated',description:e.message,variant:'destructive'})});
  const editView=useMutation({onMutate:()=>actor,mutationFn:async({filter,updates}:{filter:WorkspaceView;updates:Record<string,unknown>})=>apiRequest('PATCH',`/api/records/views/${filter.id}`,{...updates,expectedVersion:filter.version,commandId:crypto.randomUUID()}),
    onSuccess:(_data,variables,submitted)=>{if(submitted!==currentActor.current)return;if(variables.filter.id===activeFilterId&&variables.updates.layout)publishSavedViewLayout(entityType,actor,variables.updates.layout);setEditing(null);void queryClient.invalidateQueries({queryKey:['/api/saved-filters']});},
    onError:(e:Error)=>toast({title:'View not updated',description:e.message,variant:'destructive'})});
  const deleteFilterMutation = useMutation({
    onMutate:()=>actor,
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/saved-filters/${id}`);
    },
    onSuccess: (_data, deletedId,submitted) => {
      if(submitted!==currentActor.current)return;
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

  const creationIntent=useRef({fingerprint:"",commandId:crypto.randomUUID()});
  const handleSave = () => {
    if (!filterName.trim()) return;
    const data={name:filterName.trim(),entityType,filters:currentFilters,layout:{...currentLayout,
      viewType:(entityType==='deal'&&currentFilters.viewMode==='kanban'?'board':'table') as 'board'|'table'}};
    const fingerprint=JSON.stringify(data);if(creationIntent.current.fingerprint!==fingerprint)creationIntent.current={fingerprint,commandId:crypto.randomUUID()};
    createFilterMutation.mutate({...data,commandId:creationIntent.current.commandId});
  };

  const appliedView=useRef<string|null>(null),layoutScope=useRef<string|null>(null);
  const handleApply = (filter: {id:number;entityType:string;filters:unknown;layout:unknown}) => {
    if(filter.entityType!==entityType||!savedView.safeParse(filter).success){
      toast({title:"This saved view uses an older format. Save a new view.",variant:"destructive"});return;
    }
    appliedView.current=actor+':'+entityType+':'+filter.id;
    setActiveFilterId(filter.id);
    onApplyFilter(filter.filters as Record<string, unknown>);
    const url=new URL(window.location.href);url.searchParams.set('savedView',String(filter.id));window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    const presentation=normalizeViewLayout(entityType,filter.layout);
    if(presentation.needsReview)toast({title:'Saved preferences need review',description:'Obsolete columns or sorts were ignored. The saved filters still apply.'});
    publishSavedViewLayout(entityType,actor,presentation.layout);
  };

  useEffect(()=>{
    if(archived||!savedFilters)return;
    const scope=actor+':'+entityType,scopeChanged=layoutScope.current!==scope;layoutScope.current=scope;
    const raw=new URLSearchParams(search).get('savedView');
    if(!raw){setActiveFilterId(null);appliedView.current=null;if(scopeChanged)publishSavedViewLayout(entityType,actor,{...defaultSavedLayout,viewType:entityType==='deal'&&!(window.matchMedia?.('(max-width:767px)').matches)?'board':'table'});return;}
    if(!/^\d+$/.test(raw))return;
    const key=scope+':'+raw;if(appliedView.current===key)return;appliedView.current=key;
    const view=savedFilters.find(v=>v.id===Number(raw));
    if(view)handleApply(view);else{setActiveFilterId(null);publishSavedViewLayout(entityType,actor,defaultSavedLayout);toast({title:'Saved view unavailable',description:'Your current filters remain in place.'});}
  },[savedFilters,archived,entityType,actor,search]);
  const handleClearActive = () => {
    setActiveFilterId(null);appliedView.current=null;
    publishSavedViewLayout(entityType,actor,{...defaultSavedLayout,viewType:entityType==='deal'&&!(window.matchMedia?.('(max-width:767px)').matches)?'board':'table'});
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
            {filter.editable&&<><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit view ${filter.name}`} onClick={()=>{setEditing(filter);setViewName(filter.name);setColumns([...new Set([...(normalizeViewLayout(entityType,filter.layout).layout.columns.length?normalizeViewLayout(entityType,filter.layout).layout.columns:Object.keys(savedViewColumns[entityType]??{})),...(requiredViewColumns[entityType]??[])])].join(', '));setSortField(normalizeViewLayout(entityType,filter.layout).layout.sorts[0]?.field??'');setSortDirection(normalizeViewLayout(entityType,filter.layout).layout.sorts[0]?.direction??'asc');setViewType(normalizeViewLayout(entityType,filter.layout).layout.viewType);}}><Pencil className="h-3 w-3"/></Button>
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
      <Dialog open={!!editing} onOpenChange={open=>{if(!open)setEditing(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Edit saved view</DialogTitle><DialogDescription>Choose visible columns, arrange their order and set a sort for the loaded records.</DialogDescription></DialogHeader>
      <label className="text-sm">View name<Input value={viewName} onChange={e=>setViewName(e.target.value)} maxLength={90}/></label>
      <fieldset className="grid grid-cols-2 gap-2"><legend className="text-sm mb-2">Saved column preferences</legend>{Object.entries(savedViewColumns[entityType]??{}).map(([key,label])=><label key={key} className="text-sm flex gap-2 items-center"><input type="checkbox" disabled={requiredViewColumns[entityType]?.includes(key)} checked={requiredViewColumns[entityType]?.includes(key)||columns.split(',').map(v=>v.trim()).includes(key)} onChange={e=>{const chosen=columns.split(',').map(v=>v.trim()).filter(Boolean).filter(v=>v!==key);if(e.target.checked)chosen.push(key);setColumns(chosen.join(', '));}}/>{label}{requiredViewColumns[entityType]?.includes(key)?' (always shown)':''}</label>)}</fieldset>
      <ol className="space-y-1" aria-label="Column order">{columns.split(',').map(v=>v.trim()).filter(Boolean).map((key,index,list)=><li key={key} className="flex items-center justify-between gap-2 text-sm"><span>{savedViewColumns[entityType]?.[key]??key}</span><span><Button variant="ghost" size="sm" disabled={index===0} aria-label={`Move ${savedViewColumns[entityType]?.[key]??key} earlier`} onClick={()=>{const next=[...list];[next[index-1],next[index]]=[next[index],next[index-1]];setColumns(next.join(', '));}}>↑</Button><Button variant="ghost" size="sm" disabled={index===list.length-1} aria-label={`Move ${savedViewColumns[entityType]?.[key]??key} later`} onClick={()=>{const next=[...list];[next[index],next[index+1]]=[next[index+1],next[index]];setColumns(next.join(', '));}}>↓</Button></span></li>)}</ol>
      <label className="text-sm">Saved sort preference<select className="block w-full border rounded p-2" value={sortField} onChange={e=>setSortField(e.target.value)}><option value="">Workspace default</option>{Object.entries(savedViewColumns[entityType]??{}).filter(([key])=>viewSortFields[entityType]?.includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="text-sm">Direction<select className="block w-full border rounded p-2" value={sortDirection} onChange={e=>setSortDirection(e.target.value as 'asc'|'desc')}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      <label className="text-sm">View type<select className="block w-full border rounded p-2" value={viewType} onChange={e=>setViewType(e.target.value as 'table'|'board')}><option value="table">Table</option>{entityType==='deal'&&<option value="board">Board</option>}</select></label>
      <p className="text-xs text-muted-foreground">Selection, identity and action controls remain available. {(entityType==="contact"||entityType==="deal")?"Saved sorts cover every matching page.":"Saved sorts apply to loaded rows only."}</p>
      <Button disabled={!viewName.trim()||editView.isPending} onClick={()=>editing&&editView.mutate({filter:editing,updates:{name:viewName.trim(),layout:{version:1,columns:columns.split(',').map(v=>v.trim()).filter(Boolean),sorts:sortField.trim()?[{field:sortField.trim(),direction:sortDirection}]:[],viewType}}})}>Save view</Button>
      {editing&&!editing.archivedAt&&<SavedViewSharing viewId={editing.id}/>}
      </DialogContent></Dialog>
      {!!currentLayout.sorts.length&&<p role="status" className="basis-full text-xs text-muted-foreground" data-testid="saved-sort-scope">Saved sort: {currentLayout.sorts.map(s=>`${savedViewColumns[entityType]?.[s.field]??s.field} (${s.direction==='asc'?'ascending':'descending'})`).join(', ')}. {(entityType==="contact"||entityType==="deal")?"Sorting covers all filtered pages.":"Sorting applies to the currently loaded rows only, within the current filters. Other pages are not included."}{entityType==='deal'&&currentLayout.viewType==='board'?' Board ordering applies within each stage.':''}</p>}
      {(activeFilterId||currentLayout.columns.length>0||currentLayout.sorts.length>0) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleClearActive}
          data-testid="button-clear-filter"
        >
          Reset
        </Button>
      )}

      {(hasActiveFilters||currentLayout.columns.length>0||currentLayout.sorts.length>0) && (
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
            <DialogTitle>Save current view</DialogTitle><DialogDescription>Save the current filters, columns, order and sorting as a personal view.</DialogDescription>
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
