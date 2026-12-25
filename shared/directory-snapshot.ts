export type DirectoryFreshness = {
  state:"current"|"stale"|"never_built"|"incomplete"|"failed";
  savedAt:string|null; ageMs:number|null; definitionCurrent:boolean;
  lastAttemptAt:string|null; lastFailureAt:string|null; failureCode:string|null;
};
