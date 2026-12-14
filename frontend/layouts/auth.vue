<template>
  <div class="auth-layout">
    <AppToast />
    <main class="auth-page">
      <div class="auth-container">
        <NuxtLink class="auth-brand" to="/">NexusBank</NuxtLink>
        <NuxtLink class="auth-back-link" to="/">
          <span aria-hidden="true">←</span>
          Back to home
        </NuxtLink>
        <div class="auth-card">
          <slot />
        </div>
        <p class="auth-caption">
          A better way for CSU communities to manage money together.
        </p>
      </div>
    </main>
    <AppFooter />
  </div>
</template>

<style scoped>
.auth-layout { display: flex; min-height: 100vh; flex-direction: column; }
.auth-page { display: grid; min-height: 75vh; flex: 1; place-items: center; padding: 2.5rem 1rem; }
.auth-container { width: 100%; max-width: 440px; }
.auth-brand { display: block; margin-bottom: 1.25rem; color: var(--navy); font-size: 1.75rem; font-weight: 800; text-align: center; text-decoration: none; }
.auth-back-link { display: inline-flex; align-items: center; gap: .4rem; margin-bottom: .75rem; color: var(--primary); font-size: .875rem; font-weight: 700; text-decoration: none; }
.auth-back-link:hover { text-decoration: underline; }
.auth-back-link:focus-visible { border-radius: .25rem; outline: 2px solid var(--primary); outline-offset: 3px; }
.auth-card { min-width: 0; border: 1px solid var(--border); border-radius: 16px; background: white; padding: 1.25rem; box-shadow: var(--shadow); }
.auth-caption { margin-top: 1.25rem; color: var(--muted); font-size: .85rem; text-align: center; }
@media (min-width: 640px) { .auth-card { padding: 2.25rem; } }
</style>
