import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAppearanceStore } from './stores/appearance'
import './styles/main.css'
import './styles/settings.css'

const pinia = createPinia()
const app = createApp(App).use(pinia).use(router)

useAppearanceStore(pinia).init()

app.mount('#app')
