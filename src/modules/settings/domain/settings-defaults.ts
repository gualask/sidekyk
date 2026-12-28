import { view } from '@/shared/settings/contract.json';
import type { Settings } from './settings.types';

/** Rust supplies the first paint defaults via frontend_settings_contract. Wait for the
 * stored diff view so the first diff request already uses the right one. */
export const DEFAULT_VIEW_SETTINGS = view as Pick<Settings, keyof typeof view>;
