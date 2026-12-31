import path from 'node:path'
import process from 'node:process'
import Vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import IconsResolver from 'unplugin-icons/resolver'
import Icons from 'unplugin-icons/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { defineConfig, loadEnv } from 'vite'
import VueDevTools from 'vite-plugin-vue-devtools'
import svgLoader from 'vite-svg-loader'
import { VueRouterAutoImports } from 'vue-router/unplugin'
import VueRouter from 'vue-router/vite'

function devProxy(mode: string) {
  const target = loadEnv(mode, process.cwd(), 'DEV_PROXY_').DEV_PROXY_TARGET?.trim()
  if (!target)
    return undefined
  const url = URL.parse(target)
  if (!url || !['http:', 'https:'].includes(url.protocol))
    throw new Error('DEV_PROXY_TARGET 需要有效的 HTTP 或 HTTPS 地址')
  return {
    '^/api(?:/|\\?|$)': {
      target,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, '') || '/',
    },
  }
}

export default defineConfig(({ command, mode }) => ({
  resolve: {
    alias: {
      '~': path.resolve(import.meta.dirname, 'src'),
    },
  },
  plugins: [
    VueRouter({ caseSensitive: false }),
    UnoCSS(),
    Vue(),
    VueDevTools(),
    svgLoader(),
    Icons({
      autoInstall: true,
    }),
    AutoImport({
      resolvers: [
        ElementPlusResolver(),
        IconsResolver(),
      ],
      imports: [
        'vue',
        '@vueuse/core',
        VueRouterAutoImports,
      ],
      dts: true,
      vueTemplate: true,
      dirs: ['./src/composables'],
    }),
    Components({
      dts: true,
      resolvers: [
        ElementPlusResolver(),
        IconsResolver({
          enabledCollections: ['ep'],
        }),
      ],
    }),
  ],
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `@use '~/styles/variables.scss' as *;`,
      },
    },
  },
  build: {
    // minify: 'oxc', // vite8默认
    rolldownOptions: {
      output: {
        minify: {
          compress: {
            dropConsole: true,
            dropDebugger: true,
          },
        },
      },
    },
  },
  server: {
    proxy: command === 'serve' ? devProxy(mode) : undefined,
  },
}))
