import { isIsoDate, IsoDate } from './dates';
import { newId } from './plans';

export const NOTICE_COLORS = ['#ffe27a', '#ffc2d4', '#bfe8ff', '#c9f0b8', '#e2d1ff', '#ffd3a8'];

/** A note pinned to the board. It belongs to no day, but can take itself down. */
export interface Notice {
  id: string;
  text: string;
  color: string;
  /** Shown at the top of the screen as well as on the board. */
  important: boolean;
  /** The last day it stays up; null keeps it. */
  until: IsoDate | null;
}

export function parseNotices(data: unknown): Notice[] {
  const list = (data as { notices?: unknown } | null)?.notices;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const n = (item ?? {}) as Partial<Notice>;
    if (typeof n.text !== 'string' || !n.text.trim()) return [];
    return [
      {
        id: typeof n.id === 'string' && n.id ? n.id : newId(),
        text: n.text,
        color: NOTICE_COLORS.includes(n.color!) ? n.color! : NOTICE_COLORS[0],
        important: n.important === true,
        until: isIsoDate(n.until) ? n.until : null,
      },
    ];
  });
}
