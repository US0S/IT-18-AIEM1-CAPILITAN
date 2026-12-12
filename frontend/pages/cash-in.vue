<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
await navigateTo('/deposit', { redirectCode: 301 });
</script>

