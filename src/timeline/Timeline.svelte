<script lang="ts">
  import type { Moment } from "moment";
  import { untrack } from "svelte";
  import type { Readable } from "svelte/store";
  import { fly } from "svelte/transition";

  import RelativeIcon from "./RelativeIcon.svelte";
  import type { TimelineContent } from "./timeline";

  let {
    timeline,
    onClickDay,
  }: {
    timeline: Readable<TimelineContent | null>;
    onClickDay: (date: Moment) => void;
  } = $props();

  // untrack: one store for the life of the pane.
  const content = untrack(() => timeline);

  let unfolded = $state(false);
</script>

{#if $content}
  <div class="timeline-container">
    <div class="leaf-periodic-button" onclick={() => (unfolded = !unfolded)}>
      {#if $content.looseGuess}
        <RelativeIcon />
      {/if}
      {$content.label}
    </div>
    {#if unfolded}
      <div class="timeline-view" in:fly={{ x: 8 }} out:fly={{ x: 8 }}>
        {#each $content.week as { date, selected, today }}
          <div class="timeline-weekday" class:is-selected={selected} class:is-today={today}>
            <div class="timeline-day-of-week">
              {date.format("ddd")}
            </div>
            <div class="timeline-day" onclick={() => onClickDay(date)}>
              {date.format("DD")}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style lang="scss">
  .timeline-container {
    align-items: flex-end;
    flex-direction: column;
    display: flex;
    gap: 12px;
    height: 56px;
    position: absolute;
    right: 26px;
    top: 56px;
    z-index: 1;

    :global(.native-scrollbars) & {
      right: 16px;
    }
  }

  .leaf-periodic-button {
    background: var(--background-secondary);
    border-radius: 6px;
    border: 1px solid transparent;
    box-shadow: 0 0 1px var(--background-modifier-box-shadow);
    color: var(--text-accent);
    cursor: pointer;
    font-size: 0.7em;
    font-weight: 600;
    letter-spacing: 0.4px;
    padding: 0.3em 0.9em;
    text-transform: uppercase;
    transition: 0.2s border-color ease-in;

    &:hover {
      border-color: var(--background-modifier-border);
    }
  }

  .timeline-view {
    display: flex;
    background-color: var(--background-primary);
    gap: 6px;
  }

  .timeline-weekday {
    display: flex;
    font-size: 0.7em;
    flex-direction: column;
    text-align: center;
  }

  .timeline-day {
    border: 1px solid transparent;
    border-radius: 50%;
    height: 28px;
    line-height: 26px;
    width: 28px;

    &:hover {
      border-color: var(--background-modifier-border);
    }

    .is-selected & {
      background-color: var(--background-secondary);
    }

    .is-today & {
      color: var(--text-accent);
      font-weight: 600;
    }
  }

  .timeline-day-of-week {
    color: var(--text-muted);
    font-size: 0.9em;
    font-weight: 600;
    letter-spacing: 0.2px;

    .is-selected & {
      color: var(--text-normal);
    }
  }
</style>
