import Dexie, { type Table } from 'dexie';
import type { ActivityEvent, Vendor } from '../domain/types';

export interface MetaRow {
  key: string;
  value: string;
}

/** IndexedDB schema. Everything stays in this browser; nothing is sent anywhere. */
export class VendorDb extends Dexie {
  vendors!: Table<Vendor, string>;
  activity!: Table<ActivityEvent, number>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('vendor-risk');
    this.version(1).stores({
      vendors: 'id, status, name',
      activity: 'seq, vendorId',
      meta: 'key',
    });
  }
}

export const DATA_VERSION = '1';
