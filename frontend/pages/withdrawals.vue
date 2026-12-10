<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
await navigateTo('/groups', { redirectCode: 302 });
</script>
