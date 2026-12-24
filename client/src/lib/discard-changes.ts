/** Asks before typed text is thrown away. Nothing typed means nothing to ask. */
export const mayDiscard = (dirty: boolean): boolean => !dirty || window.confirm("Discard your unsaved changes?");
