interface ErrorNoticeProps {
  message: string;
  onRetry: () => void;
}

export function ErrorNotice({ message, onRetry }: ErrorNoticeProps) {
  return (
    <div className="space-error" role="alert" aria-live="polite">
      <span>{message}</span>
      <button type="button" onClick={onRetry}>Reintentar</button>
    </div>
  );
}
