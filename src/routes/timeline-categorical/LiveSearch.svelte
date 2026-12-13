<script>
  let { query = $bindable(""), count = 0 } = $props();
  let timer;

  function oninput(e) {
    const value = e.currentTarget.value;
    clearTimeout(timer);
    timer = setTimeout(() => (query = value), 250);
  }
</script>

<label title="Highlight every report that contains this word, in German or English">
  <input type="search" placeholder="search…" value={query} {oninput} />
  {#if query.trim().length >= 2}<span>{count}</span>{/if}
</label>

<style>
  label {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--grey-dark);
  }
  input {
    width: 180px;
    border: 1px solid var(--grey-light);
    background: var(--white);
    font: inherit;
    padding: 4px 6px;
  }
</style>
