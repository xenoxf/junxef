import { ToastAction } from "../components/ui/toaster";
import { toast } from "../hooks/use-toast";

interface NotifyErrorOptions {
  description?: string;
  /** Adds a "Reintentar" action to the toast when the operation can be retried. */
  onRetry?: () => void;
  retryLabel?: string;
}

/** Every user-facing failure goes through the same shadcn toast primitive. */
export function notifyError(title: string, options: NotifyErrorOptions = {}): void {
  const { description, onRetry, retryLabel = "Reintentar" } = options;
  toast({
    variant: "destructive",
    title,
    description,
    action: onRetry ? (
      <ToastAction altText={retryLabel} onClick={onRetry}>
        {retryLabel}
      </ToastAction>
    ) : undefined,
  });
}

export function notifySuccess(title: string, description?: string): void {
  toast({ variant: "success", title, description });
}

/** Non-fatal notices (e.g. audio falling back to browser speech). */
export function notifyInfo(title: string, description?: string): void {
  toast({ title, description });
}
