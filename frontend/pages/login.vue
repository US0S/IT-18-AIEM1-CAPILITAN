<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const auth = useAuthStore();
const route = useRoute();
const email = ref('');
const password = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const reactivationMessage = ref('');

async function submit() {
  submitting.value = true;
  errorMessage.value = '';
  reactivationMessage.value = '';
  try {
    const result = await auth.login({
      email: email.value,
      password: password.value,
    });
    if ('requiresReactivation' in result) {
      reactivationMessage.value = result.message;
      return;
    }
    await finishSignIn();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Sign-in failed. Check your credentials.';
  } finally {
    submitting.value = false;
  }
}

async function reactivate() {
  submitting.value = true;
  errorMessage.value = '';
  try {
    await auth.reactivate({ email: email.value, password: password.value });
    await finishSignIn();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not reactivate this account.';
  } finally {
    submitting.value = false;
  }
}

async function finishSignIn() {
    const redirect = route.query.redirect;
    if (auth.user?.role.toLowerCase() === 'admin') {
      await navigateTo('/admin');
      return;
    }
    await navigateTo(
      typeof redirect === 'string' &&
        redirect.startsWith('/') &&
        !redirect.startsWith('//')
        ? redirect
        : '/dashboard',
    );
}
</script>

<template>
  <div>
    <p class="text-xs font-bold uppercase tracking-[0.2em] text-sea">Welcome back</p>
    <h1 class="mt-2 text-3xl font-bold text-forest">Sign in to NexusBank</h1>
    <p class="mt-2 text-sm leading-6 text-sage">Use your registered email and password.</p>
    <form class="mt-7 space-y-4" @submit.prevent="submit">
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Email
        <input v-model.trim="email" class="field" autocomplete="email" required type="email">
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Password
        <input v-model="password" class="field" autocomplete="current-password" required type="password">
      </label>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger">{{ errorMessage }}</p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
    <div
      v-if="reactivationMessage"
      class="mt-4 space-y-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
      role="status"
    >
      <p>{{ reactivationMessage }}</p>
      <button
        class="button-primary w-full"
        :disabled="submitting"
        type="button"
        @click="reactivate"
      >
        {{ submitting ? 'Reactivating…' : 'Reactivate and sign in' }}
      </button>
    </div>
    <p class="mt-6 text-center text-sm text-sage">
      New to NexusBank?
      <NuxtLink class="font-bold text-sea hover:underline" to="/register">Create an account</NuxtLink>
    </p>
  </div>
</template>
