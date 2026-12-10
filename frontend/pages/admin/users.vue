<script setup lang="ts">
import type { AdminUserProfile, AuthUser } from '~/types/auth';

definePageMeta({ middleware: 'admin' });

const PAGE_SIZE = 15;
const admin = useAdminStore();
const auth = useAuthStore();
const loading = ref(true);
const savingUserId = ref<number | null>(null);
const errorMessage = ref('');
const successMessage = ref('');
const selectedUser = ref<AdminUserProfile | null>(null);
const detailsLoading = ref(false);
const detailsError = ref('');
const searchQuery = ref('');
const roleFilter = ref<'all' | 'member' | 'admin'>('all');
const statusFilter = ref<'all' | 'active' | 'deactivated'>('all');
const currentPage = ref(1);
const showAddAdminModal = ref(false);
const submittingAdmin = ref(false);
const showPassword = ref(false);
const createAdminError = ref('');
const adminForm = reactive({
  nickname: '',
  firstName: '',
  lastName: '',
  email: '',
  password: '',
});

const filteredUsers = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();
  return admin.users.filter((user) => {
    const matchesSearch =
      !term ||
      [
        user.firstName,
        user.lastName,
        user.nickname,
        user.fullName,
        user.email,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(term));
    const matchesRole =
      roleFilter.value === 'all' ||
      user.role.toLowerCase() === roleFilter.value;
    const matchesStatus =
      statusFilter.value === 'all' ||
      (statusFilter.value === 'active' ? user.isActive : !user.isActive);
    return matchesSearch && matchesRole && matchesStatus;
  });
});
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredUsers.value.length / PAGE_SIZE)),
);
const pageNumbers = computed(() =>
  Array.from({ length: totalPages.value }, (_, index) => index + 1),
);
const pageUsers = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredUsers.value.slice(start, start + PAGE_SIZE);
});
const firstVisibleUser = computed(() =>
  filteredUsers.value.length ? (currentPage.value - 1) * PAGE_SIZE + 1 : 0,
);
const lastVisibleUser = computed(() =>
  Math.min(currentPage.value * PAGE_SIZE, filteredUsers.value.length),
);

watch([searchQuery, roleFilter, statusFilter], () => {
  currentPage.value = 1;
});
watch(totalPages, (pages) => {
  if (currentPage.value > pages) currentPage.value = pages;
});

async function load() {
  loading.value = true;
  currentPage.value = 1;
  errorMessage.value = '';
  try {
    await admin.fetchUsers();
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load users.';
  } finally {
    loading.value = false;
  }
}

function resetFilters() {
  searchQuery.value = '';
  roleFilter.value = 'all';
  statusFilter.value = 'all';
  currentPage.value = 1;
}

function userDisplayName(user: AuthUser) {
  return (
    user.nickname ||
    [user.firstName, user.lastName].filter(Boolean).join(' ') ||
    user.fullName ||
    '—'
  );
}

async function showDetails(user: AuthUser) {
  selectedUser.value = null;
  detailsError.value = '';
  detailsLoading.value = true;
  try {
    selectedUser.value = await admin.fetchUserProfile(user.id);
  } catch (error) {
    detailsError.value =
      error instanceof Error ? error.message : 'Could not load this profile.';
  } finally {
    detailsLoading.value = false;
  }
}

async function toggle(user: AuthUser) {
  if (user.role.toLowerCase() === 'admin' || user.id === auth.user?.id) return;
  const action = user.isActive ? 'deactivate' : 'reactivate';
  if (!window.confirm(`Are you sure you want to ${action} ${user.email}?`)) return;

  savingUserId.value = user.id;
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await admin.setUserActive(user.id, !user.isActive);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not update user status.';
  } finally {
    savingUserId.value = null;
  }
}

function resetAdminForm() {
  adminForm.nickname = '';
  adminForm.firstName = '';
  adminForm.lastName = '';
  adminForm.email = '';
  adminForm.password = '';
  showPassword.value = false;
  createAdminError.value = '';
}

function openAddAdmin() {
  resetAdminForm();
  showAddAdminModal.value = true;
}

function closeAddAdmin() {
  if (submittingAdmin.value) return;
  showAddAdminModal.value = false;
  resetAdminForm();
}

async function createAdmin() {
  submittingAdmin.value = true;
  createAdminError.value = '';
  errorMessage.value = '';
  successMessage.value = '';
  try {
    await admin.createAdmin({
      nickname: adminForm.nickname.trim() || undefined,
      firstName: adminForm.firstName.trim(),
      lastName: adminForm.lastName.trim(),
      email: adminForm.email.trim(),
      password: adminForm.password,
    });
    resetFilters();
    showAddAdminModal.value = false;
    resetAdminForm();
    successMessage.value = 'Admin account created successfully.';
    await load();
  } catch (error) {
    createAdminError.value =
      error instanceof Error ? error.message : 'Could not create the administrator account.';
  } finally {
    submittingAdmin.value = false;
  }
}

function closeDetails() {
  selectedUser.value = null;
  detailsError.value = '';
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy">Users</h1>
        <p class="mt-2 text-sm text-slate-600">Inspect profiles and group memberships, manage member access, and provision protected administrators.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-secondary" :disabled="loading" type="button" @click="load">
          {{ loading ? 'Refreshing…' : 'Refresh' }}
        </button>
        <button class="button-primary" type="button" @click="openAddAdmin">
          + Add Admin
        </button>
      </div>
    </header>

    <p
      v-if="successMessage"
      class="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"
      role="status"
    >
      {{ successMessage }}
    </p>
    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading users…</p>
    <template v-else>
      <section class="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_12rem_12rem_auto]">
        <label class="relative block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Search users
          <input
            v-model="searchQuery"
            class="field mt-1 pr-10 normal-case tracking-normal"
            placeholder="Search by name, username, or email..."
            type="search"
          >
          <button
            v-if="searchQuery"
            class="absolute right-3 top-7 text-xl leading-none text-slate-400 hover:text-navy"
            aria-label="Clear search"
            type="button"
            @click="searchQuery = ''"
          >
            ×
          </button>
        </label>
        <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Role
          <select v-model="roleFilter" class="field mt-1 normal-case tracking-normal">
            <option value="all">All Roles</option>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Status
          <select v-model="statusFilter" class="field mt-1 normal-case tracking-normal">
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </label>
        <div class="flex items-end">
          <button class="btn btn-secondary w-full" type="button" @click="resetFilters">
            Reset
          </button>
        </div>
      </section>

      <div class="panel overflow-hidden">
        <div v-if="pageUsers.length" class="overflow-x-auto">
          <table class="min-w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th class="px-5 py-4">Name</th>
                <th class="px-5 py-4">Email</th>
                <th class="px-5 py-4">Role</th>
                <th class="px-5 py-4">Status</th>
                <th class="px-5 py-4">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr v-for="user in pageUsers" :key="user.id">
                <td class="px-5 py-4 font-semibold text-navy">{{ userDisplayName(user) }}</td>
                <td class="px-5 py-4 text-slate-600">{{ user.email }}</td>
                <td class="px-5 py-4">
                  <span class="capitalize text-slate-600">{{ user.role }}</span>
                  <span
                    v-if="user.role.toLowerCase() === 'admin'"
                    class="ml-2 inline-flex rounded-full bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700"
                  >
                    Protected admin
                  </span>
                </td>
                <td class="px-5 py-4">
                  <span :class="user.isActive ? 'text-green-700' : 'text-red-700'">
                    {{ user.isActive ? 'Active' : 'Deactivated' }}
                  </span>
                </td>
                <td class="px-5 py-4">
                  <div class="flex flex-wrap gap-2">
                    <button class="btn btn-secondary" type="button" @click="showDetails(user)">
                      View profile
                    </button>
                    <button
                      v-if="user.role.toLowerCase() !== 'admin' && user.id !== auth.user?.id"
                      class="btn"
                      :disabled="savingUserId === user.id"
                      type="button"
                      @click="toggle(user)"
                    >
                      {{ savingUserId === user.id ? 'Saving…' : user.isActive ? 'Deactivate' : 'Activate' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="p-8 text-center text-slate-600">
          {{ admin.users.length ? 'No users match the selected search and filters.' : 'No users found.' }}
        </p>
        <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <p class="text-sm text-slate-600">
            Showing {{ firstVisibleUser }}–{{ lastVisibleUser }} of {{ filteredUsers.length }} users
          </p>
          <nav class="flex flex-wrap items-center gap-1" aria-label="User table pagination">
            <button
              class="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="currentPage === 1"
              type="button"
              @click="currentPage -= 1"
            >
              Previous
            </button>
            <button
              v-for="page in pageNumbers"
              :key="page"
              class="min-w-10 rounded-lg border px-3 py-2 text-sm font-semibold"
              :class="currentPage === page ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'"
              :aria-current="currentPage === page ? 'page' : undefined"
              :aria-label="`Page ${page}`"
              type="button"
              @click="currentPage = page"
            >
              {{ page }}
            </button>
            <button
              class="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              :disabled="currentPage === totalPages"
              type="button"
              @click="currentPage += 1"
            >
              Next
            </button>
          </nav>
        </footer>
      </div>
    </template>

    <div
      v-if="showAddAdminModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      @click.self="closeAddAdmin"
    >
      <section
        class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        aria-labelledby="add-admin-title"
        aria-modal="true"
        role="dialog"
      >
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Administrator access</p>
            <h2 id="add-admin-title" class="mt-1 text-2xl font-bold text-navy">Add New Administrator</h2>
          </div>
          <button class="btn btn-secondary" :disabled="submittingAdmin" type="button" @click="closeAddAdmin">
            Close
          </button>
        </header>

        <form class="mt-5 grid gap-4 sm:grid-cols-2" @submit.prevent="createAdmin">
          <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
            Username <span class="font-normal text-slate-500">(optional)</span>
            <input v-model.trim="adminForm.nickname" class="field" maxlength="50" autocomplete="nickname">
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            First name
            <input v-model.trim="adminForm.firstName" class="field" maxlength="100" required autocomplete="given-name">
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Last name
            <input v-model.trim="adminForm.lastName" class="field" maxlength="100" required autocomplete="family-name">
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
            Email
            <input v-model.trim="adminForm.email" class="field" maxlength="100" required type="email" autocomplete="email">
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
            Password
            <span class="relative block">
              <input
                v-model="adminForm.password"
                class="field pr-20"
                minlength="8"
                maxlength="256"
                required
                :type="showPassword ? 'text' : 'password'"
                autocomplete="new-password"
              >
              <button
                class="absolute inset-y-0 right-3 text-xs font-bold text-blue-700"
                :aria-label="showPassword ? 'Hide password' : 'Show password'"
                type="button"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? 'Hide' : 'Show' }}
              </button>
            </span>
            <span class="block text-xs font-normal text-slate-500">Use at least 8 characters.</span>
          </label>
          <div class="sm:col-span-2">
            <span class="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">Role</span>
            <span class="inline-flex rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-700">
              Admin · Protected admin
            </span>
          </div>
          <p
            v-if="createAdminError"
            class="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2"
            role="alert"
          >
            {{ createAdminError }}
          </p>
          <div class="flex justify-end gap-2 sm:col-span-2">
            <button class="btn btn-secondary" :disabled="submittingAdmin" type="button" @click="closeAddAdmin">
              Cancel
            </button>
            <button class="button-primary" :disabled="submittingAdmin" type="submit">
              {{ submittingAdmin ? 'Creating…' : 'Create Admin' }}
            </button>
          </div>
        </form>
      </section>
    </div>

    <div
      v-if="detailsLoading || detailsError || selectedUser"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      @click.self="closeDetails"
    >
      <section
        class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        aria-labelledby="admin-user-profile-title"
        aria-modal="true"
        role="dialog"
      >
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Administrator inspection</p>
            <h2 id="admin-user-profile-title" class="mt-1 text-2xl font-bold text-navy">User profile</h2>
          </div>
          <button class="btn btn-secondary" type="button" @click="closeDetails">Close</button>
        </header>
        <p v-if="detailsLoading" class="py-8 text-slate-600">Loading profile…</p>
        <p v-else-if="detailsError" class="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ detailsError }}
        </p>
        <template v-else-if="selectedUser">
          <dl class="mt-5 grid gap-4 sm:grid-cols-2">
            <div><dt class="text-xs font-bold uppercase text-slate-500">Name</dt><dd class="mt-1 text-navy">{{ selectedUser.nickname || selectedUser.fullName }}</dd></div>
            <div><dt class="text-xs font-bold uppercase text-slate-500">Email</dt><dd class="mt-1 break-all text-navy">{{ selectedUser.email }}</dd></div>
            <div><dt class="text-xs font-bold uppercase text-slate-500">Role / status</dt><dd class="mt-1 capitalize text-navy">{{ selectedUser.role }} · {{ selectedUser.isActive ? 'Active' : 'Deactivated' }}</dd></div>
            <div><dt class="text-xs font-bold uppercase text-slate-500">Created</dt><dd class="mt-1 text-navy">{{ new Date(selectedUser.createdAt).toLocaleString() }}</dd></div>
            <div v-if="selectedUser.role.toLowerCase() !== 'admin'"><dt class="text-xs font-bold uppercase text-slate-500">Student ID</dt><dd class="mt-1 text-navy">{{ selectedUser.studentId || 'Not provided' }}</dd></div>
            <div v-if="selectedUser.role.toLowerCase() !== 'admin'"><dt class="text-xs font-bold uppercase text-slate-500">Program / year</dt><dd class="mt-1 text-navy">{{ selectedUser.program || '—' }} · {{ selectedUser.yearLevel || '—' }}</dd></div>
            <div v-if="selectedUser.role.toLowerCase() !== 'admin'"><dt class="text-xs font-bold uppercase text-slate-500">Contact</dt><dd class="mt-1 text-navy">{{ selectedUser.contactNumber || 'Not provided' }}</dd></div>
            <div v-if="selectedUser.role.toLowerCase() !== 'admin'" class="sm:col-span-2"><dt class="text-xs font-bold uppercase text-slate-500">Address</dt><dd class="mt-1 whitespace-pre-wrap text-navy">{{ selectedUser.address || 'Not provided' }}</dd></div>
            <div v-if="selectedUser.role.toLowerCase() !== 'admin'" class="sm:col-span-2"><dt class="text-xs font-bold uppercase text-slate-500">Bio</dt><dd class="mt-1 whitespace-pre-wrap text-navy">{{ selectedUser.bio || 'Not provided' }}</dd></div>
          </dl>
          <section class="mt-6">
            <h3 class="font-bold text-navy">Group memberships</h3>
            <div v-if="selectedUser.memberships.length" class="mt-3 space-y-2">
              <article
                v-for="membership in selectedUser.memberships"
                :key="membership.id"
                class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3"
              >
                <div>
                  <p class="font-semibold text-navy">{{ membership.group.name }}</p>
                  <p class="text-xs capitalize text-slate-500">{{ membership.role }} · {{ membership.group.status }}</p>
                </div>
                <p class="font-semibold text-navy">{{ formatPhp(membership.group.balance) }}</p>
              </article>
            </div>
            <p v-else class="mt-2 text-sm text-slate-600">No group memberships.</p>
          </section>
        </template>
      </section>
    </div>
  </section>
</template>
