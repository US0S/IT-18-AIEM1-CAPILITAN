<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
await navigateTo('/cash-in', { redirectCode: 302 });
</script>
