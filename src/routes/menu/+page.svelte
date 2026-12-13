<script>
  const current = [
    ["/", "Home"],
    ["/timeline-categorical/", "Timeline Categorical"],
    ["/stories/", "Stories"],
    ["/reports/", "Reports"],
    ["/exhibit/timeline/", "Exhibition: Projection"],
    ["/exhibit/control/", "Exhibition: Controller"],
  ];

  const archive = [
    ["/archive/latest/", "Latest"],
    ["/archive/timeline/", "Timeline"],
    ["/archive/timeline-animated/", "Timeline Animated"],
  ];
</script>

<nav>
  {#each current as [href, label]}
    <a data-sveltekit-reload {href}>{label}</a>
  {/each}

  <h2>Archive</h2>
  {#each archive as [href, label]}
    <a data-sveltekit-reload {href}>{label}</a>
  {/each}
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 1em;
    margin: 1rem;
  }
  a {
    color: var(--white);
    font-size: 36px;
    text-decoration: none;
  }
  h2 {
    margin-top: 1em;
    color: var(--grey);
  }
</style>
