interface Props<T extends string> {
  label: string;
  value: T;
  /** `name`: nombre completo para el lector de pantalla y el cartel al dejar el dedo, cuando `label` es un rótulo corto. */
  options: { value: T; label: string; name?: string }[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, value, options, onChange }: Props<T>) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} aria-label={o.name} title={o.name}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
