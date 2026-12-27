import type { Platform } from '@zaphop/core';
// Filled in together with the native plugin in apps/android.
export function makeAndroid(web: Platform): Platform { return { ...web, app: 'android' }; }
