import type { RunStatus } from "../store/useAppStore";

interface WorkspaceHeaderProps {
  status: RunStatus;
  running: boolean;
}

export function WorkspaceHeader({ status, running }: WorkspaceHeaderProps) {
  const label = running
    ? "Creando escena…"
    : status === "done"
      ? "Lección lista"
      : "Listo para empezar";

  return (
    <header className="workspace-header">
      <span className={running ? "status-pill is-running" : "status-pill"}>
        <span className="status-dot" aria-hidden="true" />
        {label}
      </span>
    </header>
  );
}
