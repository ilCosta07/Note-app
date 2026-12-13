// The "ShareIn" native plugin (things shared to the app, home screen widgets), registered once for the whole
// app: registering it in two files made Capacitor warn at every start ("already registered").
import { Capacitor, registerPlugin } from '@capacitor/core';

export const ShareIn = registerPlugin<{
  take(): Promise<{ data?: { action?: string; id?: string; text?: string; subject?: string; path?: string; mime?: string; name?: string } }>;
  setWidgets(o: { data: string }): Promise<void>;
  scrollbars(o: { on: boolean }): Promise<void>;
}>('ShareIn');

/**
 * Android draws its own scrollbar on the side of the WebView, outside the page (the CSS that hides the page's
 * scrollbar does not reach it): where the pages have their own cursor on the right (PageScroller) it is turned
 * off, or the PDFs showed two cursors one beside the other.
 */
let offs = 0;
export function nativeScrollbar(on: boolean) {
  offs += on ? -1 : 1;
  if (Capacitor.getPlatform() !== 'android') return;
  ShareIn.scrollbars({ on: offs <= 0 }).catch(() => {});
}
