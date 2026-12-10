<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
</script>

<template>
  <ResourceScreen title="Transactions" description="Inspect transaction records available to the signed-in administrator." endpoint="/transactions" />
</template>
