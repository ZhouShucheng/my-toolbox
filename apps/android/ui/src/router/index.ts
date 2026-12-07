import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/media' },
    {
      path: '/media',
      name: 'media',
      component: () => import('../views/MediaView.vue'),
      meta: { title: '解析' }
    },
    {
      path: '/bookmarks',
      name: 'bookmarks',
      component: () => import('../views/BookmarksView.vue'),
      meta: { title: '书签' }
    },
    {
      path: '/tools',
      name: 'tools',
      component: () => import('../views/ToolsView.vue'),
      meta: { title: '工具' }
    },
    {
      path: '/tools/json',
      name: 'json',
      component: () => import('../views/JsonView.vue'),
      meta: { title: 'JSON 格式化' }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../views/SettingsView.vue'),
      meta: { title: '设置' }
    },
    { path: '/:pathMatch(.*)*', redirect: '/media' }
  ]
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : '工具箱'
  document.title = `${title} · 工具箱 App`
})

export default router
