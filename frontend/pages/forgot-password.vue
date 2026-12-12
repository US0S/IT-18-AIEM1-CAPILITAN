<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const api = useApi();
const route = useRoute();
const step = ref<'email' | 'reset'>('email');
const email = ref(typeof route.query.email === 'string' ? route.query.email : '');
const otp = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const devOtp = ref('');

async function requestCode() {
  submitting.value = true;
  errorMessage.value = '';
  try {
    const result = await api<{ message: string; devOtp?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email: email.value.trim() },
    });
    devOtp.value = result.devOtp ?? '';
    successMessage.value = result.message;
    step.value = 'reset';
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Could not request a password reset code.';
  } finally {
    submitting.value = false;
  }
}

async function resetPassword() {
  if (newPassword.value !== confirmPassword.value) {
    errorMessage.value = 'Passwords do not match.';
    return;
  }
  if (!/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,256}$/.test(newPassword.value)) {
    errorMessage.value =
      'Password must have at least 8 characters, one uppercase letter, one number, and one special character.';
    return;
  }
  submitting.value = true;
  errorMessage.value = '';
  try {
    await api<{ reset: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: {
        email: email.value.trim(),
        otp: otp.value.trim(),
        newPassword: newPassword.value,
      },
    });
    await navigateTo('/login?reset=success');
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? error.message
      : 'Could not reset the password.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div>
    <p class="text-xs font-bold uppercase tracking-[0.2em] text-sea">Account recovery</p>
    <h1 class="mt-2 text-3xl font-bold text-forest">Reset your password</h1>

    <form v-if="step === 'email'" class="mt-7 space-y-4" @submit.prevent="requestCode">
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Email
        <input v-model.trim="email" class="field" autocomplete="email" required type="email">
      </label>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger" role="alert">
        {{ errorMessage }}
      </p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Sending code…' : 'Send verification code' }}
      </button>
    </form>

    <form v-else class="mt-7 space-y-4" @submit.prevent="resetPassword">
      <p class="rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">{{ successMessage }}</p>
      <p v-if="devOtp" class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Development OTP: <strong>{{ devOtp }}</strong>
      </p>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        6-digit code
        <input v-model.trim="otp" class="field" autocomplete="one-time-code" maxlength="6" minlength="6" pattern="[0-9]{6}" required inputmode="numeric">
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        New password
        <input
          v-model="newPassword"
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
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Confirm password
        <input v-model="confirmPassword" class="field" autocomplete="new-password" minlength="8" required type="password">
      </label>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger" role="alert">
        {{ errorMessage }}
      </p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Resetting…' : 'Reset password' }}
      </button>
    </form>

    <p class="mt-6 text-center text-sm text-sage">
      Remembered it?
      <NuxtLink class="font-bold text-sea hover:underline" to="/login">Back to sign in</NuxtLink>
    </p>
  </div>
</template>
