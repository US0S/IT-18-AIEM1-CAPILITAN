<script setup lang="ts">
import type { PaymentResult } from "~/types/api";

type Flow = "deposit" | "withdraw";

const props = defineProps<{ flow: Flow }>();
const accountsStore = useAccountsStore();
const transactionsStore = useTransactionsStore();
const auth = useAuthStore();
const { notify } = useAppNotification();
const api = useApi();
const route = useRoute();
const accountId = computed(() => accountsStore.activeAccount?.id ?? null);
const amount = ref("");
const paymentMethod = ref<"GCASH" | "PAYMAYA" | "QRPH" | "ALL">("ALL");
const payoutChannel = ref<"PH_GCASH" | "PH_PAYMAYA" | "PH_BDO" | "PH_BPI">(
  "PH_GCASH",
);
const accountHolderName = ref("");
const submitting = ref(false);
const loading = ref(true);
const syncing = ref(false);
const errorMessage = ref("");
const statusMessage = ref("");
const otp = ref("");
const otpExpiresAt = ref("");
const otpRequested = ref(false);
const devOtp = ref("");
const destinationType = ref<"NEXUS_ACCOUNT" | "EXTERNAL">("EXTERNAL");
const recipientIdentifier = ref("");
const recipientName = ref("");
const recipientAccountNumber = ref("");
const recipientLookupError = ref("");
const recipientVerified = ref(false);
const withdrawalNote = ref("");
const checkoutOpen = ref(false);
const cashInConfirmationOpen = ref(false);
const result = ref<PaymentResult | null>(null);
const pendingDepositKey = "nexusbank-pending-deposit";

const checkoutUrl = computed(
  () => result.value?.invoiceUrl ?? result.value?.paymentAction?.url ?? null,
);
const payoutChannelName = computed(
  () =>
    ({
      PH_GCASH: "GCash",
      PH_PAYMAYA: "Maya",
      PH_BDO: "BDO",
      PH_BPI: "BPI",
    })[payoutChannel.value],
);
const paymentMethodName = computed(
  () =>
    ({
      GCASH: "GCash",
      PAYMAYA: "Maya",
      QRPH: "QRPH",
      ALL: "All Xendit Checkout Methods",
    })[paymentMethod.value],
);

async function loadAccounts() {
  loading.value = true;
  errorMessage.value = "";
  try {
    await accountsStore.fetchAccounts();
    if (props.flow === "withdraw" && auth.user) {
      const profile = await api<{
        nickname: string | null;
        firstName: string | null;
        lastName: string | null;
        fullName: string;
      }>(`/users/${auth.user.id}/profile`);
      accountHolderName.value =
        profile.nickname ||
        [profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
        profile.fullName;
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : "Could not load your accounts.";
  } finally {
    loading.value = false;
  }
}

async function submit() {
  if (props.flow === "withdraw" && !accountId.value) {
    errorMessage.value =
      "Your personal account is not available. Refresh and try again.";
    return;
  }
  if (
    props.flow === "withdraw" &&
    destinationType.value === "NEXUS_ACCOUNT" &&
    !recipientVerified.value
  ) {
    errorMessage.value = "Verify the NexusBank recipient before requesting a withdrawal OTP.";
    return;
  }

  errorMessage.value = "";
  if (props.flow === "withdraw" && otpRequested.value) {
    await confirmTransaction();
  } else if (props.flow === "withdraw") {
    await requestWithdrawalOtp();
  } else {
    cashInConfirmationOpen.value = true;
  }
}

async function verifyRecipient() {
  recipientLookupError.value = "";
  recipientVerified.value = false;
  recipientName.value = "";
  recipientAccountNumber.value = "";
  if (!recipientIdentifier.value.trim()) {
    recipientLookupError.value = "Enter an account number or email.";
    return;
  }
  try {
    const result = await api<{
      found: boolean;
      accountNumber: string;
      recipientName: string;
    }>(`/accounts/lookup?identifier=${encodeURIComponent(recipientIdentifier.value.trim())}`);
    recipientVerified.value = true;
    recipientName.value = result.recipientName;
    recipientAccountNumber.value = result.accountNumber;
  } catch (error) {
    recipientLookupError.value =
      error instanceof Error ? error.message : "Could not verify the recipient.";
  }
}

async function requestWithdrawalOtp() {
  const activeAccountId = accountId.value;
  if (!activeAccountId) return;
  submitting.value = true;
  errorMessage.value = "";
  try {
    const response = await accountsStore.requestWithdrawalOtp(activeAccountId, {
      amount: Number(amount.value),
      channelCode: payoutChannel.value,
      accountHolderName: accountHolderName.value.trim(),
      destinationType: destinationType.value,
      channel: payoutChannel.value,
      recipientIdentifier: recipientIdentifier.value.trim(),
      note: withdrawalNote.value.trim(),
    });
    otpRequested.value = true;
    devOtp.value = response.devOtp ?? "";
    otpExpiresAt.value = response.expiresAt;
    statusMessage.value =
      "Verification required: External withdrawals transfer funds out of your NexusBank account";
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : "Could not request the withdrawal OTP.";
  } finally {
    submitting.value = false;
  }
}

async function confirmTransaction() {
  submitting.value = true;
  errorMessage.value = "";
  result.value = null;
  try {
    if (props.flow === "deposit") {
      const depositResult = await accountsStore.cashIn({
        amount: Number(amount.value),
        paymentMethod: paymentMethod.value,
      });
      result.value = depositResult;
      if (!checkoutUrl.value || !depositResult.referenceNo) {
        throw new Error(
          "The checkout provider did not return a valid payment URL.",
        );
      }
      window.sessionStorage.setItem(pendingDepositKey, depositResult.referenceNo);
      cashInConfirmationOpen.value = false;
      checkoutOpen.value = true;
    } else {
      const activeAccountId = accountId.value;
      if (!activeAccountId) {
        throw new Error(
          "Your personal account is not available. Refresh and try again.",
        );
      }
      if (!/^\d{6}$/.test(otp.value)) {
        throw new Error("Enter the 6-digit withdrawal OTP.");
      }
      const withdrawalResult = await accountsStore.confirmWithdrawal(activeAccountId, {
        amount: Number(amount.value),
        channelCode: payoutChannel.value,
        accountHolderName: accountHolderName.value.trim(),
        otp: otp.value,
        destinationType: destinationType.value,
        channel: payoutChannel.value,
        recipientIdentifier: recipientIdentifier.value.trim(),
        note: withdrawalNote.value.trim(),
      });
      result.value = withdrawalResult;
      if (withdrawalResult.paymentStatus === 'FAILED') {
        statusMessage.value = 'The withdrawal was not completed. Review the status below before trying again.';
        return;
      }

      let refreshWarning = '';
      try {
        await Promise.all([
          accountsStore.fetchAccounts(),
          transactionsStore.fetchTransactions(),
        ]);
      } catch (error) {
        refreshWarning = error instanceof Error
          ? `Account or transaction details could not refresh: ${error.message}`
          : 'Account or transaction details could not refresh.';
      }

      const withdrawalMessage = withdrawalResult.paymentStatus === 'COMPLETED'
        ? 'Withdrawal completed.'
        : 'Withdrawal submitted and is waiting for confirmation.';
      const referenceMessage = withdrawalResult.referenceNo
        ? ` Ref: ${withdrawalResult.referenceNo}.`
        : '';
      notify(
        `${withdrawalMessage}${referenceMessage}${refreshWarning ? ` ${refreshWarning}` : ''}`,
        refreshWarning ? 'warning' : 'success',
      );

      amount.value = '';
      otp.value = '';
      otpExpiresAt.value = '';
      otpRequested.value = false;
      devOtp.value = '';
      recipientIdentifier.value = '';
      recipientName.value = '';
      recipientAccountNumber.value = '';
      recipientVerified.value = false;
      withdrawalNote.value = '';
      cashInConfirmationOpen.value = false;
      await navigateTo('/dashboard');
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "The payment request could not be completed.";
  } finally {
    submitting.value = false;
  }
}

async function syncCashIn(referenceNo: string) {
  syncing.value = true;
  errorMessage.value = "";
  try {
    const synced = await accountsStore.syncCashIn(referenceNo);
    result.value = synced;
    await Promise.all([
      accountsStore.fetchAccounts(),
      transactionsStore.fetchTransactions(),
    ]);
    if (synced.paymentStatus === "COMPLETED") {
      statusMessage.value =
        "Payment confirmed. Your personal balance is updated.";
      window.sessionStorage.removeItem(pendingDepositKey);
    } else if (synced.paymentStatus === "FAILED") {
      statusMessage.value =
        "Xendit reports that this payment did not complete.";
      window.sessionStorage.removeItem(pendingDepositKey);
    } else {
      statusMessage.value =
        "Payment is still pending. You can check again shortly.";
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Could not verify the payment status.";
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
  if (props.flow !== "deposit") return;

  const queryReference = route.query.referenceNo;
  const referenceNo =
    (typeof queryReference === "string" && queryReference) ||
    window.sessionStorage.getItem(pendingDepositKey);
  if (route.query.status === "success" || route.query.status === "failed") {
    statusMessage.value =
      route.query.status === "success"
        ? "Returned from checkout. Verifying payment with Xendit…"
        : "Returned from checkout. Checking the payment status…";
    if (referenceNo) await syncCashIn(referenceNo);
  }
});
</script>

<template>
  <section class="mx-auto max-w-3xl">
    <NuxtLink
      class="mb-5 inline-block text-sm font-semibold text-primary"
      to="/dashboard"
      >← Back</NuxtLink
    >
    <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">
      Personal account
    </p>
    <h1 class="text-3xl font-bold text-navy">
      {{ flow === "deposit" ? "Deposit Funds" : "Withdraw Funds" }}
    </h1>
    <p class="mt-2 text-sm leading-6 text-slate-600">
      {{
        flow === "deposit"
          ? "Add simulated funds to your personal NexusBank account."
          : "Verification required: External withdrawals transfer funds out of your NexusBank account"
      }}
    </p>

    <form class="panel mt-7 space-y-5 p-6 sm:p-8" @submit.prevent="submit">
      <p v-if="accountsStore.activeAccount" class="text-sm text-slate-600">
        Personal balance: {{ formatPhp(accountsStore.activeAccount.balance) }}
      </p>
      <p
        v-if="statusMessage"
        class="rounded-lg bg-blue-50 p-3 text-sm text-blue-800"
        role="status"
      >
        {{ syncing ? "Checking Xendit payment status…" : statusMessage }}
      </p>
      <div v-if="flow === 'withdraw'" class="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        <button
          class="rounded-lg px-3 py-2 text-sm font-semibold"
          :class="destinationType === 'NEXUS_ACCOUNT' ? 'bg-white text-navy shadow' : 'text-slate-600'"
          type="button"
          @click="destinationType = 'NEXUS_ACCOUNT'; recipientVerified = false"
        >
          Existing NexusBank Account
        </button>
        <button
          class="rounded-lg px-3 py-2 text-sm font-semibold"
          :class="destinationType === 'EXTERNAL' ? 'bg-white text-navy shadow' : 'text-slate-600'"
          type="button"
          @click="destinationType = 'EXTERNAL'"
        >
          External Payout Channel
        </button>
      </div>
      <label class="block space-y-2 text-sm font-semibold text-navy">
        Amount (PHP)
        <input
          v-model="amount"
          class="field"
          min="0.01"
          required
          step="0.01"
          type="number"
        />
      </label>

      <label
        v-if="flow === 'deposit'"
        class="block space-y-2 text-sm font-semibold text-navy"
      >
        Payment method
        <select v-model="paymentMethod" class="field">
          <option value="GCASH">GCash</option>
          <option value="PAYMAYA">Maya</option>
          <option value="QRPH">QRPH</option>
          <option value="ALL">All Xendit Checkout Methods</option>
        </select>
      </label>
      <template v-else>
        <template v-if="destinationType === 'NEXUS_ACCOUNT'">
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Recipient Account Number or Email
            <input
              v-model.trim="recipientIdentifier"
              class="field"
              placeholder="Enter NB-... account number or registered email"
              required
              @input="recipientVerified = false"
            />
          </label>
          <button class="btn btn-secondary" type="button" @click="verifyRecipient">
            Verify recipient
          </button>
          <p v-if="recipientLookupError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
            {{ recipientLookupError }}
          </p>
          <p v-if="recipientVerified" class="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">
            Verified recipient: {{ recipientName }} · {{ recipientAccountNumber }}
          </p>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Note / Purpose
            <input v-model.trim="withdrawalNote" class="field" maxlength="180">
          </label>
        </template>
        <template v-else>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Payout channel
            <select v-model="payoutChannel" class="field">
              <option value="PH_GCASH">GCash</option>
              <option value="PH_PAYMAYA">Maya</option>
              <option value="PH_BDO">Bank Transfer</option>
              <option value="PH_BPI">Bank Transfer</option>
            </select>
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Account holder name
            <input
              v-model.trim="accountHolderName"
              class="field"
              autocomplete="name"
              maxlength="100"
              required
            />
          </label>
        </template>
      </template>

      <p
        v-if="flow === 'withdraw' && otpRequested"
        class="rounded-xl bg-green-50 p-3 text-sm text-green-800"
        role="status"
      >
        A 6-digit verification code has been sent.
      </p>
      <p
        v-if="flow === 'withdraw' && devOtp"
        class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
      >
        Development OTP: <strong>{{ devOtp }}</strong>
      </p>

      <label
        v-if="flow === 'withdraw' && otpRequested"
        class="block space-y-2 text-sm font-semibold text-navy"
      >
        6-digit withdrawal OTP
        <input
          v-model="otp"
          class="field"
          autocomplete="one-time-code"
          inputmode="numeric"
          maxlength="6"
          minlength="6"
          pattern="[0-9]{6}"
          required
        />
        <small v-if="otpExpiresAt" class="block font-normal text-slate-500">
          OTP expires at {{ new Date(otpExpiresAt).toLocaleTimeString() }}
        </small>
      </label>

      <p
        v-if="errorMessage"
        class="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        role="alert"
      >
        {{ errorMessage }}
      </p>
      <div
        v-if="result"
        class="rounded-lg p-4 text-sm"
        role="status"
        :class="
          result.paymentStatus === 'COMPLETED'
            ? 'bg-green-50 text-green-800'
            : result.paymentStatus === 'PENDING'
              ? 'bg-amber-50 text-amber-800'
              : 'bg-red-50 text-red-800'
        "
      >
        <p class="font-semibold">
          {{
            flow === "deposit"
              ? "Deposit request created."
              : result.paymentStatus === "COMPLETED"
                ? `Withdrawal completed! ${formatPhp(Number(amount))} has been transferred to ${payoutChannelName}.`
                : result.paymentStatus === "PENDING"
                  ? "Withdrawal submitted and is waiting for confirmation."
                  : `Withdrawal status: ${result.paymentStatus}.`
          }}
        </p>
        <p v-if="result.referenceNo" class="mt-1">
          Reference: {{ result.referenceNo }}
        </p>
        <p class="mt-1">Payment status: {{ result.paymentStatus }}</p>
        <NuxtLink
          v-if="flow === 'withdraw'"
          class="mt-3 inline-flex font-semibold underline"
          to="/transactions"
          >View transactions</NuxtLink
        >
        <button
          v-if="flow === 'deposit' && checkoutUrl"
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
          >Continue to secure checkout</a
        >
      </div>
      <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <NuxtLink
          v-if="flow === 'withdraw'"
          class="btn btn-secondary w-full sm:w-auto"
          to="/dashboard"
        >
          Cancel
        </NuxtLink>
        <button
          class="button-primary w-full sm:w-auto"
          :disabled="
            submitting ||
            loading ||
            (flow === 'withdraw' && !accountsStore.accounts.length)
          "
          type="submit"
        >
          {{
            submitting
              ? "Submitting…"
              : flow === "deposit"
                ? "Deposit"
                : otpRequested
                  ? "Confirm Withdrawal"
                  : "Request Withdrawal OTP"
          }}
        </button>
      </div>
    </form>

    <div
      v-if="cashInConfirmationOpen"
      class="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-4"
      role="presentation"
      @click.self="cashInConfirmationOpen = false"
    >
      <section
        class="w-[calc(100vw-2rem)] max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="deposit-confirmation-title"
      >
        <h2 id="deposit-confirmation-title" class="text-xl font-bold text-navy">
          {{
            flow === "deposit"
              ? "Confirm deposit details"
              : "Confirm withdrawal details"
          }}
        </h2>
        <p class="mt-2 text-sm text-slate-600">
          {{
            flow === "deposit"
              ? "Review the amount and payment method before creating your checkout."
              : "Review the amount and destination before confirming your withdrawal."
          }}
        </p>
        <dl class="mt-5 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div class="flex justify-between gap-3">
            <dt class="text-slate-600">Amount</dt>
            <dd class="font-semibold text-navy">
              {{ formatPhp(Number(amount)) }}
            </dd>
          </div>
          <div v-if="flow === 'deposit'" class="flex justify-between gap-3">
            <dt class="text-slate-600">Payment method</dt>
            <dd class="text-right font-semibold text-navy">
              {{ paymentMethodName }}
            </dd>
          </div>
          <template v-else>
            <div class="flex justify-between gap-3">
              <dt class="text-slate-600">Payout channel</dt>
              <dd class="text-right font-semibold text-navy">
                {{ payoutChannelName }}
              </dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-slate-600">Account holder</dt>
              <dd class="text-right font-semibold text-navy">
                {{ accountHolderName }}
              </dd>
            </div>
          </template>
        </dl>
        <p
          v-if="errorMessage"
          class="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
          role="alert"
        >
          {{ errorMessage }}
        </p>
        <div class="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            class="btn btn-secondary"
            :disabled="submitting"
            type="button"
            @click="cashInConfirmationOpen = false"
          >
            Cancel
          </button>
          <button
            class="button-primary"
            :disabled="submitting"
            type="button"
            @click="confirmTransaction"
          >
            {{
              submitting
                ? flow === "deposit"
                  ? "Creating checkout…"
                  : "Submitting withdrawal…"
                : flow === "deposit"
                  ? "Confirm and continue"
                  : "Confirm Withdrawal"
            }}
          </button>
        </div>
      </section>
    </div>

    <div
      v-if="checkoutOpen && checkoutUrl"
      class="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Xendit checkout"
      @click.self="closeCheckout"
    >
      <section
        class="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <header
          class="flex items-center justify-between border-b border-slate-200 px-4 py-3"
        >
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
