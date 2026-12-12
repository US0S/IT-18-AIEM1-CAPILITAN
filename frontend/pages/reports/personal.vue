<script setup lang="ts">
    definePageMeta({
    middleware: 'auth',
    layout: false
    });

    interface ReportTransaction {
    id: number;
    referenceNo: string | null;
    type: string;
    amount: string | number;
    status: string;
    paymentStatus: string | null;
    groupId: number | null;
    createdAt: string;
    }

    interface PersonalReport {
    reportTitle: string;
    generatedAt: string;

    user: {
        id: number;
        fullName: string;
        email: string;
        role: string;
    };

    summary: {
        availableBalance: string;
        totalDeposits: string;
        totalWithdrawals: string;
        totalGroupContributions: string;
        totalGroupWithdrawalCredits: string;
        totalTransactions: number;
        successfulTransactions: number;
        pendingTransactions: number;
        failedTransactions: number;
        voidedTransactions: number;
    };

    transactions: ReportTransaction[];
    }

    const api = useApi();
    const auth = useAuthStore();

    const report = ref<PersonalReport | null>(null);

    const loading = ref(true);
    const errorMessage = ref('');
    const generatedAt = ref('');

    const personalTransactions = computed(() =>
    report.value?.transactions ?? []
    );

    function getStatus(transaction: ReportTransaction) {
    return transaction.status.toUpperCase();
    }

    function isSuccessful(transaction: ReportTransaction) {
    return getStatus(transaction) === 'SUCCESS';
    }

    const completedTransactions = computed(() =>
    personalTransactions.value.filter(isSuccessful)
    );

    const pendingTransactions = computed(() =>
    personalTransactions.value.filter(
        transaction => getStatus(transaction) === 'PENDING'
    )
    );

    function money(amount: string | number) {
    return new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: 'PHP'
    }).format(Number(amount));
    }

    function formatType(type: string) {
    return type.replaceAll('_', ' ').toUpperCase();
    }

    async function loadReport() {
    loading.value = true;
    errorMessage.value = '';

    try {
        report.value = await api<PersonalReport>(
        '/reports/personal'
        );

        generatedAt.value = new Date(
        report.value.generatedAt
        ).toLocaleString('en-PH');

    } catch (error) {
        errorMessage.value = error instanceof Error
        ? error.message
        : 'Unable to load personal report.';
    } finally {
        loading.value = false;
    }
    }

    function printReport() {
    window.print();
    }

    onMounted(loadReport);
</script>


<template>
  <main class="report-page">

    <!-- Navigation and print button -->
    <div class="report-actions no-print">

      <NuxtLink
        to="/transactions"
        class="back-button"
      >
        ← Back to Transactions
      </NuxtLink>

      <button
        class="print-button"
        :disabled="loading || !!errorMessage"
        @click="printReport"
      >
        Print / Save as PDF
      </button>

    </div>

    <p v-if="loading">
      Loading personal transactions...
    </p>

    <p v-else-if="errorMessage" class="error">
      {{ errorMessage }}
    </p>

    <article v-else class="report">

      <!-- Report header -->
      <header class="report-header">
        <h1>NEXUSBANK</h1>
        <h2>Personal Transaction Report</h2>
        <p>Generated: {{ generatedAt }}</p>
      </header>

      <!-- Account information -->
      <section>
        <h3>1. Account Information</h3>

        <table>
          <tbody>
            <tr>
              <th>User ID</th>
              <td>{{ auth.user?.id }}</td>
            </tr>

            <tr>
              <th>Email Address</th>
              <td>{{ auth.user?.email }}</td>
            </tr>

            <tr>
              <th>Account Role</th>
              <td>{{ auth.user?.role }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Financial summary -->
        <section v-if="report">
            <h3>2. Financial Summary</h3>

            <table>
                <tbody>
                <tr>
                    <th>Available Balance</th>
                    <td>{{ money(report.summary.availableBalance) }}</td>
                </tr>

                <tr>
                    <th>Total Personal Deposits</th>
                    <td>{{ money(report.summary.totalDeposits) }}</td>
                </tr>

                <tr>
                    <th>Total Personal Withdrawals</th>
                    <td>{{ money(report.summary.totalWithdrawals) }}</td>
                </tr>

                <tr>
                    <th>Total Group Contributions</th>
                    <td>{{ money(report.summary.totalGroupContributions) }}</td>
                </tr>

                <tr>
                    <th>Received Group Withdrawal Credits</th>
                    <td>
                    {{ money(report.summary.totalGroupWithdrawalCredits) }}
                    </td>
                </tr>
                </tbody>
            </table>
        </section>
        
      <!-- Transaction summary -->
      <section>
        <h3>3. Transaction Summary</h3>

        <table>
          <tbody>
            <tr>
              <th>Total Transactions</th>
              <td>
                {{ personalTransactions.length }}
              </td>
            </tr>

            <tr>
              <th>Successful Transactions</th>
              <td>
                {{ completedTransactions.length }}
              </td>
            </tr>

            <tr>
              <th>Pending Transactions</th>
              <td>
                {{ pendingTransactions.length }}
              </td>
            </tr>

            <tr>
              <th>Other Transactions</th>
              <td>
                {{
                  personalTransactions.length -
                  completedTransactions.length -
                  pendingTransactions.length
                }}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Transaction history -->
      <section>
        <h3>4. Personal Transaction History</h3>

        <table>
          <thead>
            <tr>
              <th>No.</th>
              <th>Date</th>
              <th>Reference No.</th>
              <th>Type</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="(transaction, index)
                in personalTransactions"
              :key="transaction.id"
            >
              <td>{{ index + 1 }}</td>

              <td>
                {{
                  new Date(
                    transaction.createdAt
                  ).toLocaleDateString('en-PH')
                }}
              </td>

              <td>
                {{ transaction.referenceNo || '—' }}
              </td>

              <td>
                {{ formatType(transaction.type) }}
              </td>

              <td>
                {{ money(transaction.amount) }}
              </td>

              <td>
                {{ getStatus(transaction) }}
              </td>
            </tr>

            <tr v-if="!personalTransactions.length">
              <td colspan="6">
                No personal transactions recorded.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <footer class="report-footer">
        <p>
          This is a system-generated report
          from NexusBank.
        </p>

        <p>
          For personal financial monitoring purposes.
        </p>
      </footer>

    </article>
  </main>
</template>

<style scoped>
.report-page {
  min-height: 100vh;
  padding: 30px;
  background: #f1f5f9;
  color: #111827;
  font-family: Arial, sans-serif;
}

.report-actions {
  max-width: 1000px;
  margin: 0 auto 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.back-button {
  color: #1e3a8a;
  font-weight: bold;
}

.print-button {
  background: #1e3a8a;
  color: white;
  padding: 12px 20px;
  border-radius: 8px;
  cursor: pointer;
}

.print-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.report {
  max-width: 1000px;
  margin: auto;
  padding: 35px;
  background: white;
  border: 1px solid #d1d5db;
}

.report-header {
  text-align: center;
  border-bottom: 2px solid #1e3a8a;
  padding-bottom: 20px;
  margin-bottom: 25px;
}

.report-header h1 {
  font-size: 30px;
  font-weight: bold;
  color: #1e3a8a;
}

.report-header h2 {
  font-size: 20px;
  font-weight: bold;
}

.report-header p {
  margin-top: 8px;
  font-size: 12px;
  color: #64748b;
}

section {
  margin-bottom: 25px;
}

h3 {
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 10px;
  color: #1e3a8a;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

th,
td {
  border: 1px solid #cbd5e1;
  padding: 10px;
  text-align: left;
  overflow-wrap: anywhere;
}

th {
  background: #e2e8f0;
  font-weight: bold;
}

.report-footer {
  border-top: 1px solid #cbd5e1;
  padding-top: 15px;
  text-align: center;
  font-size: 11px;
  color: #64748b;
}

.error {
  color: #dc2626;
}

@page {
  size: A4 portrait;
  margin: 15mm;
}

@media print {
  .no-print {
    display: none !important;
  }

  .report-page {
    background: white;
    padding: 0;
    min-height: auto;
  }

  .report {
    max-width: none;
    padding: 0;
    border: none;
    margin: 0;
  }

  table {
    font-size: 10px;
  }

  th,
  td {
    padding: 6px;
  }

  thead {
    display: table-header-group;
  }

  tr {
    break-inside: avoid;
  }

  h3 {
    break-after: avoid;
  }

  th {
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
}
</style>
