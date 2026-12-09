import { useTranslation } from 'react-i18next';
import type { MedicalProfile, WeightEntry } from '@/core/model/types';
import { ageAt, COMP_AGE, estimateComposition, type BodySex } from './bodyComp';

/**
 * Composición corporal estimada (balanza, etapa 3): con la última pesada que trajo impedancia, la altura, la edad y el sexo de la ficha
 * propia. Fórmula de Sun y otros (2003), ver bodyComp.ts. Aparece solo si hay alguna pesada con impedancia; si falta un dato, dice cuál.
 */
export function CompositionCard({ list, me, heightCm, onSex }: { list: WeightEntry[]; me: MedicalProfile | undefined; heightCm: number | null; onSex: (sex: BodySex) => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const withImp = list.filter((e) => e.impedance != null);
  const last = withImp.at(-1);
  if (!last) return null;
  const nf = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const sex = me?.sex ?? null;
  const age = me?.birthDate ? ageAt(me.birthDate, last.day) : null;
  const comp = sex && heightCm && age !== null ? estimateComposition({ kg: last.kg, cm: heightCm, ohm: last.impedance!, sex, age }) : null;
  // Las pesadas con impedancia de antes, para ver hacia dónde va (la última arriba, hasta 5).
  const history = sex && heightCm && me?.birthDate
    ? withImp.slice(-6, -1).reverse().map((e) => ({ e, c: estimateComposition({ kg: e.kg, cm: heightCm, ohm: e.impedance!, sex, age: ageAt(me.birthDate!, e.day) }) })).filter((x) => x.c)
    : [];
  const day = (d: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'numeric', year: '2-digit', timeZone: 'UTC' }).format(Date.parse(d));

  return (
    <section className="card stack" data-testid="composition-card">
      <h2 className="section-title" style={{ margin: 0 }}>{t('bodyComp.title')}</h2>
      {!me ? (
        <p className="hint" style={{ margin: 0 }}>{t('bodyComp.needProfile')}</p>
      ) : !sex ? (
        <div className="stack">
          <p className="hint" style={{ margin: 0 }}>{t('bodyComp.needSex')}</p>
          <div className="row wrap">
            <button className="btn" type="button" onClick={() => void onSex('m')} data-testid="composition-sex-m">{t('bodyComp.male')}</button>
            <button className="btn" type="button" onClick={() => void onSex('f')}>{t('bodyComp.female')}</button>
          </div>
        </div>
      ) : !heightCm ? (
        <p className="hint" style={{ margin: 0 }}>{t('bodyComp.needHeight')}</p>
      ) : age === null ? (
        <p className="hint" style={{ margin: 0 }}>{t('bodyComp.needBirth')}</p>
      ) : !comp ? (
        <p className="hint" style={{ margin: 0 }}>{age < COMP_AGE[0] || age > COMP_AGE[1] ? t('bodyComp.age', { from: COMP_AGE[0], to: COMP_AGE[1] }) : t('bodyComp.odd')}</p>
      ) : (
        <>
          <dl className="track-stats" data-testid="composition-values">
            <div>
              <dt>{t('bodyComp.fat')}</dt>
              <dd>{nf.format(comp.fatPct)} % ({nf.format(comp.fatKg)} kg)</dd>
            </div>
            <div>
              <dt>{t('bodyComp.ffm')}</dt>
              <dd>{nf.format(comp.ffmKg)} kg</dd>
            </div>
          </dl>
          <p className="hint" style={{ margin: 0 }}>{t('bodyComp.from', { day: day(last.day), kg: nf.format(last.kg), ohm: last.impedance })}</p>
          {history.length > 0 && (
            <p className="hint" style={{ margin: 0 }}>
              {t('bodyComp.before')} {history.map(({ e, c }) => `${day(e.day)}: ${nf.format(c!.fatPct)} %`).join(' · ')}
            </p>
          )}
        </>
      )}
      <p className="hint" style={{ margin: 0 }}>{t('bodyComp.note')}</p>
    </section>
  );
}
