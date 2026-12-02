// The "ShareIn" native plugin (things shared to the app, home screen widgets), registered once for the whole
// app: registering it in two files made Capacitor warn at every start ("already registered").
import { registerPlugin } from '@capacitor/core';

export const ShareIn = registerPlugin<{
  take(): Promise<{ data?: { action?: string; id?: string; text?: string; subject?: string; path?: string; mime?: string; name?: string } }>;
  setWidgets(o: { data: string }): Promise<void>;
}>('ShareIn');
