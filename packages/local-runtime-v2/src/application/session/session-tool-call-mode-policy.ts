import { resolveEffectivePtc, type PtcConfigView } from '@mavis/config';

import type { SessionToolCallModePolicy } from '../../service/session-system/index.js';

/**
 * `beta.ptc` from the same config the Turn builder reads (Desktop and TUI alike), resolved with
 * the build facts `getConfig()` uses: an unset value follows the build or surface default and an
 * explicit value always wins. The Session system reads it only when a Session is created or has
 * just compacted.
 *
 * pair-lab: this file is the community/官方-main shape, not the 0.8.5 sync-branch one. The older
 * body answered `current()` with a bare `'ptc' | 'native'` string cast through `any`, while the
 * session system reads `decision.mode` / `decision.source` — so every Session silently got no
 * tool-call mode at all. `resolveEffectivePtc` returns the `{ mode, source }` the consumer wants.
 */
export function createSessionToolCallModePolicy(
  config: () => PtcConfigView,
  logger?: SessionToolCallModePolicy['logger'],
  options: {
    readonly metrics?: SessionToolCallModePolicy['metrics'];
  } = {},
): SessionToolCallModePolicy {
  const { metrics } = options;
  return {
    current: () => resolveEffectivePtc(config()),
    ...(logger ? { logger } : {}),
    ...(metrics ? { metrics } : {}),
  };
}
