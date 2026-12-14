<script setup lang="ts">
const auth = useAuthStore();
const api = useApi();
const apiStatus = ref<'checking' | 'operational' | 'unavailable'>('checking');

const serviceLinks = computed(() => {
  const isAdmin = auth.user?.role.toLowerCase() === 'admin';
  const to = (memberPath: string, adminPath = memberPath) =>
    auth.isAuthenticated
      ? isAdmin
        ? adminPath
        : memberPath
      : `/login?redirect=${encodeURIComponent(memberPath)}`;

  return [
    { label: 'Personal Accounts', to: to('/dashboard', '/admin') },
    { label: 'Savings Vaults', to: to('/savings', '/admin') },
    { label: 'Group Wallets', to: to('/groups', '/admin/groups') },
    { label: 'Withdrawal Approvals', to: to('/groups', '/admin/groups') },
    { label: 'Transaction Ledger', to: to('/transactions', '/admin/transactions') },
  ];
});

onMounted(async () => {
  try {
    await api<string>('/');
    apiStatus.value = 'operational';
  } catch {
    apiStatus.value = 'unavailable';
  }
});
</script>

<template>
  <footer class="border-t border-slate-200 bg-white text-slate-600">
    <div class="container py-10 sm:py-12">
      <div class="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <section>
          <NuxtLink class="inline-flex items-center gap-2 text-navy no-underline" to="/">
            <span class="grid h-9 w-9 place-items-center rounded-lg bg-navy text-lg font-extrabold text-white" aria-hidden="true">N</span>
            <span class="text-xl font-extrabold tracking-tight">NexusBank</span>
          </NuxtLink>
          <p class="mt-4 text-sm leading-6">
            Secure personal accounts, savings vaults, and multi-party group
            wallets built for transparent campus fund management.
          </p>
          <ul class="mt-4 space-y-2 text-xs font-medium">
            <li>HTTPS/TLS-secured connections</li>
            <li>OTP &amp; JWT session security</li>
            <li>SHA-256 hash-chained audit ledger</li>
          </ul>
        </section>

        <nav aria-label="Banking services">
          <h2 class="text-sm font-bold uppercase tracking-wide text-navy">Banking services</h2>
          <ul class="mt-4 space-y-3 text-sm">
            <li v-for="link in serviceLinks" :key="link.label">
              <NuxtLink class="hover:text-primary hover:underline" :to="link.to">
                {{ link.label }}
              </NuxtLink>
            </li>
          </ul>
        </nav>

        <nav aria-label="Legal and governance">
          <h2 class="text-sm font-bold uppercase tracking-wide text-navy">Legal &amp; governance</h2>
          <ul class="mt-4 space-y-3 text-sm">
            <li><NuxtLink class="hover:text-primary hover:underline" to="/terms">Terms &amp; Conditions</NuxtLink></li>
            <li><NuxtLink class="hover:text-primary hover:underline" to="/terms#privacy-and-data">Privacy &amp; Data Protection</NuxtLink></li>
            <li><NuxtLink class="hover:text-primary hover:underline" to="/terms#security-and-audit">Security &amp; Audit Integrity</NuxtLink></li>
            <li><NuxtLink class="hover:text-primary hover:underline" to="/terms#academic-simulation">Academic Simulation Disclosure</NuxtLink></li>
            <li><TermsDialog /></li>
          </ul>
        </nav>

        <section>
          <h2 class="text-sm font-bold uppercase tracking-wide text-navy">Institution &amp; support</h2>
          <address class="mt-4 space-y-2 text-sm not-italic leading-6">
            <p>Caraga State University — College of Computing and Information Sciences</p>
            <p>ITE 18 – Application Development and Emerging Technologies (IT 18 – AIEM1)</p>
            <p>Ampayon, Butuan City, Philippines</p>
          </address>
          <p
            class="mt-4 flex items-center gap-2 text-sm font-semibold"
            :class="apiStatus === 'unavailable' ? 'text-amber-800' : 'text-green-800'"
            aria-live="polite"
          >
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-full"
              :class="apiStatus === 'unavailable' ? 'bg-amber-500' : apiStatus === 'operational' ? 'bg-green-600' : 'animate-pulse bg-slate-400'"
              aria-hidden="true"
            />
            {{ apiStatus === 'checking' ? 'Checking API status…' : apiStatus === 'operational' ? 'API Services Operational' : 'API status unavailable' }}
          </p>
        </section>
      </div>

      <div class="mt-10 border-t border-slate-200 pt-6">
        <p class="text-xs leading-5 text-slate-600">
          <strong>Academic Simulation Notice:</strong> NexusBank is an academic
          software engineering project for ITE 18 – AIEM1 at Caraga State
          University. Demo balances and sandbox payment channels only; no real
          currency or commercial banking services are provided.
        </p>
        <div class="mt-4 flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 NexusBank • ITE 18 – AIEM1, Caraga State University</p>
          <p>Frontend team: Ashley Shanne P. Caña &amp; Richelle Ann W. Calabroso</p>
        </div>
      </div>
    </div>
  </footer>
</template>
