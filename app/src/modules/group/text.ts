import type { TFunction } from 'i18next';
import { i18n } from '@/core/i18n/i18n';
import { MsgType, QuickCode, type Body } from './wire';

export const GROUP_PATH = '/first-aid/group';

export const QUICK_KEY: Record<number, string> = {
  [QuickCode.ok]: 'ok',
  [QuickCode.stopHere]: 'stopHere',
  [QuickCode.needHelp]: 'needHelp',
  [QuickCode.comingBack]: 'comingBack',
  [QuickCode.calledEmergency]: 'calledEmergency',
  [QuickCode.calledHealth]: 'calledHealth',
  [QuickCode.calledFire]: 'calledFire',
  [QuickCode.impact]: 'impact',
};

/** El nombre de un país en el idioma de la app («ES» → «España»); el código si el navegador no sabe. */
export function countryName(code: string, language: string): string {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** El texto de un mensaje para la lista y la notificación. */
export function messageText(t: TFunction, b: Body): string {
  if (b.type === MsgType.text || b.type === MsgType.alert) return b.text;
  if (b.type === MsgType.quick) return t(`group.quick.${QUICK_KEY[b.code]}`);
  if (b.type === MsgType.arrival) {
    if ('from' in b) return t('group.flight', { from: b.from, to: b.to });
    if ('airport' in b) {
      const country = countryName(b.country, i18n.language);
      return b.city ? t('group.landedCity', { city: b.city, airport: b.airport, country }) : t('group.landed', { country, airport: b.airport });
    }
    const place = b.country ? `${b.place}, ${countryName(b.country, i18n.language)}` : b.place;
    return t(b.boat ? 'group.boat' : 'group.arrived', { place });
  }
  if (b.type === MsgType.position) {
    const minutes = Math.round((Date.now() / 1000 - b.time) / 60);
    return minutes >= 2 ? t('group.positionOld', { accuracy: Math.round(b.accuracy), minutes }) : t('group.position', { accuracy: Math.round(b.accuracy) });
  }
  return '';
}
