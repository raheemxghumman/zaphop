import type { DeviceKind } from '@zaphop/core';

const ua = navigator.userAgent;

export const kind: DeviceKind =
  /iPhone|iPod/.test(ua) ? 'iphone'
  : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ipad'
  : /Android/.test(ua) ? 'android'
  : /Windows/.test(ua) ? 'windows'
  : /Macintosh/.test(ua) ? 'mac'
  : /Linux|CrOS/.test(ua) ? 'linux' : 'browser';

export const isApple = kind === 'iphone' || kind === 'ipad';
export const isPhone = isApple || kind === 'android';
export const isInstalled = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export const isMacKeys = /Mac|iPhone|iPad/.test(ua);

export const suggestedName: Record<DeviceKind, string> = {
  iphone: 'My iPhone', ipad: 'My iPad', android: 'My Android', windows: 'My laptop', mac: 'My Mac', linux: 'My computer', browser: 'This browser',
};
export const kindLabel: Record<DeviceKind, string> = {
  iphone: 'iPhone', ipad: 'iPad', android: 'Android', windows: 'Windows', mac: 'Mac', linux: 'Linux', browser: 'Browser',
};
