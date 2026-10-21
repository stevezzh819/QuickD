import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'fs'

function stripMediapipeSourceMap(): import('vite').Plugin {
  return {
    name: 'strip-mediapipe-source-map',
    enforce: 'pre',
    load(id) {
      if (!id.includes('@mediapipe/tasks-vision/vision_bundle.mjs')) return null
      const filePath = id.split('?')[0]
      const code = readFileSync(filePath, 'utf8')
      return {
        code: code.replace(/\n?\/\/# sourceMappingURL=vision_bundle_mjs\.js\.map\s*$/, ''),
        map: null,
      }
    },
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [stripMediapipeSourceMap(), react()],
    server: {
      port: 5174,
      strictPort: false,
    },
    optimizeDeps: {
      // MediaPipe uses dynamic WASM loading — exclude from Vite's bundler
      exclude: ['@mediapipe/tasks-vision'],
    },
  }
})
