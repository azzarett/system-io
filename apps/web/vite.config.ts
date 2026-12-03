import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ command, mode }) => {
  const plugins = [react()]
  if (command === 'build') return { plugins }

  const workspace = fileURLToPath(new URL('../../', import.meta.url))
  const web = fileURLToPath(new URL('./', import.meta.url))
  const modules = fileURLToPath(new URL('../../node_modules/', import.meta.url))
  const port = Number(loadEnv(mode, workspace, 'PORT').PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set PORT to the local API port (1–65535)')
  }
  const proxy = { '/api': `http://127.0.0.1:${port}` }
  return { plugins, server: { proxy, strictPort: true, fs: { allow: [web, modules] } }, preview: { proxy } }
})
