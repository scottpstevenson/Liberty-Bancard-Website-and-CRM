import { useEffect, useRef, useState } from "react";
import { discoveryOptions } from "@shared/discovery-source";
import { getStoredUTMParams } from "@/lib/utm";

// The answer lives only on this mounted form, never in visitor storage or ad tags.
export function useDiscoverySource() {
  const answer = useRef<HTMLSelectElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const refresh = () => {
      const visit = getStoredUTMParams();
      setVisible(!visit.utmSource && !visit.gclidPresent && !visit.msclkidPresent);
    };
    refresh();
    window.addEventListener("lb:consent-changed", refresh);
    return () => window.removeEventListener("lb:consent-changed", refresh);
  }, []);
  const field = visible ? (
    <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>How did you hear about us? (optional)</span>
      <select ref={answer} defaultValue="" autoComplete="off" className="public-form-field block min-h-12 w-full rounded-md border bg-background p-2 text-base text-foreground">
        <option value="">Select a source</option>
        {discoveryOptions.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
  ) : null;
  return { field, answer };
}
