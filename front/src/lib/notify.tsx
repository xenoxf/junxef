import { ToastAction } from "../components/ui/Toaster";
import { toast } from "../hooks/use-toast";

interface NotifyErrorOptions {
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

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

export function notifyInfo(title: string, description?: string): void {
  toast({ title, description });
}
