import { ReactNode,useEffect,useState } from "react";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export interface QueryLike {
  isLoading?: boolean;
  isPending?: boolean;
  isError?: boolean;
  error?: unknown;
  data?: unknown;
  dataUpdatedAt?:number;
  isFetching?:boolean;
  refetch?: () => unknown;
}

interface DataStateProps {
  query: QueryLike;
  children: ReactNode;
  emptyMessage?: string;
  emptyTitle?: string;
  emptyAction?: ReactNode;
  errorTitle?: string;
  errorMessage?: string;
  loadingFallback?: ReactNode;
  isEmpty?: (data: unknown) => boolean;
  testId?: string;
  source?:string;
  scope?:string;
  timeoutMs?:number;
}

function defaultIsEmpty(data: unknown): boolean {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (Array.isArray(d.data)) return (d.data as unknown[]).length === 0;
    if (typeof d.total === "number") return d.total === 0;
  }
  return false;
}

export function DataState({
  query,
  children,
  emptyMessage = "There's nothing to show here yet.",
  emptyTitle = "No results",
  emptyAction,
  errorTitle = "Failed to load data",
  errorMessage,
  loadingFallback,
  isEmpty = defaultIsEmpty,
  testId,source="CRM",scope="Current authorized view",timeoutMs=10000,
}: DataStateProps) {
  const loading = query.isLoading ?? query.isPending ?? false;
  const [timedOut,setTimedOut]=useState(false);
  useEffect(()=>{setTimedOut(false);if(!loading)return;const timer=setTimeout(()=>setTimedOut(true),timeoutMs);return()=>clearTimeout(timer)},[loading,timeoutMs]);
  const meta=<p className="text-xs text-muted-foreground" title={`${source}: ${scope}`}>{query.dataUpdatedAt?`Updated ${new Date(query.dataUpdatedAt).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/New_York"})} ET`:"Not loaded yet"}</p>;
  if(loading&&timedOut)return <Alert variant="destructive" data-testid={testId?`${testId}-timeout`:"datastate-timeout"}><AlertTitle>Taking longer than expected</AlertTitle><AlertDescription><p>Nothing has arrived after {Math.round(timeoutMs/1000)} seconds. That does not mean there is nothing here.</p>{meta}{query.refetch&&<Button variant="outline" onClick={()=>query.refetch?.()}>Try again</Button>}</AlertDescription></Alert>;


  if (loading) {
    return (
      <div role="status" aria-live="polite" data-testid={testId ? `${testId}-loading` : "datastate-loading"}><span className="sr-only">Loading {source}</span>{meta}
        {loadingFallback ?? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-32 w-full" />
          </div>
        )}
      </div>
    );
  }

  if (query.isError) {
    const msg =
      errorMessage ||
      "Check your connection, then try again. If it keeps failing, your access may have changed.";
    return (
      <Alert variant="destructive" data-testid={testId ? `${testId}-error` : "datastate-error"} className="my-4">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>{errorTitle}</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <span>{msg}</span>{meta}
          {query.refetch && (
            <Button
              onClick={() => query.refetch?.()}
              variant="outline"
              size="sm"
              className="gap-2 w-fit"
              data-testid={testId ? `${testId}-retry` : "datastate-retry"}
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
          )}
        </AlertDescription>
      </Alert>
    );
  }

  if (isEmpty(query.data)) {
    return (
      <div
        role="status" aria-live="polite" className="flex flex-col items-center justify-center text-center py-10 px-4 gap-3"
        data-testid={testId ? `${testId}-empty` : "datastate-empty"}
      >
        <Inbox className="w-10 h-10 text-muted-foreground/40" />
        <div>
          <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
          <p className="text-sm text-muted-foreground mt-1 max-w-sm">{emptyMessage}</p>
        </div>
        {!!query.dataUpdatedAt&&meta}{emptyAction}
      </div>
    );
  }

  return <>{query.isFetching&&<p role="status" className="text-sm">Refreshing. This is the last version that loaded.</p>}{query.dataUpdatedAt&&Date.now()-query.dataUpdatedAt>300000?<div role="status" className="text-sm">Previously loaded information{meta}</div>:null}{children}</>;
}

export default DataState;

/** Shared provenance/status line for legacy panels retaining their own content renderer. */
export function ReadStatus({query,source,scope}:{query:QueryLike;source:string;scope:string}){
 return <>{query.isError&&query.data!=null&&<p role="status">Previously loaded {source.toLowerCase()} snapshot exists. Current information is unavailable.</p>}<DataState query={query} source={source} scope={scope} isEmpty={()=>false}><p role="status" className="text-xs text-muted-foreground"><span title={`${source}: ${scope}`}>{query.dataUpdatedAt?`Updated ${new Date(query.dataUpdatedAt).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/New_York"})} ET`:"Not loaded yet"}</span></p></DataState></>;
}
