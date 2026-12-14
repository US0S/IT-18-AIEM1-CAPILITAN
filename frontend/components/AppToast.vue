<script setup lang="ts">
const { notification, dismiss } = useAppNotification();
let timeoutId: number | undefined;

watch(
  () => notification.value?.id,
  () => {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    if (notification.value) {
      timeoutId = window.setTimeout(dismiss, 7000);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (timeoutId !== undefined) window.clearTimeout(timeoutId);
});
</script>

<template>
  <div
    v-if="notification"
    class="fixed inset-x-4 top-4 z-[200] mx-auto flex max-w-lg items-start justify-between gap-4 rounded-xl border p-4 shadow-xl"
    :class="notification.tone === 'success'
      ? 'border-green-200 bg-green-50 text-green-900'
      : 'border-amber-200 bg-amber-50 text-amber-950'"
    role="status"
    aria-live="polite"
  >
    <p class="min-w-0 break-words text-sm font-medium">{{ notification.message }}</p>
    <button
      class="shrink-0 rounded px-2 py-1 text-sm font-semibold underline"
      type="button"
      aria-label="Dismiss notification"
      @click="dismiss"
    >
      Dismiss
    </button>
  </div>
</template>
