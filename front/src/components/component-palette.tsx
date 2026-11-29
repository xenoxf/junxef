import { useEffect, useState } from "react";
import { listComponents, type ComponentSummary } from "../api/client";
import { notifyError } from "../lib/notify";
import { useAppStore } from "../store/useAppStore";

interface Props {
  onPick: (name: string) => void;
}

export function ComponentPalette({ onPick }: Props) {
  const [components, setComponents] = useState<ComponentSummary[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  const authChecked = useAppStore((state) => state.authChecked);

  useEffect(() => {
    if (!authChecked) return;
    let active = true;
    listComponents()
      .then((items) => {
        if (active) setComponents(items);
      })
      .catch((cause: unknown) => {
        if (active) {
          notifyError("No se pudieron cargar los componentes", {
            description: cause instanceof Error ? cause.message : String(cause),
            onRetry: () => setReloadKey((key) => key + 1),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [authChecked, reloadKey]);

  return (
    <div className="palette">
      <div className="palette-title">Componentes reutilizables</div>
      <div className="palette-items">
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
