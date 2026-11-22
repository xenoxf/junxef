import { useEffect, useState } from "react";
import { listComponents, type ComponentSummary } from "../api/client";
import { useAppStore } from "../../store/useAppStore";

interface Props {
  onPick: (name: string) => void;
}

export function ComponentPalette({ onPick }: Props) {
  const [components, setComponents] = useState<ComponentSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  const authChecked = useAppStore((state) => state.authChecked);

  useEffect(() => {
    if (!authChecked) return;
    let active = true;
    listComponents()
      .then((items) => {
        if (active) setComponents(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [authChecked]);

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
      {error && <div className="palette-error">{error}</div>}
    </div>
  );
}
