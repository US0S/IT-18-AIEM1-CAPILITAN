<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
const route = useRoute();
await navigateTo(
  { path: '/deposit', query: route.query },
  { redirectCode: 302 },
);
</script>

