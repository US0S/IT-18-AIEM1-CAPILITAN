<script setup lang="ts">
import type { SavingsVault } from '~/types/api';

definePageMeta({ middleware: 'auth' });

const api = useApi();
const accounts = useAccountsStore();
const vaults = ref<SavingsVault[]>([]);
const name = ref('');
const amountByVault = reactive<Record<number, string>>({});
const accountId = ref<number | null>(null);
const loading = ref(true);
const submitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const savingsUnlocked = ref(false);
const savingsPassword = ref('');
const savingsOtp = ref('');
const savingsDevOtp = ref('');
const savingsOtpRequested = ref(false);
const savingsToken = ref('');

function getSavingsToken() {
  if (!savingsToken.value) savingsToken.value = window.sessionStorage.getItem('nexusbank_savings_access') ?? '';
  return savingsToken.value;
}

async function requestSavingsOtp() {
  submitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    const result = await api<{
      sent: boolean;
      message: string;
      expiresInSeconds: number;
      devOtp?: string;
    }>('/savingsvaults/unlock/otp', {
      method: 'POST',
      body: { password: savingsPassword.value },
    });
    savingsOtpRequested.value = true;
    savingsDevOtp.value = result.devOtp ?? '';
    successMessage.value = result.message;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not request a savings verification code.';
  } finally {
    submitting.value = false;
  }
}

async function verifySavingsOtp() {
  submitting.value = true;
  errorMessage.value = '';
  try {
    const result = await api<{ savingsAccessToken: string; expiresInSeconds: number }>(
      '/savingsvaults/unlock/verify',
      { method: 'POST', body: { otp: savingsOtp.value.trim() } },
    );
    savingsToken.value = result.savingsAccessToken;
    window.sessionStorage.setItem('nexusbank_savings_access', result.savingsAccessToken);
    savingsUnlocked.value = true;
    savingsOtpRequested.value = false;
    successMessage.value = 'Savings vault access verified.';
    await load();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not verify savings access.';
  } finally {
    submitting.value = false;
  }
}

const maxActiveVaults = 3;
const activeVaults = computed(() =>
  vaults.value.filter((vault) => vault.status.toLowerCase() === 'active'),
);
const vaultLimitReached = computed(
  () => activeVaults.value.length >= maxActiveVaults,
);
const totalSavings = computed(() =>
  vaults.value.reduce((total, vault) => total + Number(vault.balance), 0),
);

function estimatedAnnualYield(vault: SavingsVault) {
  return Number(vault.balance) * Number(vault.interestRate) / 100;
}

async function load() {
  const token = getSavingsToken();
  if (!token) {
    loading.value = false;
    savingsUnlocked.value = false;
    return;
  }
  loading.value = true;
  errorMessage.value = '';
  try {
    const [data] = await Promise.all([
      api<SavingsVault[]>('/savingsvaults', { headers: { 'X-Savings-Token': token } }),
      accounts.fetchAccounts(),
    ]);
    vaults.value = data;
    accountId.value = accounts.activeAccount?.id ?? null;
    savingsUnlocked.value = true;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load savings vaults.';
  } finally {
    loading.value = false;
  }
}

async function createVault() {
  submitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await api<SavingsVault>('/savingsvaults', {
      method: 'POST',
      body: { name: name.value.trim() },
      headers: { 'X-Savings-Token': getSavingsToken() },
    });
    name.value = '';
    successMessage.value = 'Savings vault created.';
    await load();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not create the vault.';
  } finally {
    submitting.value = false;
  }
}

async function moveFunds(vault: SavingsVault, direction: 'deposit' | 'withdraw') {
  if (!accountId.value) {
    errorMessage.value = 'Your personal account is not available.';
    return;
  }
  submitting.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await api(`/savingsvaults/${vault.id}/${direction}`, {
      method: 'POST',
      body: { accountId: accountId.value, amount: Number(amountByVault[vault.id]) },
      headers: { 'X-Savings-Token': getSavingsToken() },
    });
    amountByVault[vault.id] = '';
    successMessage.value = direction === 'deposit'
      ? 'Funds moved to your savings vault.'
      : 'Funds returned to your personal balance.';
    await Promise.all([load(), accounts.fetchAccounts()]);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not move funds.';
  } finally {
    submitting.value = false;
  }
}

async function closeVault(vault: SavingsVault) {
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await api(`/savingsvaults/${vault.id}`, {
      method: 'DELETE',
      headers: { 'X-Savings-Token': getSavingsToken() },
    });
    successMessage.value = 'Savings vault closed.';
    await load();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not close the vault.';
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <NuxtLink
      class="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-primary"
      to="/dashboard"
    >
      <span aria-hidden="true">←</span>
      Back to Dashboard
    </NuxtLink>
    <article v-if="!savingsUnlocked" class="panel mx-auto max-w-xl p-6">
      <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Security verification</p>
      <h1 class="text-2xl font-bold text-navy">Verify Identity to Enter Savings Vaults</h1>
      <form v-if="!savingsOtpRequested" class="mt-5 space-y-4" @submit.prevent="requestSavingsOtp">
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Account Password
          <input v-model="savingsPassword" class="field" autocomplete="current-password" required type="password">
        </label>
        <p v-if="errorMessage" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
        <button class="button-primary w-full" :disabled="submitting" type="submit">
          {{ submitting ? 'Sending code…' : 'Request Savings OTP' }}
        </button>
      </form>
      <form v-else class="mt-5 space-y-4" @submit.prevent="verifySavingsOtp">
        <p class="rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">A 6-digit verification code has been sent.</p>
        <p v-if="savingsDevOtp" class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          Development OTP: <strong>{{ savingsDevOtp }}</strong>
        </p>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          6-digit verification code
          <input v-model.trim="savingsOtp" class="field" autocomplete="one-time-code" inputmode="numeric" maxlength="6" minlength="6" pattern="[0-9]{6}" required>
        </label>
        <p v-if="errorMessage" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
        <button class="button-primary w-full" :disabled="submitting" type="submit">
          {{ submitting ? 'Verifying…' : 'Verify & Enter Savings' }}
        </button>
      </form>
    </article>
    <template v-else>
    <header class="mb-7">
      <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Personal savings</p>
      <h1 class="text-3xl font-bold text-navy sm:text-4xl">Savings Vaults</h1>
      <p class="mt-2 text-sm text-slate-600">Set aside money toward your goals and move it back whenever you need it.</p>
    </header>
    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
    <p v-if="successMessage" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ successMessage }}</p>
    <div class="mb-6 grid gap-4 sm:grid-cols-2">
      <article class="panel p-5"><p class="text-sm text-slate-600">Total savings</p><p class="mt-1 text-3xl font-bold text-navy">{{ formatPhp(totalSavings) }}</p></article>
      <article class="panel p-5"><p class="text-sm text-slate-600">Personal balance</p><p class="mt-1 text-3xl font-bold text-navy">{{ formatPhp(accounts.activeAccount?.balance ?? 0) }}</p></article>
    </div>
    <form class="panel mb-6 space-y-4 p-5" @submit.prevent="createVault">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold text-navy">Create a savings vault</h2>
          <p class="mt-1 text-sm text-slate-600">You can have up to 3 active vaults at a time.</p>
        </div>
        <span class="rounded-full bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary">
          Active vaults: {{ activeVaults.length }} / {{ maxActiveVaults }}
        </span>
      </header>
      <p v-if="vaultLimitReached" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800" role="status">
        You have reached the 3-vault limit. Close an empty vault to make room for a new one.
      </p>
      <div class="flex flex-wrap items-end gap-3">
        <label class="min-w-60 flex-1 space-y-2 text-sm font-semibold text-navy">
          Vault name
          <input
            v-model.trim="name"
            class="field"
            :disabled="vaultLimitReached || submitting"
            maxlength="100"
            required
          >
        </label>
        <button class="button-primary" :disabled="submitting || vaultLimitReached" type="submit">
          {{ submitting ? 'Creating…' : 'Create a Savings Vault' }}
        </button>
      </div>
    </form>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading your savings…</p>
    <div v-else-if="vaults.length" class="grid gap-5 md:grid-cols-2">
      <article v-for="vault in vaults" :key="vault.id" class="panel p-6">
        <div class="flex items-start justify-between gap-3">
          <div><h2 class="text-lg font-bold text-navy">{{ vault.name }}</h2><p class="mt-1 text-sm capitalize text-slate-600">{{ vault.status }}</p></div>
          <span class="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{{ Number(vault.interestRate).toFixed(4) }}% p.a. interest</span>
        </div>
        <p class="my-4 text-3xl font-bold text-navy">{{ formatPhp(vault.balance) }}</p>
        <dl class="mb-4 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs font-semibold uppercase text-slate-500">Estimated Annual Yield</dt>
            <dd class="mt-1 font-semibold text-navy">{{ formatPhp(estimatedAnnualYield(vault)) }}</dd>
          </div>
          <div>
            <dt class="text-xs font-semibold uppercase text-slate-500">Last Accrued</dt>
            <dd class="mt-1 text-navy">{{ vault.lastAccruedAt ? new Date(vault.lastAccruedAt).toLocaleString() : 'Not accrued yet' }}</dd>
          </div>
        </dl>
        <label class="mb-3 block space-y-2 text-sm font-semibold text-navy">
          Amount (PHP)
          <input v-model="amountByVault[vault.id]" class="field" min="0.01" step="0.01" type="number" required>
        </label>
        <label v-if="accounts.accounts.length > 1" class="mb-4 block space-y-2 text-sm font-semibold text-navy">
          Transfer from/to personal account
          <select v-model.number="accountId" class="field" required>
            <option v-for="account in accounts.accounts" :key="account.id" :value="account.id">{{ account.accountNumber }} · {{ formatPhp(account.balance) }}</option>
          </select>
        </label>
        <p v-else-if="accounts.activeAccount" class="mb-4 text-sm text-slate-600">
          Transfers use your primary account: {{ accounts.activeAccount.accountNumber }} · {{ formatPhp(accounts.activeAccount.balance) }}
        </p>
        <p v-else class="mb-4 text-sm text-red-700" role="alert">Your personal account is not available.</p>
        <div class="flex flex-wrap gap-2">
          <button class="btn" :disabled="submitting || vault.status !== 'active'" type="button" @click="moveFunds(vault, 'deposit')">Save / Deposit</button>
          <button class="btn btn-secondary" :disabled="submitting || vault.status !== 'active'" type="button" @click="moveFunds(vault, 'withdraw')">Withdraw</button>
          <button class="text-sm font-semibold text-red-700" :disabled="Number(vault.balance) > 0" type="button" @click="closeVault(vault)">Close vault</button>
        </div>
      </article>
    </div>
    <p v-else class="panel p-8 text-center text-slate-600">You have not created a savings vault yet.</p>
    </template>
  </section>
</template>
