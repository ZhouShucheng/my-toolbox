import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useAppearanceStore } from './stores/appearance'
import './styles/tokens.css'
import './styles/base.css'
import './styles/dialogs.css'
import './styles/components.css'
import './styles/responsive.css'
import './styles/pages/media.css'
import './styles/pages/tools.css'
import './styles/pages/bookmarks.css'
import './styles/pages/json.css'
import './styles/settings.css'

const pinia = createPinia()
const app = createApp(App).use(pinia).use(router)

useAppearanceStore(pinia).init()

app.mount('#app')
