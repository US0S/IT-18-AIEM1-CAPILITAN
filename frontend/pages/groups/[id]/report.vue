
<script setup lang="ts">
import type {
  GroupWallet,
  WithdrawalRequest
} from '~/types/api';

definePageMeta({
  middleware: 'auth',
  layout: false
});

interface DueStatus {
  id: number;
  title: string;
  amount: string | number;
  dueDate: string;
  members: {
    userId: number;
    status: 'PAID' | 'PENDING' | 'OVERDUE';
  }[];
}

const route = useRoute();
const api = useApi();

const groupId = computed(() => Number(route.params.id));

const group = ref<GroupWallet | null>(null);
const withdrawals = ref<WithdrawalRequest[]>([]);
const dues = ref<DueStatus[]>([]);

const loading = ref(true);
const error = ref('');
const generatedAt = ref('');

const approvedWithdrawals = computed(() =>
  withdrawals.value.filter(
    request => request.status === 'approved'
  )
);

const totalWithdrawals = computed(() =>
  approvedWithdrawals.value.reduce(
    (total, request) => total + Number(request.amount),
    0
  )
);

const paidDues = computed(() =>
  dues.value.reduce((total, due) => {
    const paidMembers = due.members.filter(
      member => member.status === 'PAID'
    ).length;

    return total + Number(due.amount) * paidMembers;
  }, 0)
);

const remainingDues = computed(() =>
  dues.value.reduce((total, due) => {
    const unpaidMembers = due.members.filter(
      member => member.status !== 'PAID'
    ).length;

    return total + Number(due.amount) * unpaidMembers;
  }, 0)
);

function money(amount: string | number) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP'
  }).format(Number(amount));
}

function dateFormat(date: string) {
  return new Date(date).toLocaleDateString('en-PH');
}

async function loadReport() {
  loading.value = true;
  error.value = '';

  try {
    const [wallet, requests, contributionData] =
      await Promise.all([
        api<GroupWallet>(
          `/groupwallets/${groupId.value}`
        ),
        api<WithdrawalRequest[]>(
          `/withdrawalrequests?groupId=${groupId.value}`
        ),
        api<{ dues: DueStatus[] }>(
          `/contributiondues/${groupId.value}/status`
        )
      ]);

    group.value = wallet;
    withdrawals.value = requests;
    dues.value = contributionData.dues;

    generatedAt.value = new Date().toLocaleString('en-PH');

  } catch (err) {
    error.value = err instanceof Error
      ? err.message
      : 'Unable to generate report.';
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

    <!-- Action buttons -->
    <div class="report-actions no-print">
      <NuxtLink
        :to="`/groups/${groupId}`"
        class="back-button"
      >
        ← Back to Group Wallet
      </NuxtLink>

      <button
        class="print-button"
        :disabled="loading || !!error || !group"
        @click="printReport"
      >
        Print / Save as PDF
      </button>
    </div>

    <p v-if="loading">
      Generating financial report...
    </p>

    <p v-else-if="error" class="error-message">
      {{ error }}
    </p>

    <article v-else-if="group" class="report">

      <!-- Report header -->
      <header class="report-header">
        <h1>NEXUSBANK</h1>
        <h2>Group Wallet Financial Report</h2>
        <p>Generated: {{ generatedAt }}</p>
      </header>

      <!-- Group information -->
      <section>
        <h3>1. Group Information</h3>

        <table>
          <tbody>
            <tr>
              <th>Group Name</th>
              <td>{{ group.name }}</td>
            </tr>
            <tr>
              <th>Group ID</th>
              <td>{{ group.id }}</td>
            </tr>
            <tr>
              <th>Status</th>
              <td>{{ group.status }}</td>
            </tr>
            <tr>
              <th>Total Members</th>
              <td>{{ group.members.length }}</td>
            </tr>
            <tr>
              <th>Approvals Required</th>
              <td>{{ group.approvalsRequired }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Financial summary -->
      <section>
        <h3>2. Financial Summary</h3>

        <table>
          <tbody>
            <tr>
              <th>Available Balance</th>
              <td>{{ money(group.balance) }}</td>
            </tr>
            <tr>
              <th>Paid Mandatory Contributions</th>
              <td>{{ money(paidDues) }}</td>
            </tr>
            <tr>
              <th>Remaining Mandatory Contributions</th>
              <td>{{ money(remainingDues) }}</td>
            </tr>
            <tr>
              <th>Total Approved Withdrawal Amount</th>
              <td>{{ money(totalWithdrawals) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Group members -->
      <section>
        <h3>3. Group Members</h3>

        <table>
          <thead>
            <tr>
              <th>No.</th>
              <th>Member Name</th>
              <th>Role</th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="(member, index) in group.members"
              :key="member.id"
            >
              <td>{{ index + 1 }}</td>
              <td>
                {{ member.user?.fullName ||
                   `Member #${member.userId}` }}
              </td>
              <td>{{ member.role }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Contributions -->
      <section>
        <h3>4. Contribution Summary</h3>

        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Amount per Member</th>
              <th>Due Date</th>
              <th>Paid</th>
              <th>Unpaid</th>
            </tr>
          </thead>

          <tbody>
            <tr v-for="due in dues" :key="due.id">
              <td>{{ due.title }}</td>
              <td>{{ money(due.amount) }}</td>
              <td>{{ dateFormat(due.dueDate) }}</td>
              <td>
                {{ due.members.filter(
                  m => m.status === 'PAID'
                ).length }}
              </td>
              <td>
                {{ due.members.filter(
                  m => m.status !== 'PAID'
                ).length }}
              </td>
            </tr>

            <tr v-if="!dues.length">
              <td colspan="5">
                No contribution dues recorded.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <!-- Withdrawal records -->
      <section>
        <h3>5. Withdrawal Requests</h3>

        <table>
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Date</th>
              <th>Purpose</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            <tr
              v-for="request in withdrawals"
              :key="request.id"
            >
              <td>{{ request.id }}</td>
              <td>{{ dateFormat(request.createdAt) }}</td>
              <td>{{ request.purpose }}</td>
              <td>{{ money(request.amount) }}</td>
              <td>{{ request.status }}</td>
            </tr>

            <tr v-if="!withdrawals.length">
              <td colspan="5">
                No withdrawal requests recorded.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <footer class="report-footer">
        <p>System-generated report from NexusBank.</p>
        <p>For group financial monitoring purposes.</p>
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
  max-width: 900px;
  margin: 0 auto 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.back-button {
  color: #1e40af;
  font-weight: bold;
  text-decoration: none;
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
  max-width: 900px;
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

.error-message {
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
    border: none;
    padding: 0;
    margin: 0;
  }

  table {
    font-size: 11px;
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
