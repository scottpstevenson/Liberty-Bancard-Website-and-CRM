import type {DirectoryFreshness} from "@shared/directory-snapshot";

export function DirectoryFreshnessNotice({freshness}:{freshness?:DirectoryFreshness}) {
  if (!freshness) return null;
  if (freshness.state==="failed") return <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm">
    Inventory refresh failed{freshness.lastFailureAt?" at "+new Date(freshness.lastFailureAt).toLocaleString():""}.
    {freshness.savedAt?" The previous complete inventory is shown.":" No complete inventory is available."}
    {" Automatic refresh is held until an administrator refreshes successfully."}
  </p>;
  if (freshness.state==="incomplete") return <p role="status" className="rounded-md border p-3 text-sm">Some saved inventory is missing. Refresh to rebuild the complete set.</p>;
  if (freshness.state==="stale") return <p role="status" className="rounded-md border p-3 text-sm">Saved inventory needs a refresh. Evidence or matching rules may have changed.</p>;
  return null;
}
