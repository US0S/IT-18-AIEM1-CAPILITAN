<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
const route = useRoute();
await navigateTo(`/groups/${route.params.id}`, { redirectCode: 302 });
</script>
