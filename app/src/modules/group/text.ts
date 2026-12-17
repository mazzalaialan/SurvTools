import type { TFunction } from 'i18next';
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

/** El texto de un mensaje para la lista y la notificación. */
export function messageText(t: TFunction, b: Body): string {
  if (b.type === MsgType.text || b.type === MsgType.alert) return b.text;
  if (b.type === MsgType.quick) return t(`group.quick.${QUICK_KEY[b.code]}`);
  if (b.type === MsgType.arrival) return 'from' in b ? t('group.quick.flight', { from: b.from, to: b.to }) : t('group.quick.arrived', { place: b.place });
  if (b.type === MsgType.position) {
    const minutes = Math.round((Date.now() / 1000 - b.time) / 60);
    return minutes >= 2 ? t('group.positionOld', { accuracy: Math.round(b.accuracy), minutes }) : t('group.position', { accuracy: Math.round(b.accuracy) });
  }
  return '';
}
