<script setup lang="ts">
const auth = useAuthStore();

const backLink = computed(() => {
  if (!auth.isAuthenticated) return '/';
  return auth.user?.role.toLowerCase() === 'admin' ? '/admin' : '/dashboard';
});

const backLabel = computed(() =>
  auth.isAuthenticated ? 'Back to dashboard' : 'Back to home',
);
</script>

<template>
  <section class="container mx-auto max-w-4xl">
    <NuxtLink
      class="mb-5 inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline"
      :to="backLink"
    >
      <span aria-hidden="true">←</span>{{ backLabel }}
    </NuxtLink>
    <header class="mb-6">
      <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">NexusBank</p>
      <h1 class="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">
        Terms &amp; Conditions
      </h1>
      <p class="mt-3 text-sm leading-6 text-slate-600">
        Please review these terms before using the NexusBank academic
        demonstration.
      </p>
    </header>
    <article class="panel p-5 sm:p-8">
      <TermsContent />
    </article>
  </section>
</template>
