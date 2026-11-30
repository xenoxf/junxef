import { useEffect, useState } from "react";
import { componentService } from "../../services/componentService";
import type { ComponentSummary } from "../../types/conversation";
import { notifyError } from "../../lib/notify";
import { toErrorMessage } from "../../services/handleErrorService";
import { useAppStore } from "../../store/useAppStore";
import styles from "../../styles/ComponentPalette.module.css";

interface ComponentPaletteProps {
  onPick: (name: string) => void;
}

export function ComponentPalette({ onPick }: ComponentPaletteProps) {
  const [components, setComponents] = useState<ComponentSummary[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const authChecked = useAppStore((state) => state.authChecked);

  useEffect(() => {
    if (!authChecked) return;
    let active = true;
    componentService.list()
      .then((items) => { if (active) setComponents(items); })
      .catch((cause: unknown) => {
        if (active) {
          notifyError("No se pudieron cargar los componentes", {
            description: toErrorMessage(cause),
            onRetry: () => setReloadKey((key) => key + 1),
          });
        }
      });
    return () => { active = false; };
  }, [authChecked, reloadKey]);

  return (
    <div className={styles.palette}>
      <div className={styles.title}>Componentes reutilizables</div>
      <div className={styles.items}>
        {components.map((component) => (
          <button
            key={component.name}
            title={`Partes: ${component.parts.join(", ")}`}
            onClick={() => onPick(component.name)}
          >
            {component.title}
          </button>
        ))}
      </div>
    </div>
  );
}
