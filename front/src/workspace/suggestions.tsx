import { GlobeIcon, ImageIcon, PencilIcon } from "../ui/icons";

interface SuggestionsProps {
  onPick: (prompt: string) => void;
}

const SUGGESTIONS = [
  { icon: ImageIcon, label: "Crear una imagen o esquema", prompt: "Crea una imagen que explique " },
  { icon: PencilIcon, label: "Escribe o edita", prompt: "Explícame y escribe sobre " },
  { icon: GlobeIcon, label: "Busca en la web", prompt: "Busca en la web sobre " },
];

export function Suggestions({ onPick }: SuggestionsProps) {
  return (
    <div className="suggestions" aria-label="Sugerencias">
      {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
        <button type="button" className="suggestion" key={label} onClick={() => onPick(prompt)}>
          <Icon size={16} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
