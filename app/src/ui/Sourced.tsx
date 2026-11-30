import { useTranslation } from 'react-i18next';
import { Collapsible } from '@/ui/Collapsible';
import type { Confidence, FireSource, Item } from '@/modules/fire/fire';

/**
 * Textos con respaldo (Fuego, trampas): la confianza de cada uno (oficial, manual técnico, sin confirmar) y la lista de fuentes al pie,
 * con licencia y fecha de consulta.
 */
export function ConfChip({ c }: { c: Confidence }) {
  const { t } = useTranslation();
  return (
    <span className={`fire-conf fire-conf-${c}`} data-testid="fire-conf">
      {t(`fire.conf.${c}`)}
    </span>
  );
}

export function Items({ items, testId }: { items: Item[]; testId?: string }) {
  return (
    <ul className="fire-items" data-testid={testId}>
      {items.map((i, n) => (
        <li key={n}>
          {i.text} <ConfChip c={i.conf} />
        </li>
      ))}
    </ul>
  );
}

/** Las fuentes usadas en la pantalla (sin repetir), al pie. */
export function SourcesList({ sources, ids }: { sources: FireSource[]; ids: string[] }) {
  const { t } = useTranslation();
  const list = sources.filter((s) => ids.includes(s.id));
  if (!list.length) return null;
  return (
    <Collapsible id="fire-sources" title={t('fire.sources')} testId="fire-sources">
      <ul className="hint fire-sources">
        {list.map((s) => (
          <li key={s.id}>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.name}
              </a>
            ) : (
              s.name
            )}
            . {s.license}. {t('fire.consulted', { date: s.date })}
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}

export const srcOf = (items: { src: string[] }[]) => [...new Set(items.flatMap((i) => i.src))];
