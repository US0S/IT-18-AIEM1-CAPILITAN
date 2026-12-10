export default defineNuxtRouteMiddleware((to) => {
  const auth = useAuthStore();
  if (!auth.isAuthenticated) {
    return navigateTo({ path: '/login', query: { redirect: to.fullPath } });
  }
  const isAdmin = auth.user?.role.toUpperCase() === 'ADMIN';
  const isAdminArea = to.path === '/admin' || to.path.startsWith('/admin/');
  if (isAdmin && !isAdminArea && to.path !== '/profile') {
    return navigateTo('/admin');
  }
});
