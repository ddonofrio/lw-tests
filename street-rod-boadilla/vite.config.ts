import { defineConfig } from 'vite'
import { editorSelections } from './editor/selections-server.mjs'

export default defineConfig({
  base: './',
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/.data/**'] } },
  plugins: [editorSelections()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three-core', test: /three\.core\.js$/ }] },
      },
    },
  },
})
