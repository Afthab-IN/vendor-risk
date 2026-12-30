import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { assessVendor, portfolio, type Assessment, type Portfolio } from '../domain/assess';
import type { Result } from '../domain/baa';
import { addDays, localIsoDate } from '../domain/dates';
import { ACTORS, seedActivity, seedVendors } from '../domain/seed';
import type { ActivityEvent, Vendor } from '../domain/types';
import { DATA_VERSION, VendorDb } from './db';

interface DataState {
  vendors: Vendor[];
  activity: ActivityEvent[];
  /** Days the demo date has been moved forward from the real date. */
  dayOffset: number;
}

export interface Toast {
  id: number;
  message: string;
}

export interface OpContext {
  today: string;
  actor: string;
}

export interface Store {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  persistent: boolean;
  vendors: Vendor[];
  activity: ActivityEvent[];
  /** The demo date every rule is measured against. */
  today: string;
  realToday: string;
  dayOffset: number;
  assessments: Assessment[];
  byId: Map<string, Assessment>;
  portfolio: Portfolio;
  actor: string;
  setActor(a: string): void;
  /** Applies a pure vendor edit and logs it. Returns an error message, or null on success. */
  update(
    vendorId: string,
    op: (v: Vendor, ctx: OpContext) => Result<Vendor>,
    log: { action: string; detail: string },
  ): string | null;
  addVendor(v: Vendor): void;
  shiftDays(n: number): void;
  resetDays(): void;
  resetDemo(): Promise<void>;
  toast(message: string): void;
  toasts: Toast[];
  introOpen: boolean;
  setIntroOpen(open: boolean): void;
}

const StoreContext = createContext<Store | null>(null);

function seedState(today: string): DataState {
  const vendors = seedVendors(today);
  return { vendors, activity: seedActivity(vendors), dayOffset: 0 };
}

async function loadOrSeed(db: VendorDb, today: string): Promise<DataState> {
  const version = await db.meta.get('version');
  if (version?.value !== DATA_VERSION) {
    const fresh = seedState(today);
    await writeAll(db, fresh);
    return fresh;
  }
  const [vendors, activity, offset] = await Promise.all([
    db.vendors.toArray(),
    db.activity.orderBy('seq').toArray(),
    db.meta.get('dayOffset'),
  ]);
  if (vendors.length === 0) {
    const fresh = seedState(today);
    await writeAll(db, fresh);
    return fresh;
  }
  vendors.sort((a, b) => a.id.localeCompare(b.id));
  return { vendors, activity, dayOffset: Number(offset?.value ?? 0) || 0 };
}

async function writeAll(db: VendorDb, s: DataState): Promise<void> {
  await db.transaction('rw', [db.vendors, db.activity, db.meta], async () => {
    await Promise.all([db.vendors.clear(), db.activity.clear()]);
    await db.vendors.bulkPut(s.vendors);
    await db.activity.bulkPut(s.activity);
    await db.meta.bulkPut([
      { key: 'version', value: DATA_VERSION },
      { key: 'dayOffset', value: String(s.dayOffset) },
    ]);
  });
}

const ACTOR_KEY = 'vendor-risk.actor';
const INTRO_KEY = 'vendor-risk.intro-dismissed';

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the setting lasts for this visit only */
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [realToday] = useState(() => localIsoDate(new Date()));
  const dbRef = useRef<VendorDb | null>(null);
  const dataRef = useRef<DataState | null>(null);
  const [data, setData] = useState<DataState | null>(null);
  const [status, setStatus] = useState<Store['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [persistent, setPersistent] = useState(true);
  const [actor, setActorState] = useState<string>(() => {
    const saved = readLocal(ACTOR_KEY);
    return saved && (ACTORS as readonly string[]).includes(saved) ? saved : ACTORS[0];
  });
  const [introOpen, setIntroState] = useState(() => readLocal(INTRO_KEY) !== '1');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const toast = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const commit = useCallback((next: DataState) => {
    dataRef.current = next;
    setData(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = new VendorDb();
        await db.open();
        dbRef.current = db;
        const state = await loadOrSeed(db, realToday);
        if (!cancelled) {
          commit(state);
          setStatus('ready');
        }
      } catch {
        // Private browsing or blocked storage: run in memory so the demo still works.
        if (cancelled) return;
        try {
          dbRef.current = null;
          setPersistent(false);
          commit(seedState(realToday));
          setStatus('ready');
        } catch (inner) {
          setError(inner instanceof Error ? inner.message : String(inner));
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [commit, realToday]);

  const persist = useCallback((fn: (db: VendorDb) => Promise<unknown>) => {
    const db = dbRef.current;
    if (!db) return;
    fn(db).catch((e: unknown) => {
      setError(`Could not save to this browser's storage: ${e instanceof Error ? e.message : String(e)}`);
    });
  }, []);

  const today = addDays(realToday, data?.dayOffset ?? 0);

  const derived = useMemo(() => {
    const assessments = (data?.vendors ?? []).map((v) => assessVendor(v, today));
    return {
      assessments,
      byId: new Map(assessments.map((a) => [a.vendor.id, a])),
      portfolio: portfolio(assessments),
    };
  }, [data?.vendors, today]);

  const store = useMemo<Store>(() => {
    const d: DataState = data ?? { vendors: [], activity: [], dayOffset: 0 };
    const logEvent = (cur: DataState, vendorId: string, action: string, detail: string): ActivityEvent => ({
      seq: (cur.activity[cur.activity.length - 1]?.seq ?? 0) + 1,
      at: `${today}T${new Date().toISOString().slice(11)}`,
      vendorId,
      actor,
      action,
      detail,
    });
    return {
      status,
      error,
      persistent,
      vendors: d.vendors,
      activity: d.activity,
      today,
      realToday,
      dayOffset: d.dayOffset,
      ...derived,
      actor,
      setActor(a) {
        setActorState(a);
        writeLocal(ACTOR_KEY, a);
      },
      update(vendorId, op, log) {
        const cur = dataRef.current;
        if (!cur) return 'Still loading.';
        const v = cur.vendors.find((x) => x.id === vendorId);
        if (!v) return 'Vendor not found.';
        const r = op(v, { today, actor });
        if (!r.ok) return r.error;
        const event = logEvent(cur, vendorId, log.action, log.detail);
        commit({
          ...cur,
          vendors: cur.vendors.map((x) => (x.id === vendorId ? r.value : x)),
          activity: [...cur.activity, event],
        });
        persist(async (db) => {
          await db.transaction('rw', [db.vendors, db.activity], async () => {
            await db.vendors.put(r.value);
            await db.activity.put(event);
          });
        });
        return null;
      },
      addVendor(v) {
        const cur = dataRef.current;
        if (!cur) return;
        const event = logEvent(cur, v.id, 'vendor.added', `Added to the register as ${v.status}.`);
        commit({ ...cur, vendors: [...cur.vendors, v], activity: [...cur.activity, event] });
        persist(async (db) => {
          await db.transaction('rw', [db.vendors, db.activity], async () => {
            await db.vendors.put(v);
            await db.activity.put(event);
          });
        });
      },
      shiftDays(n) {
        const cur = dataRef.current;
        if (!cur) return;
        const dayOffset = cur.dayOffset + n;
        commit({ ...cur, dayOffset });
        persist((db) => db.meta.put({ key: 'dayOffset', value: String(dayOffset) }));
      },
      resetDays() {
        const cur = dataRef.current;
        if (!cur) return;
        commit({ ...cur, dayOffset: 0 });
        persist((db) => db.meta.put({ key: 'dayOffset', value: '0' }));
      },
      async resetDemo() {
        const fresh = seedState(realToday);
        commit(fresh);
        const db = dbRef.current;
        if (db) await writeAll(db, fresh);
        toast('Demo data reset to the seeded Cedarline register.');
      },
      toast,
      toasts,
      introOpen,
      setIntroOpen(open) {
        setIntroState(open);
        writeLocal(INTRO_KEY, open ? null : '1');
      },
    };
  }, [
    data,
    derived,
    status,
    error,
    persistent,
    actor,
    toasts,
    toast,
    persist,
    commit,
    today,
    realToday,
    introOpen,
  ]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

export function useAssessment(id: string | undefined): Assessment | undefined {
  const { byId } = useStore();
  return id ? byId.get(id) : undefined;
}
