import type { RunStatus } from "../store/useAppStore";

interface WorkspaceHeaderProps {
  title: string;
  status: RunStatus;
  running: boolean;
}

export function WorkspaceHeader({ title, status, running }: WorkspaceHeaderProps) {
  const label = running
    ? "Creando escena…"
    : status === "done"
      ? "Lección lista"
      : "Listo para empezar";

  return (
    <header className="workspace-header">
      <h1>{title}</h1>
      <span className={running ? "status-pill is-running" : "status-pill"}>
        <span className="status-dot" aria-hidden="true" />
        {label}
      </span>
    </header>
  );
}
