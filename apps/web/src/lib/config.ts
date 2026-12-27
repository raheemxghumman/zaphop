import type { PublicConfig } from '@zaphop/core';
import { useEffect, useState } from 'react';
import { hop } from './hop';

let cached: PublicConfig | undefined;
/** Links and announcements the owner can change without a release. */
export function useConfig(): PublicConfig {
  const [config, set] = useState<PublicConfig>(cached ?? hop.snapshot.server?.config ?? {});
  useEffect(() => {
    if (!cached) hop.api.rpc<PublicConfig>('config', {}, false).then((c) => { cached = c; set(c); }, () => {});
  }, []);
  return config;
}
