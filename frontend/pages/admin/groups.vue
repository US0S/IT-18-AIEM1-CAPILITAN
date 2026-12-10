<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
</script>

<template>
  <ResourceScreen title="Group wallets" description="Administrative view of group wallet records." endpoint="/groupwallets" />
</template>
