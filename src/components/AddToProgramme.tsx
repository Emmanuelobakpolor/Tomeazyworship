import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ListPlus } from 'lucide-react';
import { db } from '../lib/db';
import { newKey } from '../lib/slides';
import type { ProgrammeItem } from '../lib/types';
import { Button } from './ui';

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
export type NewItem = DistributiveOmit<ProgrammeItem, 'key'>;

export async function addItemToProgramme(programmeId: number, item: NewItem) {
  await db.transaction('rw', db.programmes, async () => {
    const p = await db.programmes.get(programmeId);
    if (!p) throw new Error('Programme not found');
    p.items.push({ ...item, key: newKey() } as ProgrammeItem);
    await db.programmes.put({ ...p, updatedAt: Date.now() });
  });
}

export function AddToProgrammeButton({ item, disabled, size = 'md' }: { item: NewItem | null; disabled?: boolean; size?: 'sm' | 'md' }) {
  const programmes = useLiveQuery(() => db.programmes.orderBy('updatedAt').reverse().limit(12).toArray(), []);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  async function add(id: number, name: string) {
    if (!item) return;
    await addItemToProgramme(id, item);
    setOpen(false);
    setDone(name);
    setTimeout(() => setDone(null), 2200);
  }

  return (
    <div className="relative" ref={ref}>
      <Button size={size} onClick={() => setOpen((o) => !o)} disabled={disabled || !item}>
        {done ? <Check size={16} className="text-emerald-400" /> : <ListPlus size={16} />}
        {done ? `Added to ${done}` : 'Add to programme'}
      </Button>
      {open && (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-xl border border-slate-600 bg-slate-800 p-1.5 shadow-2xl">
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 uppercase">Choose programme</div>
          {programmes?.length === 0 && <div className="px-2.5 py-2 text-sm text-slate-400">No programmes yet — create one first.</div>}
          {programmes?.map((p) => (
            <button
              key={p.id}
              onClick={() => add(p.id!, p.name)}
              className="block w-full truncate rounded-lg px-2.5 py-2 text-left text-sm text-slate-200 hover:bg-brand-600/30"
            >
              {p.name} <span className="text-xs text-slate-500">· {p.date}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
