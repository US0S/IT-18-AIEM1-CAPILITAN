<script setup lang="ts">
definePageMeta({ middleware: 'auth' });

interface ProfileForm {
  nickname: string;
  firstName: string;
  lastName: string;
  studentId: string;
  program: string;
  yearLevel: string;
  bio: string;
  contactNumber: string;
  address: string;
}

interface ProfileResponse {
  email: string;
  nickname: string | null;
  firstName: string | null;
  lastName: string | null;
  studentId: string | null;
  program: string | null;
  yearLevel: string | null;
  bio: string | null;
  contactNumber: string | null;
  address: string | null;
  fullName: string;
  role: string;
}

type RequiredProfileField =
  | 'firstName'
  | 'lastName'
  | 'contactNumber'
  | 'address';

const auth = useAuthStore();
const isAdmin = computed(() => auth.user?.role.toLowerCase() === 'admin');
const api = useApi();
const profile = reactive<ProfileForm>({
  nickname: '',
  firstName: '',
  lastName: '',
  studentId: '',
  program: '',
  yearLevel: '',
  bio: '',
  contactNumber: '',
  address: '',
});
const savedProfile = ref<ProfileForm | null>(null);
const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});
const fieldErrors = reactive<Record<RequiredProfileField, string>>({
  firstName: '',
  lastName: '',
  contactNumber: '',
  address: '',
});
const loading = ref(true);
const saving = ref(false);
const editing = ref(true);
const hasSavedCompleteProfile = ref(false);
const changingPassword = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const passwordError = ref('');
const passwordSuccess = ref('');
const deactivationPassword = ref('');
const deactivationError = ref('');
const deactivating = ref(false);
const emailAddress = ref('');
const emailChangePassword = ref('');
const emailChangeNewEmail = ref('');
const emailChangeOtp = ref('');
const emailChangeOtpRequested = ref(false);
const emailChangeDevOtp = ref('');
const emailChangeError = ref('');
const emailChangeSuccess = ref('');
const changingEmail = ref(false);

const pageTitle = computed(() =>
  hasSavedCompleteProfile.value ? 'Profile' : 'Complete your profile',
);

function isRequiredProfileComplete(value: ProfileForm) {
  return Boolean(value.firstName.trim() && value.lastName.trim()) &&
    (isAdmin.value ||
      Boolean(value.contactNumber.trim() && value.address.trim()));
}

function normalizePhilippinePhone(value: string) {
  return value.trim().replace(/[\s()-]/g, '');
}

function setProfile(data: ProfileResponse) {
  emailAddress.value = data.email ?? auth.user?.email ?? '';
  Object.assign(profile, {
    nickname: data.nickname ?? '',
    firstName: data.firstName ?? '',
    lastName: data.lastName ?? '',
    studentId: data.studentId ?? '',
    program: data.program ?? '',
    yearLevel: data.yearLevel ?? '',
    bio: data.bio ?? '',
    contactNumber: data.contactNumber ?? '',
    address: data.address ?? '',
  });
}

function clearFieldErrors() {
  fieldErrors.firstName = '';
  fieldErrors.lastName = '';
  fieldErrors.contactNumber = '';
  fieldErrors.address = '';
}

function validateProfile() {
  clearFieldErrors();

  if (!profile.firstName.trim()) {
    fieldErrors.firstName = 'First name is required.';
  }
  if (!profile.lastName.trim()) {
    fieldErrors.lastName = 'Last name is required.';
  }
  if (!isAdmin.value) {
    if (!profile.contactNumber.trim()) {
      fieldErrors.contactNumber = 'Contact number is required.';
    } else if (
      !/^(?:09\d{9}|\+639\d{9})$/.test(
        normalizePhilippinePhone(profile.contactNumber),
      )
    ) {
      fieldErrors.contactNumber =
        'Enter a Philippine mobile number, such as 09XXXXXXXXX or +639XXXXXXXXX.';
    }
    if (!profile.address.trim()) {
      fieldErrors.address = 'Address is required.';
    }
  }

  return !Object.values(fieldErrors).some(Boolean);
}

async function loadProfile() {
  if (!auth.user) {
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMessage.value = '';
  try {
    const data = await api<ProfileResponse>(
      `/users/${auth.user.id}/profile`,
    );
    setProfile(data);
    savedProfile.value = { ...profile };
    hasSavedCompleteProfile.value = isRequiredProfileComplete(profile);
    editing.value = !hasSavedCompleteProfile.value;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load your profile.';
  } finally {
    loading.value = false;
  }
}

function beginEdit() {
  editing.value = true;
  errorMessage.value = '';
  successMessage.value = '';
  clearFieldErrors();
}

function cancelEdit() {
  if (!savedProfile.value || !hasSavedCompleteProfile.value) return;
  Object.assign(profile, savedProfile.value);
  editing.value = false;
  errorMessage.value = '';
  successMessage.value = '';
  clearFieldErrors();
}

async function saveProfile() {
  errorMessage.value = '';
  successMessage.value = '';
  if (!auth.user || !validateProfile()) return;

  saving.value = true;
  try {
    const updated = await api<ProfileResponse>(
      `/users/${auth.user.id}/profile`,
      {
        method: 'PUT',
        body: {
          ...profile,
          contactNumber: normalizePhilippinePhone(profile.contactNumber),
        },
      },
    );
    setProfile(updated);
    profile.contactNumber = normalizePhilippinePhone(
      profile.contactNumber,
    );
    savedProfile.value = { ...profile };
    hasSavedCompleteProfile.value = isRequiredProfileComplete(profile);
    editing.value = false;
    auth.user = {
      ...auth.user,
      nickname: updated.nickname ?? undefined,
      firstName: updated.firstName ?? undefined,
      lastName: updated.lastName ?? undefined,
      fullName: updated.fullName,
    };
    successMessage.value = 'Your profile has been updated.';
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not update your profile.';
  } finally {
    saving.value = false;
  }
}

async function changePassword() {
  passwordError.value = '';
  passwordSuccess.value = '';
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordError.value = 'New password and confirmation do not match.';
    return;
  }

  changingPassword.value = true;
  try {
    await api('/auth/change-password', {
      method: 'PATCH',
      body: {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      },
    });
    passwordForm.currentPassword = '';
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';
    passwordSuccess.value = 'Your password has been changed.';
  } catch (error) {
    passwordError.value =
      error instanceof Error ? error.message : 'Could not change your password.';
  } finally {
    changingPassword.value = false;
  }
}

async function requestEmailChangeOtp() {
  emailChangeError.value = '';
  emailChangeSuccess.value = '';
  changingEmail.value = true;
  try {
    const result = await api<{
      sent: boolean;
      message: string;
      expiresInSeconds: number;
      devOtp?: string;
    }>('/users/me/change-email/otp', {
      method: 'POST',
      body: {
        currentPassword: emailChangePassword.value,
        newEmail: emailChangeNewEmail.value,
      },
    });
    emailChangeOtpRequested.value = true;
    emailChangeDevOtp.value = result.devOtp ?? '';
    emailChangeSuccess.value = result.message;
  } catch (error) {
    emailChangeError.value =
      error instanceof Error ? error.message : 'Could not request the email change code.';
  } finally {
    changingEmail.value = false;
  }
}

async function confirmEmailChange() {
  emailChangeError.value = '';
  emailChangeSuccess.value = '';
  changingEmail.value = true;
  try {
    const result = await api<{
      user: { id: number; email: string; [key: string]: unknown };
      accessToken: string;
    }>('/users/me/change-email', {
      method: 'PATCH',
      body: {
        currentPassword: emailChangePassword.value,
        newEmail: emailChangeNewEmail.value,
        otp: emailChangeOtp.value.trim(),
      },
    });
    emailAddress.value = result.user.email;
    auth.token = result.accessToken;
    if (auth.user) auth.user = { ...auth.user, email: result.user.email };
    emailChangeOtpRequested.value = false;
    emailChangePassword.value = '';
    emailChangeNewEmail.value = '';
    emailChangeOtp.value = '';
    emailChangeDevOtp.value = '';
    emailChangeSuccess.value = 'Email address updated successfully.';
  } catch (error) {
    emailChangeError.value =
      error instanceof Error ? error.message : 'Could not change the email address.';
  } finally {
    changingEmail.value = false;
  }
}

async function deactivateAccount() {
  deactivationError.value = '';
  if (
    !window.confirm(
      'Deactivate your account? You will be signed out and can reactivate it later by signing in again.',
    )
  ) {
    return;
  }

  deactivating.value = true;
  try {
    await auth.deactivateSelf(deactivationPassword.value);
    auth.clearSession();
    await navigateTo('/?accountDeactivated=1');
  } catch (error) {
    deactivationError.value =
      error instanceof Error ? error.message : 'Could not deactivate your account.';
  } finally {
    deactivating.value = false;
  }
}

onMounted(loadProfile);
</script>

<template>
  <section class="mx-auto max-w-3xl">
    <header class="mb-7">
      <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">
        {{ isAdmin ? 'Administrator profile' : 'Personal details' }}
      </p>
      <h1 class="text-3xl font-bold text-navy">{{ pageTitle }}</h1>
      <p class="mt-2 text-sm text-slate-600">
        {{ isAdmin ? 'Manage your administrator identity and security settings.' : 'Keep your account and payout information up to date.' }}
      </p>
    </header>

    <p
      v-if="errorMessage"
      class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <p
      v-if="successMessage"
      class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800"
      role="status"
    >
      {{ successMessage }}
    </p>
    <p v-if="loading" class="panel p-8 text-slate-600">
      Loading your profile…
    </p>

    <form
      v-else-if="editing"
      class="panel grid gap-4 p-6 sm:grid-cols-2"
      novalidate
      @submit.prevent="saveProfile"
    >
      <label class="block space-y-2 text-sm font-semibold text-navy">
        Nickname
        <input
          v-model.trim="profile.nickname"
          class="field"
          maxlength="50"
        >
      </label>
      <label class="block space-y-2 text-sm font-semibold text-navy">
        First name <span aria-hidden="true" class="text-red-600">*</span>
        <input
          v-model.trim="profile.firstName"
          class="field"
          :aria-invalid="Boolean(fieldErrors.firstName)"
          :aria-describedby="fieldErrors.firstName ? 'first-name-error' : undefined"
          maxlength="100"
          required
        >
        <span
          v-if="fieldErrors.firstName"
          id="first-name-error"
          class="block text-xs font-normal text-red-700"
          role="alert"
        >
          {{ fieldErrors.firstName }}
        </span>
      </label>
      <label class="block space-y-2 text-sm font-semibold text-navy">
        Last name <span aria-hidden="true" class="text-red-600">*</span>
        <input
          v-model.trim="profile.lastName"
          class="field"
          :aria-invalid="Boolean(fieldErrors.lastName)"
          :aria-describedby="fieldErrors.lastName ? 'last-name-error' : undefined"
          maxlength="100"
          required
        >
        <span
          v-if="fieldErrors.lastName"
          id="last-name-error"
          class="block text-xs font-normal text-red-700"
          role="alert"
        >
          {{ fieldErrors.lastName }}
        </span>
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy">
        Student ID
        <input
          v-model.trim="profile.studentId"
          class="field"
          maxlength="50"
        >
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy">
        Program
        <input
          v-model.trim="profile.program"
          class="field"
          maxlength="100"
        >
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy">
        Year level
        <input
          v-model.trim="profile.yearLevel"
          class="field"
          maxlength="30"
        >
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
        Bio
        <textarea
          v-model.trim="profile.bio"
          class="field"
          rows="3"
          maxlength="500"
        />
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy">
        Contact number <span aria-hidden="true" class="text-red-600">*</span>
        <input
          v-model.trim="profile.contactNumber"
          class="field"
          :aria-invalid="Boolean(fieldErrors.contactNumber)"
          :aria-describedby="fieldErrors.contactNumber ? 'contact-number-error' : undefined"
          autocomplete="tel"
          maxlength="30"
          placeholder="09XXXXXXXXX or +639XXXXXXXXX"
          required
          type="tel"
        >
        <span
          v-if="fieldErrors.contactNumber"
          id="contact-number-error"
          class="block text-xs font-normal text-red-700"
          role="alert"
        >
          {{ fieldErrors.contactNumber }}
        </span>
      </label>
      <label v-if="!isAdmin" class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
        Address <span aria-hidden="true" class="text-red-600">*</span>
        <textarea
          v-model.trim="profile.address"
          class="field"
          :aria-invalid="Boolean(fieldErrors.address)"
          :aria-describedby="fieldErrors.address ? 'address-error' : undefined"
          rows="3"
          maxlength="255"
          required
        />
        <span
          v-if="fieldErrors.address"
          id="address-error"
          class="block text-xs font-normal text-red-700"
          role="alert"
        >
          {{ fieldErrors.address }}
        </span>
      </label>
      <div class="flex flex-wrap gap-3 sm:col-span-2">
        <button class="button-primary" :disabled="saving" type="submit">
          {{
            saving
              ? 'Saving…'
              : hasSavedCompleteProfile
                ? 'Save changes'
                : 'Save profile'
          }}
        </button>
        <button
          v-if="hasSavedCompleteProfile"
          class="btn btn-secondary"
          :disabled="saving"
          type="button"
          @click="cancelEdit"
        >
          Cancel
        </button>
      </div>
    </form>

    <section v-else class="panel p-6">
      <dl class="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <div>
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Account role</dt>
          <dd class="mt-1 capitalize text-navy">{{ auth.user?.role }}</dd>
        </div>
        <div>
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Email</dt>
          <dd class="mt-1 break-all text-navy">{{ emailAddress }}</dd>
        </div>
        <div>
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Nickname</dt>
          <dd class="mt-1 text-navy">{{ profile.nickname || 'Not provided' }}</dd>
        </div>
        <div>
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">First name</dt>
          <dd class="mt-1 text-navy">{{ profile.firstName }}</dd>
        </div>
        <div>
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Last name</dt>
          <dd class="mt-1 text-navy">{{ profile.lastName }}</dd>
        </div>
        <div v-if="!isAdmin">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Student ID</dt>
          <dd class="mt-1 text-navy">{{ profile.studentId || 'Not provided' }}</dd>
        </div>
        <div v-if="!isAdmin">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Program</dt>
          <dd class="mt-1 text-navy">{{ profile.program || 'Not provided' }}</dd>
        </div>
        <div v-if="!isAdmin">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Year level</dt>
          <dd class="mt-1 text-navy">{{ profile.yearLevel || 'Not provided' }}</dd>
        </div>
        <div v-if="!isAdmin" class="sm:col-span-2">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Bio</dt>
          <dd class="mt-1 whitespace-pre-wrap text-navy">{{ profile.bio || 'Not provided' }}</dd>
        </div>
        <div v-if="!isAdmin">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Contact number</dt>
          <dd class="mt-1 text-navy">{{ profile.contactNumber }}</dd>
        </div>
        <div v-if="!isAdmin" class="sm:col-span-2">
          <dt class="text-xs font-bold uppercase tracking-wide text-slate-500">Address</dt>
          <dd class="mt-1 whitespace-pre-wrap text-navy">{{ profile.address }}</dd>
        </div>
      </dl>
      <button class="button-primary mt-6" type="button" @click="beginEdit">
        Edit profile
      </button>
    </section>

    <section
      v-if="hasSavedCompleteProfile && !loading && !editing"
      class="panel mt-6 space-y-4 p-6"
    >
      <header>
        <h2 class="text-xl font-bold text-navy">Change password</h2>
        <p class="mt-1 text-sm text-slate-600">
          Use at least 12 characters with uppercase and lowercase letters, a
          number, and a symbol.
        </p>
      </header>
      <p
        v-if="passwordError"
        class="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        role="alert"
      >
        {{ passwordError }}
      </p>
      <p
        v-if="passwordSuccess"
        class="rounded-lg bg-green-50 p-3 text-sm text-green-800"
        role="status"
      >
        {{ passwordSuccess }}
      </p>
      <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="changePassword">
        <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">
          Current password
          <input
            v-model="passwordForm.currentPassword"
            class="field"
            autocomplete="current-password"
            maxlength="256"
            required
            type="password"
          >
        </label>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          New password
          <input
            v-model="passwordForm.newPassword"
            class="field"
            autocomplete="new-password"
            maxlength="256"
            minlength="12"
            required
            type="password"
          >
        </label>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Confirm new password
          <input
            v-model="passwordForm.confirmPassword"
            class="field"
            autocomplete="new-password"
            maxlength="256"
            minlength="12"
            required
            type="password"
          >
        </label>
        <div class="sm:col-span-2">
          <button
            class="button-primary"
            :disabled="changingPassword"
            type="submit"
          >
            {{ changingPassword ? 'Changing…' : 'Change password' }}
          </button>
        </div>
      </form>
    </section>

    <section
      v-if="hasSavedCompleteProfile && !loading && !editing"
      class="panel mt-6 space-y-4 p-6"
    >
      <header>
        <h2 class="text-xl font-bold text-navy">Change Email</h2>
        <p class="mt-1 text-sm text-slate-600">Verify your password and a 6-digit code before changing the email on this account.</p>
      </header>
      <p v-if="emailChangeError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ emailChangeError }}</p>
      <p v-if="emailChangeSuccess" class="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ emailChangeSuccess }}</p>
      <form v-if="!emailChangeOtpRequested" class="grid gap-4 sm:grid-cols-2" @submit.prevent="requestEmailChangeOtp">
        <label class="block space-y-2 text-sm font-semibold text-navy">
          New Email Address
          <input v-model.trim="emailChangeNewEmail" class="field" autocomplete="email" required type="email">
        </label>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Current Password
          <input v-model="emailChangePassword" class="field" autocomplete="current-password" maxlength="256" required type="password">
        </label>
        <div class="sm:col-span-2">
          <button class="button-primary" :disabled="changingEmail" type="submit">
            {{ changingEmail ? 'Sending code…' : 'Request Email Change OTP' }}
          </button>
        </div>
      </form>
      <form v-else class="space-y-4" @submit.prevent="confirmEmailChange">
        <p v-if="emailChangeDevOtp" class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          Development OTP: <strong>{{ emailChangeDevOtp }}</strong>
        </p>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          6-digit verification code
          <input v-model.trim="emailChangeOtp" class="field" autocomplete="one-time-code" inputmode="numeric" maxlength="6" minlength="6" pattern="[0-9]{6}" required>
        </label>
        <button class="button-primary" :disabled="changingEmail" type="submit">
          {{ changingEmail ? 'Changing…' : 'Confirm Email Change' }}
        </button>
      </form>
    </section>

    <section
      v-if="!isAdmin && !loading"
      class="panel mt-6 space-y-4 border border-red-200 p-6"
    >
      <div>
        <h2 class="text-xl font-bold text-red-800">Deactivate account</h2>
        <p class="mt-1 text-sm text-slate-600">
          You will be signed out. You can reactivate your member account later by signing in with your password.
        </p>
      </div>
      <p
        v-if="deactivationError"
        class="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        role="alert"
      >
        {{ deactivationError }}
      </p>
      <form class="space-y-3" @submit.prevent="deactivateAccount">
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Confirm with your current password
          <input
            v-model="deactivationPassword"
            class="field"
            autocomplete="current-password"
            maxlength="256"
            required
            type="password"
          >
        </label>
        <button
          class="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
          :disabled="deactivating"
          type="submit"
        >
          {{ deactivating ? 'Deactivating…' : 'Deactivate my account' }}
        </button>
      </form>
    </section>
  </section>
</template>
