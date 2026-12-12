<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    currentPage: number;
    pageSize: number;
    totalItems: number;
    itemLabel: string;
    hideWhenSinglePage?: boolean;
  }>(),
  { hideWhenSinglePage: false },
);

const emit = defineEmits<{
  'page-change': [page: number];
}>();

const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.totalItems / props.pageSize)),
);
const startItem = computed(() =>
  props.totalItems === 0 ? 0 : (props.currentPage - 1) * props.pageSize + 1,
);
const endItem = computed(() =>
  Math.min(props.currentPage * props.pageSize, props.totalItems),
);
const pageNumbers = computed(() =>
  Array.from({ length: totalPages.value }, (_, index) => index + 1),
);

watch(
  [() => props.currentPage, totalPages],
  ([currentPage, pages]) => {
    if (currentPage > pages) emit('page-change', pages);
  },
  { immediate: true },
);

function goToPage(page: number) {
  emit('page-change', Math.min(Math.max(page, 1), totalPages.value));
}
</script>

<template>
  <footer
    v-if="!hideWhenSinglePage || totalPages > 1"
    class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4"
  >
    <p class="text-sm text-slate-600" aria-live="polite">
      Showing {{ startItem }}–{{ endItem }} of {{ totalItems }} {{ itemLabel }}
    </p>
    <nav class="flex flex-wrap items-center gap-1" :aria-label="`${itemLabel} pagination`">
      <button
        class="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="currentPage <= 1"
        type="button"
        @click="goToPage(currentPage - 1)"
      >
        Previous
      </button>
      <button
        v-for="page in pageNumbers"
        :key="page"
        class="min-w-10 rounded-lg border px-3 py-2 text-sm font-semibold"
        :class="currentPage === page
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-slate-200 text-slate-700 hover:bg-slate-50'"
        :aria-current="currentPage === page ? 'page' : undefined"
        :aria-label="`Page ${page}`"
        type="button"
        @click="goToPage(page)"
      >
        {{ page }}
      </button>
      <button
        class="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="currentPage >= totalPages"
        type="button"
        @click="goToPage(currentPage + 1)"
      >
        Next
      </button>
    </nav>
  </footer>
</template>
