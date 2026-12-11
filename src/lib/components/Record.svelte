<script>
  import { record } from "$lib/stores.js";
</script>

<button on:click={() => record.update((v) => !v)}>
  {$record ? "Stop Recording" : "Start Recording"}
</button>

<style>

</style>
