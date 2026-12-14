import { readFileSync } from 'node:fs'
import { defineConfig, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(async ({ command, mode }) => {
  const browserOnly = mode === 'static'
  const plugins: PluginOption[] = [
    react(),
    {
      name: 'project-license',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/ursim-web.txt',
          source: readFileSync(new URL('./LICENSE', import.meta.url), 'utf8')
        })
      }
    }
  ]

  // The deployment can be built from just the frontend and its assets.
  if (command === 'serve' && !browserOnly) {
    const { installBridge } = await import(new URL('./server/bridge.mjs', import.meta.url).href)
    plugins.push({
      name: 'ursim-local',
      configureServer({ httpServer }) { if (httpServer) installBridge(httpServer) },
      configurePreviewServer({ httpServer }) { if (httpServer) installBridge(httpServer) }
    })
  }

  return {
    base: './',
    plugins,
    server: {
      host: '127.0.0.1',
      fs: {
        deny: [
          '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
          '**/.git/**', '**/.internal/**', '**/.vercel/**'
        ]
      },
      watch: { ignored: ['**/.internal/**', '**/.vercel/**', '**/release/**', '**/tmp/**'] }
    },
    preview: { host: '127.0.0.1' },
    build: {
      outDir: browserOnly ? 'dist-static' : 'dist',
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'three', test: /node_modules[\\/]three[\\/]/ },
              { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ }
            ]
          }
        }
      }
    }
  }
})
