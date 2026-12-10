<script setup lang="ts">
import type { PaymentResult } from '~/types/api';

type Flow = 'cash-in' | 'cash-out';

const props = defineProps<{ flow: Flow }>();
const accountsStore = useAccountsStore();
const transactionsStore = useTransactionsStore();
const auth = useAuthStore();
const api = useApi();
const route = useRoute();
const accountId = computed(() => accountsStore.activeAccount?.id ?? null);
const amount = ref('');
const paymentMethod = ref<'GCASH' | 'PAYMAYA' | 'QRPH' | 'ALL'>('ALL');
const payoutChannel = ref<'PH_GCASH' | 'PH_PAYMAYA' | 'PH_BDO' | 'PH_BPI'>('PH_GCASH');
const accountHolderName = ref('');
const submitting = ref(false);
const loading = ref(true);
const syncing = ref(false);
const errorMessage = ref('');
const statusMessage = ref('');
const checkoutOpen = ref(false);
const result = ref<PaymentResult | null>(null);
const pendingCashInKey = 'nexusbank-pending-cash-in';

const checkoutUrl = computed(
  () => result.value?.invoiceUrl ?? result.value?.paymentAction?.url ?? null,
);
const payoutChannelName = computed(() => ({
  PH_GCASH: 'GCash',
  PH_PAYMAYA: 'Maya',
  PH_BDO: 'BDO',
  PH_BPI: 'BPI',
})[payoutChannel.value]);

async function loadAccounts() {
  loading.value = true;
  errorMessage.value = '';
  try {
    await accountsStore.fetchAccounts();
    if (props.flow === 'cash-out' && auth.user) {
      const profile = await api<{ nickname: string | null; firstName: string | null; lastName: string | null; fullName: string }>(
        `/users/${auth.user.id}/profile`,
      );
      accountHolderName.value = profile.nickname
        || [profile.firstName, profile.lastName].filter(Boolean).join(' ')
        || profile.fullName;
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load your accounts.';
  } finally {
    loading.value = false;
  }
}

async function submit() {
  if (props.flow === 'cash-out' && !accountId.value) {
    errorMessage.value = 'Your personal account is not available. Refresh and try again.';
    return;
  }

  submitting.value = true;
  errorMessage.value = '';
  result.value = null;
  try {
    const value = Number(amount.value);
    if (props.flow === 'cash-in') {
      result.value = await accountsStore.cashIn({
        amount: value,
        paymentMethod: paymentMethod.value,
      });
    } else {
      const activeAccountId = accountId.value;
      if (!activeAccountId) {
        throw new Error('Your personal account is not available. Refresh and try again.');
      }
      result.value = await accountsStore.cashOut(activeAccountId, {
        amount: value,
        channelCode: payoutChannel.value,
        accountHolderName: accountHolderName.value.trim(),
      });
      await Promise.all([
        accountsStore.fetchAccounts(),
        transactionsStore.fetchTransactions(),
      ]).catch((error: unknown) => {
        errorMessage.value = error instanceof Error
          ? `Cash-out submitted, but account or transaction details could not refresh: ${error.message}`
          : 'Cash-out submitted, but account or transaction details could not refresh.';
      });
    }
    if (props.flow === 'cash-in') {
      if (!checkoutUrl.value || !result.value.referenceNo) {
        throw new Error('The checkout provider did not return a valid payment URL.');
      }
      if (import.meta.client) {
        window.sessionStorage.setItem(pendingCashInKey, result.value.referenceNo);
      }
      checkoutOpen.value = true;
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'The payment request could not be completed.';
  } finally {
    submitting.value = false;
  }
}

async function syncCashIn(referenceNo: string) {
  syncing.value = true;
  errorMessage.value = '';
  try {
    result.value = await accountsStore.syncCashIn(referenceNo);
    await Promise.all([
      accountsStore.fetchAccounts(),
      transactionsStore.fetchTransactions(),
    ]);
    if (result.value.paymentStatus === 'COMPLETED') {
      statusMessage.value = 'Payment confirmed. Your personal balance is updated.';
      window.sessionStorage.removeItem(pendingCashInKey);
    } else if (result.value.paymentStatus === 'FAILED') {
      statusMessage.value = 'Xendit reports that this payment did not complete.';
      window.sessionStorage.removeItem(pendingCashInKey);
    } else {
      statusMessage.value = 'Payment is still pending. You can check again shortly.';
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not verify the payment status.';
  } finally {
    syncing.value = false;
  }
}

function closeCheckout() {
  checkoutOpen.value = false;
  if (result.value?.referenceNo) void syncCashIn(result.value.referenceNo);
}

function openFullPageCheckout() {
  if (checkoutUrl.value) window.location.assign(checkoutUrl.value);
}

onMounted(async () => {
  await loadAccounts();
  if (props.flow !== 'cash-in') return;

  const queryReference = route.query.referenceNo;
  const referenceNo =
    (typeof queryReference === 'string' && queryReference) ||
    window.sessionStorage.getItem(pendingCashInKey);
  if (route.query.status === 'success' || route.query.status === 'failed') {
    statusMessage.value =
      route.query.status === 'success'
        ? 'Returned from checkout. Verifying payment with Xendit…'
        : 'Returned from checkout. Checking the payment status…';
    if (referenceNo) await syncCashIn(referenceNo);
  }
});
</script>

<template>
  <section class="mx-auto max-w-3xl">
    <NuxtLink class="mb-5 inline-block text-sm font-semibold text-primary" to="/dashboard">← Back</NuxtLink>
    <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Personal account</p>
    <h1 class="text-3xl font-bold text-navy">
      {{ flow === 'cash-in' ? 'Cash-In' : 'Cash-Out' }}
    </h1>
    <p class="mt-2 text-sm leading-6 text-slate-600">
      {{ flow === 'cash-in'
        ? 'Create a secure Xendit sandbox checkout for your personal account.'
        : 'Request a Xendit sandbox payout to a supported Philippine channel.' }}
    </p>

    <form class="panel mt-7 space-y-5 p-6 sm:p-8" @submit.prevent="submit">
      <p v-if="accountsStore.activeAccount" class="text-sm text-slate-600">
        Personal balance: {{ formatPhp(accountsStore.activeAccount.balance) }}
      </p>
      <p v-if="statusMessage" class="rounded-lg bg-blue-50 p-3 text-sm text-blue-800" role="status">
        {{ syncing ? 'Checking Xendit payment status…' : statusMessage }}
      </p>
      <label class="block space-y-2 text-sm font-semibold text-navy">
        Amount (PHP)
        <input v-model="amount" class="field" min="0.01" required step="0.01" type="number">
      </label>

      <label v-if="flow === 'cash-in'" class="block space-y-2 text-sm font-semibold text-navy">
        Payment method
        <select v-model="paymentMethod" class="field">
          <option value="GCASH">GCash</option>
          <option value="PAYMAYA">Maya</option>
          <option value="QRPH">QRPH</option>
          <option value="ALL">All Xendit Checkout Methods</option>
        </select>
      </label>
      <template v-else>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Payout channel
          <select v-model="payoutChannel" class="field">
            <option value="PH_GCASH">GCash</option>
            <option value="PH_PAYMAYA">Maya</option>
            <option value="PH_BDO">BDO</option>
            <option value="PH_BPI">BPI</option>
          </select>
        </label>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Account holder name
          <input v-model.trim="accountHolderName" class="field" autocomplete="name" maxlength="100" required>
        </label>
      </template>

      <p v-if="errorMessage" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
        {{ errorMessage }}
      </p>
      <div
        v-if="result"
        class="rounded-lg p-4 text-sm"
        role="status"
        :class="result.paymentStatus === 'COMPLETED'
          ? 'bg-green-50 text-green-800'
          : result.paymentStatus === 'PENDING'
            ? 'bg-amber-50 text-amber-800'
            : 'bg-red-50 text-red-800'"
      >
        <p class="font-semibold">
          {{ flow === 'cash-in'
            ? 'Cash-in request created.'
            : result.paymentStatus === 'COMPLETED'
              ? `Cash-out completed! ${formatPhp(Number(amount))} has been disbursed via ${payoutChannelName}.`
              : result.paymentStatus === 'PENDING'
                ? 'Cash-out submitted and is waiting for Xendit payout confirmation.'
                : `Cash-out status: ${result.paymentStatus}.` }}
        </p>
        <p v-if="result.referenceNo" class="mt-1">Reference: {{ result.referenceNo }}</p>
        <p class="mt-1">Payment status: {{ result.paymentStatus }}</p>
        <NuxtLink
          v-if="flow === 'cash-out'"
          class="mt-3 inline-flex font-semibold underline"
          to="/transactions"
        >View transactions</NuxtLink>
        <button
          v-if="flow === 'cash-in' && checkoutUrl"
          class="mt-3 inline-flex rounded-full bg-primary px-4 py-2 font-semibold text-white hover:bg-primary-hover"
          type="button"
          @click="openFullPageCheckout"
        >
          Open Full-Page Checkout
        </button>
        <a
          v-else-if="result.paymentAction?.type === 'REDIRECT'"
          class="mt-3 inline-flex rounded-full bg-primary px-4 py-2 font-semibold text-white no-underline hover:bg-primary-hover"
          :href="result.paymentAction.url"
        >Continue to secure checkout</a>
      </div>
      <button
        class="button-primary"
        :disabled="submitting || loading || (flow === 'cash-out' && !accountsStore.accounts.length)"
        type="submit"
      >
        {{ submitting ? 'Submitting…' : flow === 'cash-in' ? 'Create cash-in' : 'Request cash-out' }}
      </button>
    </form>

    <div
      v-if="checkoutOpen && checkoutUrl"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Xendit checkout"
      @click.self="closeCheckout"
    >
      <section class="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header class="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 class="font-semibold text-navy">Secure Xendit Checkout</h2>
          <button
            class="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            type="button"
            :disabled="syncing"
            @click="closeCheckout"
          >
            Close and check payment
          </button>
        </header>
        <iframe
          class="min-h-0 flex-1 border-0"
          :src="checkoutUrl"
          title="Xendit hosted checkout"
          allow="payment"
        />
        <footer class="border-t border-slate-200 px-4 py-3 text-right">
          <button
            class="text-sm font-semibold text-primary underline"
            type="button"
            @click="openFullPageCheckout"
          >
            Open Full-Page Checkout
          </button>
        </footer>
      </section>
    </div>
  </section>
</template>
