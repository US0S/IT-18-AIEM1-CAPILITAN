<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const auth = useAuthStore();
const firstName = ref('');
const lastName = ref('');
const email = ref('');
const password = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

async function submit() {
  submitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await auth.register({
      firstName: firstName.value,
      lastName: lastName.value,
      email: email.value,
      password: password.value,
    });
    successMessage.value = 'Account created. Sign in to continue.';
    await navigateTo('/login');
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Registration could not be completed.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div>
    <p class="text-xs font-bold uppercase tracking-[0.2em] text-sea">Start here</p>
    <h1 class="mt-2 text-3xl font-bold text-forest">Create your account</h1>
    <p class="mt-2 text-sm leading-6 text-sage">Join your team and keep shared funds organized.</p>
    <form class="mt-7 space-y-4" @submit.prevent="submit">
      <label class="block space-y-2 text-sm font-semibold text-forest">
        First name
        <input v-model.trim="firstName" class="field" autocomplete="given-name" maxlength="100" required>
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Last name
        <input v-model.trim="lastName" class="field" autocomplete="family-name" maxlength="100" required>
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Email
        <input v-model.trim="email" class="field" autocomplete="email" required type="email">
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Password
        <input
          v-model="password"
          class="field"
          autocomplete="new-password"
          maxlength="256"
          minlength="8"
          pattern="(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,256}"
          required
          type="password"
        >
        <span class="block text-xs font-normal text-sage">
          Use 8+ characters with one uppercase letter, one number, and one special character.
        </span>
      </label>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger">{{ errorMessage }}</p>
      <p v-if="successMessage" class="rounded-xl bg-green-50 p-3 text-sm text-status-success">{{ successMessage }}</p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Creating account…' : 'Create account' }}
      </button>
      <p class="text-xs leading-5 text-sage">
        By creating an account, you agree to our
        <NuxtLink class="font-semibold text-sea underline" to="/terms">Terms &amp; Conditions</NuxtLink>.
      </p>
    </form>
    <p class="mt-6 text-center text-sm text-sage">
      Already registered?
      <NuxtLink class="font-bold text-sea hover:underline" to="/login">Sign in</NuxtLink>
    </p>
  </div>
</template>
