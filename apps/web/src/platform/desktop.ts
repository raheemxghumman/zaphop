import type { Platform } from '@zaphop/core';
import type { DesktopBridge } from './native';

/** Windows app: real clipboard, real folders, system notifications. */
export function makeDesktop(web: Platform, bridge: DesktopBridge): Platform {
  return {
    ...web,
    app: 'desktop',
    writeClipboard: (text) => bridge.writeClipboard(text),
    notify: (title, body) => bridge.notify(title, body),
    keepAwake: (on) => bridge.busy(on),
    async openSink(id, files) {
      await bridge.sink.open(id, files);
      return {
        write: (file, offset, data) => bridge.sink.write(id, file, offset, data),
        finish: () => bridge.sink.finish(id),
        abort: () => bridge.sink.abort(id),
      };
    },
  };
}
