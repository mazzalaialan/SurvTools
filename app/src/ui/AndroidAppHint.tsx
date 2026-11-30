import { useTranslation } from 'react-i18next';
import { Download, Smartphone } from 'lucide-react';
import { isAndroidBrowser } from '@/core/platform';
import { apkUrl } from '@/core/about';
import { useSettings } from '@/core/settings/settings';

/**
 * En el navegador de un teléfono Android, recomendar la app para Android (APK): graba el recorrido con la pantalla apagada o la app en
 * segundo plano, y el navegador no (pedido del dueño, 2026-11-30). No aparece en la APK, en iPhone ni en la computadora.
 *
 * - `card`: tarjeta del Inicio, con «Ahora no» (se recuerda en Ajustes y no vuelve a aparecer).
 * - `line`: una línea en la pantalla de recorridos, donde importa (siempre, mientras sea el navegador de un Android).
 */
export function AndroidAppHint({ variant = 'card' }: { variant?: 'card' | 'line' }) {
  const { t } = useTranslation();
  const done = useSettings((s) => s.settings.androidAppHintDone);
  const update = useSettings((s) => s.update);
  if (!isAndroidBrowser()) return null;
  const href = apkUrl(__APP_VERSION__);
  if (variant === 'line')
    return (
      <p className="hint android-app-line" data-testid="android-app-line">
        <Smartphone size={16} aria-hidden /> {t('androidApp.line')}{' '}
        <a href={href} data-testid="android-app-line-link">
          {t('androidApp.get')}
        </a>
      </p>
    );
  if (done) return null;
  return (
    <section className="card stack" aria-labelledby="android-app-title" data-testid="android-app-card">
      <h2 id="android-app-title" className="section-title" style={{ margin: 0 }}>
        <Smartphone size={18} aria-hidden /> {t('androidApp.title')}
      </h2>
      <p style={{ margin: 0 }}>{t('androidApp.text')}</p>
      <p className="hint" style={{ margin: 0 }}>{t('androidApp.install')}</p>
      <div className="row-end" style={{ flexWrap: 'wrap', gap: 'var(--sp-2)' }}>
        <button className="btn" type="button" onClick={() => void update({ androidAppHintDone: true })} data-testid="android-app-dismiss">
          {t('androidApp.later')}
        </button>
        <a className="btn btn-primary" href={href} data-testid="android-app-get">
          <Download size={18} aria-hidden /> {t('androidApp.get')}
        </a>
      </div>
    </section>
  );
}
