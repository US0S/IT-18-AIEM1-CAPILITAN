<script setup lang="ts">
const auth = useAuthStore();
const logoutError = ref('');

const links = computed(() => {
  if (auth.isAuthenticated) {
    if (auth.user?.role.toUpperCase() === 'ADMIN') {
      return [
        { label: 'Overview', to: '/admin' },
        { label: 'Users', to: '/admin/users' },
        { label: 'Groups', to: '/admin/groups' },
        { label: 'Transactions', to: '/admin/transactions' },
        { label: 'Audit logs', to: '/admin/audit-logs' },
      ];
    }
    const authenticatedLinks = [
      { label: 'Dashboard', to: '/dashboard' },
      { label: 'Groups', to: '/groups' },
      { label: 'Vaults', to: '/savings' },
      { label: 'Transactions', to: '/transactions' },
    ];
    return authenticatedLinks;
  }
  return [
    { label: 'Home', to: '/' },
    { label: 'Features', to: '/#features' },
    { label: 'Developers', to: '/#developers' },
  ];
});

async function signOut() {
  logoutError.value = '';
  const logoutRequest = auth.logout();
  await navigateTo('/');
  try {
    await logoutRequest;
  } catch (error) {
    logoutError.value =
      error instanceof Error ? error.message : 'Could not contact the API to log out.';
  }
}
</script>

<template>
  <div class="app">
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-header">
      <nav class="nav container" aria-label="Main navigation">
        <NuxtLink
          class="brand"
          :to="auth.isAuthenticated
            ? auth.user?.role.toUpperCase() === 'ADMIN' ? '/admin' : '/dashboard'
            : '/'"
        >
          <span class="logo-box" aria-hidden="true">N</span>
          <span class="brand-name">NexusBank</span>
        </NuxtLink>
        <div class="nav-links">
          <NuxtLink
            v-for="link in links"
            :key="link.to"
            :to="link.to"
            class="nav-link"
            active-class="nav-link-active"
          >
            {{ link.label }}
          </NuxtLink>
        </div>
        <div class="auth-actions">
          <template v-if="auth.isAuthenticated">
            <NuxtLink class="user-name" to="/profile">
              {{ auth.user?.nickname || auth.user?.firstName || auth.user?.fullName || 'Profile' }}
            </NuxtLink>
            <button class="btn btn-secondary" type="button" @click="signOut">Log out</button>
          </template>
          <template v-else>
            <NuxtLink class="btn" to="/login">Log in</NuxtLink>
            <NuxtLink class="btn btn-secondary" to="/register">Sign up</NuxtLink>
          </template>
        </div>
        <p v-if="logoutError" class="logout-error" role="alert">{{ logoutError }}</p>
      </nav>
    </header>

    <AppToast />

    <main id="main" class="main-content">
      <slot />
    </main>

    <AppFooter />
  </div>
</template>

<style scoped>
.app { min-height: 100vh; display: flex; flex-direction: column; }
.main-content { width: 100%; flex: 1; padding-block: 1.75rem 3rem; }
.site-header { position: sticky; top: 0; z-index: 100; border-bottom: 1px solid var(--border); background: var(--surface); }
.nav { display: flex; min-height: 72px; min-width: 0; align-items: center; justify-content: space-between; gap: .75rem; }
.brand { display: flex; align-items: center; gap: .6rem; color: var(--navy); text-decoration: none; }
.logo-box { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 8px; background: var(--navy); color: #fff; font-size: 1.15rem; font-weight: 800; }
.brand-name { font-size: 1.3rem; font-weight: 800; letter-spacing: -.03em; }
.nav-links, .auth-actions { display: flex; min-width: 0; align-items: center; gap: .35rem; }
.nav-link { display: inline-flex; min-height: 44px; flex: 0 0 auto; align-items: center; border-radius: 999px; padding: .5rem .85rem; color: var(--muted); font-size: .9rem; font-weight: 600; text-decoration: none; }
.nav-link:hover, .nav-link-active { background: var(--primary-soft); color: var(--primary); }
.admin-link { display: inline-flex; }
.user-name { max-width: 15rem; overflow: hidden; color: var(--muted); font-size: .85rem; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
.btn { border: 0; cursor: pointer; }
.auth-actions .btn { border-radius: 999px; }
.logout-error { position: absolute; right: 1rem; top: 100%; color: var(--danger); font-size: .8rem; }
@media (max-width: 760px) {
  .nav { flex-wrap: wrap; padding-block: .5rem; }
  .nav-links { order: 3; width: 100%; flex: 1 0 100%; justify-content: flex-start; overflow-x: auto; padding-block: .2rem; scrollbar-width: none; }
  .nav-links::-webkit-scrollbar { display: none; }
  .user-name { display: inline-block; max-width: 8rem; }
}
@media (max-width: 380px) {
  .brand { gap: .4rem; }
  .brand-name { font-size: 1.1rem; }
  .logo-box { width: 32px; height: 32px; }
  .auth-actions { gap: .2rem; }
  .auth-actions .btn { padding: .55rem .65rem; font-size: .8rem; }
}
@media (max-width: 330px) {
  .user-name { display: none; }
}
</style>
