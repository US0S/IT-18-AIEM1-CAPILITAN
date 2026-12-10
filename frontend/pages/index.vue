<script setup lang="ts">
const auth = useAuthStore();
const route = useRoute();
const accountDeactivated = computed(
  () => route.query.accountDeactivated === '1',
);
</script>

<template>
  <div class="landing">
    <div
      v-if="accountDeactivated"
      class="container mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800"
      role="status"
    >
      Your account has been deactivated and you have been signed out.
    </div>
    <section class="hero container">
      <div class="hero-copy">
        <p class="eyebrow">A NEW WAY TO MANAGE GROUP FUNDS</p>
        <h1>Banking made <span>simple</span>.<br>Connections made stronger.</h1>
        <p class="lead">
          NexusBank is a student-developed web system that helps campus groups
          collect and track shared money in one clear place.
        </p>
        <div class="hero-actions">
          <NuxtLink
            class="btn hero-action"
            :to="auth.isAuthenticated
              ? auth.user?.role.toUpperCase() === 'ADMIN' ? '/admin' : '/dashboard'
              : '/register'"
          >
            {{ auth.isAuthenticated ? auth.user?.role.toUpperCase() === 'ADMIN' ? 'Open admin overview' : 'Go to dashboard' : 'Get Started' }} <span aria-hidden="true">→</span>
          </NuxtLink>
          <a class="explore-link" href="#features">Explore NexusBank</a>
        </div>
        <p class="disclaimer">Academic project demo. No real money involved.</p>
      </div>
      <div class="sample-card" aria-label="Illustrative group wallet balance">
        <div class="sample-top">
          <span class="sample-brand">NEXUSBANK</span>
          <span class="sample-mark" aria-hidden="true">N</span>
        </div>
        <div>
          <p class="sample-label">Sample group balance</p>
          <p class="sample-amount">₱3,500.00</p>
        </div>
        <p class="sample-label">CS BARKADA FUND · DEMO</p>
      </div>
    </section>

    <section id="features" class="features">
      <div class="container">
        <header class="section-head">
          <p class="eyebrow">WHAT YOU CAN EXPLORE</p>
          <h2>Everything in one connected place</h2>
          <p class="lead">The main parts of NexusBank, built for transparency and convenience.</p>
        </header>
        <ul class="feature-grid">
          <li class="feature-card">
            <span class="feature-icon" aria-hidden="true">◎</span>
            <h3>Group wallets</h3>
            <p>Create a wallet for your organization, class or barkada and track shared funds together.</p>
            <NuxtLink v-if="auth.isAuthenticated" to="/groups">Open groups <span aria-hidden="true">→</span></NuxtLink>
          </li>
          <li class="feature-card">
            <span class="feature-icon" aria-hidden="true">↗</span>
            <h3>Clear contributions</h3>
            <p>Contribute from your account and keep balances current with a transparent ledger.</p>
            <NuxtLink v-if="auth.isAuthenticated" to="/dashboard">Open dashboard <span aria-hidden="true">→</span></NuxtLink>
          </li>
          <li class="feature-card">
            <span class="feature-icon" aria-hidden="true">≋</span>
            <h3>Transparent ledger</h3>
            <p>Follow payment and contribution activity recorded by the NexusBank API.</p>
            <NuxtLink v-if="auth.isAuthenticated" to="/transactions">Open ledger <span aria-hidden="true">→</span></NuxtLink>
          </li>
        </ul>
      </div>
    </section>

    <section id="developers" class="developers container">
      <div>
        <p class="eyebrow">MEET THE DEVELOPERS</p>
        <h2>Built for transparency by students</h2>
        <p class="lead">
          NexusBank is a midterm project for ITE 18 – Application Development
          and Emerging Technologies at Caraga State University. The frontend
          team designed the interface, built the components, set up Pinia state
          management and connected the app to the NexusBank API.
        </p>
      </div>
      <div class="developer-card">
        <h3>Frontend team</h3>
        <p>Ashley Shanne P. Caña</p>
        <p>Richelle Ann W. Calabroso</p>
        <p class="small">ITE 18 – AIEM1 · Caraga State University</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hero { display: grid; align-items: center; gap: 2.5rem; padding-block: 2.5rem 3rem; }
.hero-copy { max-width: 640px; }
.eyebrow { margin-bottom: .8rem; color: var(--primary); font-size: .75rem; font-weight: 800; letter-spacing: .12em; }
h1 { color: var(--navy); font-size: clamp(2.2rem, 5vw, 3.8rem); font-weight: 800; letter-spacing: -.05em; line-height: 1.08; }
h1 span { color: var(--primary); }
.lead { margin: 1rem 0 1.5rem; color: var(--muted); font-size: 1.05rem; }
.hero-action { gap: .55rem; border-radius: 999px; padding-inline: 1.5rem; }
.hero-actions { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
.explore-link { color: var(--primary); font-weight: 700; text-decoration: none; }
.disclaimer { margin-top: .9rem; color: var(--muted); font-size: .85rem; }
.sample-card { display: flex; width: min(100%, 380px); min-height: 220px; flex-direction: column; justify-content: space-between; gap: 1.25rem; margin-inline: auto; border-radius: 20px; background: linear-gradient(135deg, #1E3A8A, var(--navy)); padding: 1.5rem; color: white; box-shadow: 0 20px 40px -12px rgba(15, 23, 42, .35); }
.sample-top { display: flex; align-items: center; justify-content: space-between; }
.sample-brand { font-size: .9rem; font-weight: 800; letter-spacing: .08em; }
.sample-mark { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 50%; background: white; color: var(--navy); font-weight: 800; }
.sample-label { color: #CBD5E1; font-size: .8rem; }
.sample-amount { font-size: 2rem; font-weight: 800; letter-spacing: -.03em; }
.features { border-block: 1px solid var(--border); background: white; padding-block: 3rem; }
.section-head { max-width: 620px; margin: 0 auto 2rem; text-align: center; }
.section-head .lead { margin-bottom: 0; }
.feature-grid { display: grid; grid-template-columns: 1fr; gap: 1.25rem; margin: 0; padding: 0; list-style: none; }
.feature-card { display: flex; min-height: 240px; flex-direction: column; align-items: flex-start; border: 1px solid var(--border); border-radius: 12px; background: white; padding: 1.5rem; box-shadow: var(--shadow); }
.feature-icon { display: grid; width: 40px; height: 40px; place-items: center; border-radius: 12px; background: var(--primary-soft); color: var(--primary); font-size: 1.4rem; font-weight: 700; }
.feature-card h3 { margin-top: 1.1rem; color: var(--navy); font-size: 1.1rem; font-weight: 700; }
.feature-card p { margin: .5rem 0 1rem; color: var(--muted); }
.feature-card a { margin-top: auto; color: var(--primary); font-weight: 600; text-decoration: none; }
.developers { display: grid; align-items: center; gap: 2rem; padding-block: 3rem; }
.developer-card { border: 1px solid var(--border); border-radius: 12px; background: white; padding: 1.75rem; text-align: center; box-shadow: var(--shadow); }
.developer-card h3 { margin-bottom: .8rem; color: var(--navy); }
.developer-card p { margin-top: .35rem; font-weight: 600; }
.developer-card .small { margin-top: 1rem; color: var(--muted); font-size: .85rem; font-weight: 500; }
@media (min-width: 640px) { .feature-grid { grid-template-columns: repeat(3, 1fr); } }
@media (min-width: 1024px) { .hero { grid-template-columns: 1.2fr 1fr; padding-block: 4.5rem; } .developers { grid-template-columns: 1.3fr 1fr; padding-block: 4.5rem; } }
</style>
