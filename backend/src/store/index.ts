import { config } from '../config';
import { createFileStore } from './file';
import { createSupabaseStore } from './supabase';
import type { Persistence } from './types';

export function createStore(): Persistence {
  return config.dbDriver === 'supabase' ? createSupabaseStore() : createFileStore();
}

export type { Persistence } from './types';
