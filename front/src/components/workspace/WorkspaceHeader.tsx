import type { RunStatus } from "../../types/app";
import styles from "../../styles/WorkspaceHeader.module.css";

interface WorkspaceHeaderProps {
  status: RunStatus;
  running: boolean;
}

/** Reserved slot for lesson status; kept deliberately quiet. */
export function WorkspaceHeader({ status: _status, running: _running }: WorkspaceHeaderProps) {
  return <header className={styles.header} />;
}
