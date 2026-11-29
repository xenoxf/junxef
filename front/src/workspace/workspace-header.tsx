import type { RunStatus } from "../store/useAppStore";

interface WorkspaceHeaderProps {
  status: RunStatus;
  running: boolean;
}

export function WorkspaceHeader({ status, running }: WorkspaceHeaderProps) {
  

  return (
    <header className="workspace-header">
     
    </header>
  );
}
