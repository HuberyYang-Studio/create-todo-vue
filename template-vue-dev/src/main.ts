import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import App from './App.vue'
// reset 的 [type=button] 会覆盖同权重的 UnoCSS 按钮背景。
import '@unocss/reset/tailwind.css'
import './styles/main.scss'
import 'uno.css'

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

const app = createApp(App)
app.use(router).mount('#app')
