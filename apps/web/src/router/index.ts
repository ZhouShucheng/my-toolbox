import { createRouter, createWebHashHistory } from 'vue-router'
import { APP_NAME } from '../site'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue')
    },
    {
      path: '/json',
      name: 'json-tool',
      component: () => import('../views/JsonToolView.vue'),
      meta: { title: 'JSON 格式化' }
    },
    {
      path: '/bookmarks',
      name: 'bookmarks',
      component: () => import('../views/BookmarksView.vue'),
      meta: { title: '书签管理' }
    },
    {
      path: '/media',
      name: 'media',
      component: () => import('../views/MediaView.vue'),
      meta: { title: '视频解析' }
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ],
  scrollBehavior: () => ({ top: 0 })
})

router.afterEach((to) => {
  const title = to.meta.title as string | undefined
  document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
})

export default router
