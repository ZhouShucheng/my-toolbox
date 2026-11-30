import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'json-tool',
      component: () => import('../views/JsonToolView.vue'),
      meta: { title: 'JSON 格式化' }
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ],
  scrollBehavior: () => ({ top: 0 })
})

router.afterEach((to) => {
  const title = (to.meta.title as string | undefined) ?? 'JSON 工具箱'
  document.title = title === 'JSON 工具箱' ? title : `${title} · JSON 工具箱`
})

export default router
