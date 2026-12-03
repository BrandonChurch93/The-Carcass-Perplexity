import { resolve } from 'node:path';
import { mergeConfig } from 'vite';
import base from '../vite.config';

// Only the local tools build has this entry; standard and pinned PC builds keep
// their existing configuration. Both capture pages import the same Engine.
export default mergeConfig(base, {
  // The tool server is rooted at /, even when the capture entry lives in tools/.
  base: '/',
  build: {
    rollupOptions: {
      input: { index: resolve('index.html'), 'standins-tool': resolve('tools/standins-tool.html') },
    },
  },
});
