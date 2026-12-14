<script setup lang="ts">
const dialog = ref<HTMLDialogElement | null>(null);

function openDialog() {
  dialog.value?.showModal();
}

function closeOnBackdrop(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close();
}
</script>

<template>
  <div>
    <button
      class="text-left text-sm font-semibold text-slate-600 underline decoration-slate-400 underline-offset-4 hover:text-primary"
      type="button"
      @click="openDialog"
    >
      Quick view
    </button>

    <dialog
      ref="dialog"
      class="terms-dialog"
      aria-labelledby="terms-dialog-title"
      @click="closeOnBackdrop"
    >
      <header class="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p class="text-xs font-bold uppercase tracking-[0.16em] text-primary">NexusBank</p>
          <h2 id="terms-dialog-title" class="mt-1 text-2xl font-bold text-navy">
            Terms &amp; Conditions
          </h2>
        </div>
        <button
          class="btn btn-secondary shrink-0"
          type="button"
          aria-label="Close Terms and Conditions"
          autofocus
          @click="dialog?.close()"
        >
          Close
        </button>
      </header>
      <TermsContent id-prefix="terms-dialog-" />
      <NuxtLink class="mt-6 inline-flex font-semibold text-primary underline" to="/terms">
        Read the full Terms &amp; Conditions page
      </NuxtLink>
    </dialog>
  </div>
</template>

<style>
.terms-dialog {
  width: min(calc(100vw - 2rem), 48rem);
  max-width: 48rem;
  max-height: 90vh;
  max-height: 90dvh;
  overflow-y: auto;
  border: 0;
  border-radius: 1rem;
  padding: 1.25rem;
  box-shadow: 0 24px 60px -16px rgb(15 23 42 / 45%);
}

.terms-dialog::backdrop {
  background: rgb(2 6 23 / 70%);
}

@media (min-width: 640px) {
  .terms-dialog { padding: 1.75rem; }
}
</style>
