import { useCallback, useRef } from "react";
import { FORM_SIGNAL_HEADER, formSignalValue } from "@shared/form-spam";

/**
 * Two quiet signs of an automated submission: how long the form was open, and whether a field no person can see was
 * filled. The result travels in a header beside the unchanged request, says nothing about the visitor, and can only flag
 * the request for staff. The field is clipped out of view and out of the tab order, screen readers and browser autofill.
 */
export function useFormSignals() {
  const openedAt = useRef(Date.now());
  const extra = useRef<HTMLInputElement>(null);
  const field = (
    <div aria-hidden="true" className="absolute h-px w-px overflow-hidden" style={{ left: "-9999px", top: "auto" }}>
      <input ref={extra} type="text" name="lb_extra" tabIndex={-1} autoComplete="off" style={{ width: 44, height: 44, fontSize: 16 }} defaultValue="" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" />
    </div>
  );
  const headers = useCallback((): Record<string, string> => ({
    [FORM_SIGNAL_HEADER]: formSignalValue(openedAt.current, extra.current?.value),
  }), []);
  return { field, headers };
}
