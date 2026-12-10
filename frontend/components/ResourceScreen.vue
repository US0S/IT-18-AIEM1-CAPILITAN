<script setup lang="ts">
type Row = Record<string, unknown>;

const props = defineProps<{
  title: string;
  description: string;
  endpoint: string;
}>();

const api = useApi();
const rows = ref<Row[]>([]);
const loading = ref(true);
const errorMessage = ref('');

function normalizeRows(value: unknown): Row[] {
  if (Array.isArray(value)) return value.filter((row): row is Row => typeof row === 'object' && row !== null);
  if (typeof value === 'object' && value !== null) {
    const data = (value as { data?: unknown }).data;
    if (Array.isArray(data)) {
      return data.filter((row): row is Row => typeof row === 'object' && row !== null);
    }
    return [value as Row];
  }
  return [];
}

function display(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function load() {
  loading.value = true;
  errorMessage.value = '';
  try {
    rows.value = normalizeRows(await api<unknown>(props.endpoint));
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load data from the API.';
  } finally {
    loading.value = false;
  }
}

const columns = computed(() => Object.keys(rows.value[0] ?? {}).slice(0, 5));

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-sea">NexusBank</p>
        <h1 class="text-3xl font-bold tracking-tight text-forest sm:text-4xl">{{ title }}</h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-sage">{{ description }}</p>
      </div>
      <button class="rounded-xl border border-forest/15 px-4 py-2.5 text-sm font-semibold text-forest hover:bg-white" type="button" @click="load">
        Refresh
      </button>
    </header>

    <div v-if="loading" class="panel p-8 text-sm text-sage">Loading from the NexusBank API…</div>
    <div v-else-if="errorMessage" class="rounded-2xl border border-status-danger/20 bg-white p-6 text-status-danger">
      <p class="font-semibold">Unable to load this screen</p>
      <p class="mt-1 text-sm">{{ errorMessage }}</p>
      <button class="mt-4 text-sm font-semibold underline" type="button" @click="load">Try again</button>
    </div>
    <div v-else-if="rows.length === 0" class="panel p-8">
      <p class="font-semibold text-forest">Nothing to show yet</p>
      <p class="mt-2 text-sm text-sage">When this account has {{ title.toLowerCase() }}, they will appear here.</p>
    </div>
    <div v-else class="panel overflow-hidden">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-forest/10 text-left text-sm">
          <thead class="bg-canvas text-xs uppercase tracking-wide text-sage">
            <tr>
              <th v-for="column in columns" :key="column" class="px-5 py-4 font-semibold">
                {{ column.replace(/[A-Z]/g, (letter: string) => ` ${letter}`).replaceAll('_', ' ') }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-forest/10">
            <tr v-for="(row, index) in rows" :key="String(row.id ?? index)" class="hover:bg-canvas/70">
              <td v-for="column in columns" :key="column" class="max-w-sm px-5 py-4 text-charcoal">
                <span v-if="/balance|amount/i.test(column)" class="font-semibold text-forest">
                  {{ formatPhp(display(row[column])) }}
                </span>
                <span v-else class="break-words">{{ display(row[column]) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
