<script setup lang="ts">
definePageMeta({ middleware: "auth" });

const auth = useAuthStore();
const accounts = useAccountsStore();
const groups = useGroupsStore();
const loading = ref(true);
const errorMessage = ref("");

async function load() {
  loading.value = true;
  errorMessage.value = "";
  try {
    await Promise.all([accounts.fetchAccounts(), groups.fetchGroups()]);
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Could not load your account summary.";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto min-w-0 max-w-7xl">
    <header class="mb-7">
      <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">
        Personal account
      </p>
      <h1 class="text-3xl font-bold tracking-tight text-navy sm:text-4xl">
        Welcome{{
          auth.user?.nickname || auth.user?.firstName
            ? `, ${auth.user.nickname || auth.user.firstName}`
            : ""
        }}
      </h1>
      <p class="mt-2 text-sm text-slate-600">
        Your personal account and group balances at a glance.
      </p>
    </header>

    <p
      v-if="errorMessage"
      class="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <div v-if="loading" class="panel p-8 text-sm text-slate-600">
      Loading your balances…
    </div>
    <template v-else>
      <section class="mb-8 grid gap-4 sm:grid-cols-2" aria-label="Balances">
        <article class="balance-card min-w-0">
          <p>Personal account balance</p>
          <template v-if="accounts.activeAccount">
            <h2>{{ formatPhp(accounts.activeAccount.balance) }}</h2>
            <span class="break-all text-xs sm:break-normal sm:text-sm">
              Account {{ accounts.activeAccount.accountNumber }}
            </span>
          </template>
          <h2 v-else>Not available</h2>
        </article>
        <article class="balance-card min-w-0">
          <p>Total across your group wallets</p>
          <h2>
            {{
              formatPhp(
                groups.groups.reduce(
                  (sum, group) => sum + Number(group.balance),
                  0,
                ),
              )
            }}
          </h2>
          <span
            >{{ groups.groups.length }} wallet{{
              groups.groups.length === 1 ? "" : "s"
            }}</span
          >
        </article>
      </section>

      <div class="mb-8 flex flex-wrap gap-3">
        <NuxtLink class="btn" to="/deposit">
          <span>Deposit</span>
        </NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/withdraw">
          <span>Withdraw</span>
        </NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/savings">Savings</NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/groups"
          >Group wallets</NuxtLink
        >
        <NuxtLink class="btn btn-secondary" to="/transactions"
          >Transactions</NuxtLink
        >
      </div>

      <header class="mb-4 flex items-center justify-between gap-3">
        <h2 class="text-xl font-bold text-navy">Your group wallets</h2>
        <NuxtLink class="font-semibold text-primary" to="/groups"
          >View all</NuxtLink
        >
      </header>
      <div v-if="groups.groups.length" class="grid gap-5 md:grid-cols-2">
        <NuxtLink
          v-for="group in groups.groups"
          :key="group.id"
          class="panel block p-6 text-inherit no-underline hover:shadow-lg"
          :to="`/groups/${group.id}`"
        >
          <h3 class="font-bold text-navy">{{ group.name }}</h3>
          <p class="mt-2 text-sm text-slate-600">Current balance</p>
          <p class="text-2xl font-bold text-primary">
            {{ formatPhp(group.balance) }}
          </p>
        </NuxtLink>
      </div>
      <p v-else class="panel p-6 text-slate-600">
        You do not belong to a group wallet yet.
      </p>
    </template>
  </section>
</template>

<style scoped>
.balance-card {
  border-radius: 12px;
  background: var(--primary);
  padding: 1.5rem;
  color: white;
  box-shadow: var(--shadow);
}
.balance-card p {
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.balance-card h2 {
  margin-top: 0.2rem;
  font-size: clamp(1.75rem, 6vw, 2.5rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}
.balance-card span {
  font-size: 0.9rem;
  opacity: 0.9;
}
</style>
