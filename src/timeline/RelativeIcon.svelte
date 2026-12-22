<script lang="ts">
  import { setIcon } from "obsidian";
  import { onMount } from "svelte";

  let iconEl = $state<HTMLElement>();

  onMount(() => {
    if (iconEl) setIcon(iconEl, "forward-arrow");
  });
</script>

<span bind:this={iconEl}></span>
