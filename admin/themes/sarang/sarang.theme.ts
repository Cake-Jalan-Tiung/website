// The sarang theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in sarang.settings.json and the generated sarang.settings.ts;
// change them with `astryx experimental theme editor set sarang ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {sarangSettings} from './sarang.settings';

export const sarangTheme = defineTheme({
  extends: sarangSettings,
  name: 'sarang',
});
