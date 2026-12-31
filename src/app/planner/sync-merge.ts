import { parseNotices } from './notices';
import type { Content } from './planner.store';
import { parsePlans } from './plans';

/** Something that is synced, as text, and a short mark that is the same only for the same text. */
export interface Item {
  text: string;
  mark: string;
}

/** Plans, notices and tag colours by key. */
export type Items = ReadonlyMap<string, Item>;

/** The marks of what this device and the server last agreed on. Texts would fill the storage. */
export type Known = ReadonlyMap<string, string>;

/** Null in `data` means that the item was deleted. */
export interface RemoteItem {
  key: string;
  data: unknown;
}

export function toItems({ plans, notices, tagColors }: Content): Items {
  return new Map([
    ...plans.map((p) => [`plan/${p.id}`, itemOf(p)] as const),
    ...notices.map((n) => [`notice/${n.id}`, itemOf(n)] as const),
    ...Object.entries(tagColors).map(([tag, color]) => [`tag/${tag}`, make({ color })] as const),
  ]);
}

/** Checks something from the server and puts it in the form of `toItems`. Undefined if unusable. */
export function readRemote({ key, data }: RemoteItem): Item | null | undefined {
  if (data === null) return null;
  const [kind, id] = split(key);
  if (kind === 'tag') {
    const color = (data as { color?: unknown })?.color;
    return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? make({ color }) : undefined;
  }
  const [item] =
    kind === 'plan' ? (parsePlans({ plans: [data] }) ?? []) : parseNotices({ notices: [data] });
  return item?.id === id ? make(item) : undefined;
}

/**
 * Decides, for what the server sent, what to take over here. `known` is what both sides had when
 * they last agreed, and is brought up to date. Where both have changed the same thing, the change
 * made here wins, unless it is a deletion: something that someone still works on should stay.
 */
export function reconcile(
  local: Items,
  known: Map<string, string>,
  remote: readonly RemoteItem[],
): Map<string, string | null> {
  const take = new Map<string, string | null>();
  for (const item of remote) {
    const theirs = readRemote(item);
    if (theirs === undefined) continue;
    const { key } = item;
    const ours = local.get(key)?.mark;
    const before = known.get(key);
    if (theirs) known.set(key, theirs.mark);
    else known.delete(key);
    if (theirs?.mark === ours || theirs?.mark === before) continue;
    if (ours === before || ours === undefined) take.set(key, theirs && theirs.text);
  }
  return take;
}

/** What has changed here since both sides agreed; null for what was deleted. */
export function unsent(local: Items, known: Known): Map<string, Item | null> {
  const changes = new Map<string, Item | null>();
  for (const [key, item] of local) if (known.get(key) !== item.mark) changes.set(key, item);
  for (const key of known.keys()) if (!local.has(key)) changes.set(key, null);
  return changes;
}

export function applyItems(content: Content, changes: ReadonlyMap<string, string | null>): Content {
  const of = (wanted: string) =>
    new Map(
      [...changes].flatMap(([key, text]) => {
        const [kind, id] = split(key);
        return kind === wanted ? [[id, text === null ? null : JSON.parse(text)] as const] : [];
      }),
    );
  const colors = of('tag');
  const tagColors = { ...content.tagColors };
  for (const [tag, value] of colors) {
    if (value) tagColors[tag] = value.color;
    else delete tagColors[tag];
  }
  return {
    plans: update(content.plans, of('plan')),
    notices: update(content.notices, of('notice')),
    tagColors,
  };
}

function update<T extends { id: string }>(
  list: readonly T[],
  changes: ReadonlyMap<string, T | null>,
): readonly T[] {
  if (!changes.size) return list;
  const added = new Map(changes);
  const result: T[] = [];
  for (const item of list) {
    const change = changes.get(item.id);
    added.delete(item.id);
    if (change !== null) result.push(change ?? item);
  }
  for (const item of added.values()) if (item) result.push(item);
  return result;
}

function split(key: string): [kind: string, id: string] {
  const at = key.indexOf('/');
  return [key.slice(0, at), key.slice(at + 1)];
}

/** Plans and notices are never changed, only replaced, so each is worked out once. */
const made = new WeakMap<object, Item>();
function itemOf(value: object): Item {
  let item = made.get(value);
  if (!item) made.set(value, (item = make(value)));
  return item;
}

function make(value: unknown): Item {
  const text = stable(value);
  return { text, mark: markOf(text) };
}

/** 53 bits of hash (cyrb53): two texts of one item getting the same is out of the question. */
export function markOf(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** The order of an object's fields says nothing, so it must not make a difference. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}
