<script setup lang="ts">
const props = withDefaults(defineProps<{ idPrefix?: string }>(), {
  idPrefix: '',
});
</script>

<template>
  <div class="space-y-7 text-sm leading-7 text-slate-700">
    <section :id="`${props.idPrefix}acceptance`">
      <h2 class="text-lg font-bold text-navy">1. Acceptance of Terms</h2>
      <p class="mt-2">
        By accessing NexusBank, you agree to use this application as an
        educational demonstration and to follow these terms. If you do not
        agree, do not use the application.
      </p>
    </section>

    <section :id="`${props.idPrefix}academic-simulation`">
      <h2 class="text-lg font-bold text-navy">
        2. Academic Simulation and Non-Real-Money Disclaimer
      </h2>
      <p class="mt-2">
        NexusBank is a student-built software engineering project for ITE 18 –
        AIEM1 at Caraga State University. It is not a bank, e-money issuer,
        payment service, or financial institution. Balances, transfers, savings,
        and payment-provider interactions are simulations or sandbox activity;
        they do not represent real money or a claim to funds.
      </p>
    </section>

    <section :id="`${props.idPrefix}privacy-and-data`">
      <h2 class="text-lg font-bold text-navy">
        3. User Accounts, Credentials, and OTP Security
      </h2>
      <p class="mt-2">
        Provide accurate account details and protect your password and
        one-time verification codes. Never share an OTP. You are responsible
        for activity performed through your account and should report suspected
        unauthorized access to the project maintainers.
      </p>
      <p class="mt-2">
        Account and activity data is processed to operate the demo, support
        transaction records, and evaluate the academic project. Do not submit
        sensitive real-world financial credentials or information that the
        application does not need.
      </p>
    </section>

    <section :id="`${props.idPrefix}accounts-and-transfers`">
      <h2 class="text-lg font-bold text-navy">
        4. Personal Demo Accounts, Savings Vaults, and Peer Transfers
      </h2>
      <p class="mt-2">
        Personal accounts and savings vaults are demo records. Transfers and
        deposits may use configured payment-provider sandbox flows; always
        verify that you are using a sandbox and do not treat an on-screen
        balance as withdrawable funds.
      </p>
    </section>

    <section :id="`${props.idPrefix}group-wallets`">
      <h2 class="text-lg font-bold text-navy">
        5. Group Wallets, Contributions, and Approval Quorums
      </h2>
      <p class="mt-2">
        Group wallets support shared, simulated contributions and withdrawal
        requests. Members should follow their group's rules and submit accurate
        purposes. A withdrawal request may require the configured member or
        administrator approvals; submitting a request does not guarantee
        approval or settlement.
      </p>
    </section>

    <section :id="`${props.idPrefix}security-and-audit`">
      <h2 class="text-lg font-bold text-navy">
        6. Tamper-Evident Audit Logging and Acceptable Use
      </h2>
      <p class="mt-2">
        The application records selected actions to support transparency and
        tamper-evident audit verification. Do not attempt to access another
        user's account, disrupt the service, bypass access controls, or alter
        records without authorization.
      </p>
    </section>

    <section :id="`${props.idPrefix}liability-and-changes`">
      <h2 class="text-lg font-bold text-navy">
        7. Limitation of Liability and Changes to These Terms
      </h2>
      <p class="mt-2">
        NexusBank is provided for educational demonstration purposes and
        without a guarantee of uninterrupted availability or suitability for
        real financial activity. The project team may update these terms or
        disable the demo as needed. Continued use after an update means you
        accept the revised terms.
      </p>
    </section>
  </div>
</template>
