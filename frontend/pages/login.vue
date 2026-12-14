<script setup lang="ts">
definePageMeta({ layout: 'auth' });

const auth = useAuthStore();
const route = useRoute();
const email = ref('');
const password = ref('');
const submitting = ref(false);
const errorMessage = ref('');
const reactivationMessage = ref('');
const otp = ref('');
const devOtp = ref('');
const otpRequested = ref(false);
const loginSuccessMessage = ref('');
const resetSuccess = computed(() => route.query.reset === 'success');

async function submit() {
  submitting.value = true;
  errorMessage.value = '';
  reactivationMessage.value = '';
  try {
    const result = await auth.requestLoginOtp({
      email: email.value,
      password: password.value,
    });
    otpRequested.value = true;
    devOtp.value = result.devOtp ?? '';
    loginSuccessMessage.value = result.message;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Sign-in failed. Check your credentials.';
  } finally {
    submitting.value = false;
  }
}

async function verifyOtp() {
  submitting.value = true;
  errorMessage.value = '';
  try {
    await auth.verifyLoginOtp({
      email: email.value,
      password: password.value,
      otp: otp.value.trim(),
    });
    await finishSignIn();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not verify the sign-in code.';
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
    <p v-if="resetSuccess" class="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">
      Password reset successfully. Sign in with your new password.
    </p>
    <p class="mt-2 text-sm leading-6 text-sage">Use your registered email and password.</p>
    <form v-if="!otpRequested" class="mt-7 space-y-4" @submit.prevent="submit">
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Email
        <input v-model.trim="email" class="field" autocomplete="email" required type="email">
      </label>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        Password
        <input v-model="password" class="field" autocomplete="current-password" required type="password">
      </label>
      <p class="text-right">
        <NuxtLink class="text-sm font-semibold text-sea hover:underline" to="/forgot-password">Forgot password?</NuxtLink>
      </p>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger">{{ errorMessage }}</p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Sending code…' : 'Sign in' }}
      </button>
    </form>
    <form v-else class="mt-7 space-y-4" @submit.prevent="verifyOtp">
      <p class="rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">
        {{ loginSuccessMessage || 'A 6-digit verification code has been sent.' }}
      </p>
      <p
        v-if="devOtp"
        class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
      >
        Development OTP: <strong>{{ devOtp }}</strong>
      </p>
      <label class="block space-y-2 text-sm font-semibold text-forest">
        6-digit sign-in OTP
        <input
          v-model.trim="otp"
          class="field"
          autocomplete="one-time-code"
          inputmode="numeric"
          maxlength="6"
          minlength="6"
          pattern="[0-9]{6}"
          required
        >
      </label>
      <p v-if="errorMessage" class="rounded-xl bg-red-50 p-3 text-sm text-status-danger">{{ errorMessage }}</p>
      <button class="button-primary w-full" :disabled="submitting" type="submit">
        {{ submitting ? 'Verifying…' : 'Verify & Sign In' }}
      </button>
      <button
        class="w-full text-sm font-semibold text-sea hover:underline"
        type="button"
        @click="otpRequested = false; otp = ''; devOtp = ''; errorMessage = ''"
      >
        Back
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
      Review our
      <NuxtLink class="font-bold text-sea hover:underline" to="/terms">Terms &amp; Conditions</NuxtLink>.
    </p>
    <p class="mt-4 text-center text-sm text-sage">
      New to NexusBank?
      <NuxtLink class="font-bold text-sea hover:underline" to="/register">Create an account</NuxtLink>
    </p>
  </div>
</template>
