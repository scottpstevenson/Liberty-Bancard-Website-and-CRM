import { toast as baseToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { ToastAction } from "@/components/ui/toast";

export interface ToastErrorOptions {
  title?: string;
  retry?: () => void;
  retryLabel?: string;
}

export function toastError(err: unknown, opts: ToastErrorOptions = {}): void {
  const description = humanErrorMessage(err, "Try again. If it keeps happening, contact support.");
  const retry = opts.retry;
  baseToast({
    title: opts.title || "Something went wrong",
    description,
    variant: "destructive",
    action: retry ? (
      <ToastAction
        altText={opts.retryLabel || "Try again"}
        onClick={() => retry()}
        data-testid="toast-action-retry"
      >
        {opts.retryLabel || "Try again"}
      </ToastAction>
    ) : undefined,
  });
}
