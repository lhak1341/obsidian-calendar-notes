<script lang="ts">
  import type { Moment } from "moment";
  import { onDestroy, untrack } from "svelte";
  import { weekTokens } from "src/formatRules";
  import { periodDate, periodKey } from "src/period";
  import { isMetaPressed } from "src/utils";

  import type { CalendarDots, ShownPeriod } from "../calendarDots";
  import { followToday } from "../followToday";

  // ── Props ──────────────────────────────────────────────────────────────────
  let {
    displayedMonth = $bindable(window.moment()),
    today = $bindable(window.moment()),
    selectedId = "",
    showWeekNums = false,
    useJapaneseWeekdays = false,
    weekFormat,
    weekRules,
    dots,
    onClickDay,
    onClickWeek,
    onHoverDay,
    onHoverWeek,
    onContextMenuDay,
    onContextMenuWeek,
  }: {
    displayedMonth?: Moment;
    today?: Moment;
    selectedId?: string;
    showWeekNums?: boolean;
    useJapaneseWeekdays?: boolean;
    // The week note's format: the row labels number weeks as it does.
    weekFormat: string;
    // The locale and week start as `weekRules` in src/period.ts gives them. They
    // are not reactive in moment, so a new value here is what redraws the dates.
    weekRules: string;
    dots: CalendarDots;
    onClickDay?: (date: Moment, isMetaPressed: boolean) => void;
    onClickWeek?: (date: Moment, isMetaPressed: boolean) => void;
    onHoverDay?: (date: Moment, event: PointerEvent) => void;
    onHoverWeek?: (date: Moment, event: PointerEvent) => void;
    onContextMenuDay?: (date: Moment, event: MouseEvent) => void;
    onContextMenuWeek?: (date: Moment, event: MouseEvent) => void;
  } = $props();

  // ── Derived ────────────────────────────────────────────────────────────────
  const JP_DAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;
  // A moment keeps the locale it was made with, so take the current one.
  function inCurrentLocale(date: Moment): Moment {
    void weekRules;
    return date.clone().locale(window.moment.locale());
  }

  const month = $derived(inCurrentLocale(displayedMonth));

  const weekdays = $derived.by(() => {
    void weekRules;
    if (useJapaneseWeekdays) {
      const first = window.moment.localeData().firstDayOfWeek();
      return Array.from({ length: 7 }, (_, i) => JP_DAYS[(first + i) % 7]);
    }
    return window.moment.weekdaysShort(true);
  });

  interface Week {
    uid: string;
    days: Moment[];
  }

  const weeks = $derived.by(() => {
    const startOfMonth = month.clone().date(1);
    const startOffset = startOfMonth.weekday();
    let date = startOfMonth.clone().subtract(startOffset, "days");

    const result: Week[] = [];
    for (let w = 0; w < 6; w++) {
      const days: Moment[] = [];
      for (let d = 0; d < 7; d++) {
        days.push(date.clone());
        date = date.clone().add(1, "day");
      }
      result.push({ uid: periodKey("week", days[0]), days });
    }
    return result;
  });

  function weekLabel(date: Moment): string {
    return periodDate("week", date, weekFormat).format(`[W]${weekTokens(weekFormat).week}`);
  }

  // ── Dots ───────────────────────────────────────────────────────────────────
  // untrack: one object for the life of the pane.
  const dotCounts = untrack(() => dots).counts;

  $effect(() => {
    const periods: ShownPeriod[] = weeks.flatMap((week) =>
      week.days.map((date) => ({ granularity: "day" as const, date }))
    );
    if (showWeekNums) {
      periods.push(...weeks.map((week) => ({ granularity: "week" as const, date: week.days[0] })));
    }
    untrack(() => dots.show(periods));
  });

  // ── Heartbeat: keep today current ─────────────────────────────────────────
  const heartbeat = setInterval(() => {
    const now = window.moment();
    displayedMonth = followToday(displayedMonth, today, now);
    today = now;
  }, 60_000);

  onDestroy(() => clearInterval(heartbeat));

  // Locale-aware "Today" label (e.g. "Today", "Aujourd'hui", etc.)
  const todayDisplayStr = $derived(inCurrentLocale(today).calendar().split(/\d|\s/)[0]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  function prevMonth() {
    displayedMonth = displayedMonth.clone().subtract(1, "month");
  }

  function nextMonth() {
    displayedMonth = displayedMonth.clone().add(1, "month");
  }

  function resetMonth() {
    displayedMonth = today.clone();
  }
</script>

{#snippet dotList(count: number)}
  <div class="dot-container">
    {#each { length: count } as _}
      <svg class="dot" viewBox="0 0 6 6" xmlns="http://www.w3.org/2000/svg"><circle cx="3" cy="3" r="2" /></svg>
    {/each}
  </div>
{/snippet}

<div id="calendar-container" class="container">
  <!-- Navigation -->
  <div class="nav">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <h3 class="title" onclick={resetMonth}>
      <span class="year">{month.format("YYYY")}</span>
      <span class="month">{month.format("MMM")}</span>
    </h3>
    <div class="right-nav">
      <div class="arrow" onclick={prevMonth} aria-label="Previous month" role="button" tabindex="0">
        <svg focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512">
          <path fill="currentColor" d="M34.52 239.03L228.87 44.69c9.37-9.37 24.57-9.37 33.94 0l22.67 22.67c9.36 9.36 9.37 24.52.04 33.9L131.49 256l154.02 154.75c9.34 9.38 9.32 24.54-.04 33.9l-22.67 22.67c-9.37 9.37-24.57 9.37-33.94 0L34.52 272.97c-9.37-9.37-9.37-24.57 0-33.94z"></path>
        </svg>
      </div>
      <div class="reset-button" onclick={resetMonth} role="button" tabindex="0">{todayDisplayStr}</div>
      <div class="arrow right" onclick={nextMonth} aria-label="Next month" role="button" tabindex="0">
        <svg focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512">
          <path fill="currentColor" d="M34.52 239.03L228.87 44.69c9.37-9.37 24.57-9.37 33.94 0l22.67 22.67c9.36 9.36 9.37 24.52.04 33.9L131.49 256l154.02 154.75c9.34 9.38 9.32 24.54-.04 33.9l-22.67 22.67c-9.37 9.37-24.57 9.37-33.94 0L34.52 272.97c-9.37-9.37-9.37-24.57 0-33.94z"></path>
        </svg>
      </div>
    </div>
  </div>

  <!-- Grid -->
  <table class="calendar">
    <colgroup>
      {#if showWeekNums}<col />{/if}
      {#each weekdays as _}<col />{/each}
    </colgroup>
    <thead class:japanese-weekdays={useJapaneseWeekdays}>
      <tr>
        {#if showWeekNums}<th></th>{/if}
        {#each weekdays as day}<th>{day}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each weeks as week (week.uid)}
        <tr>
          {#if showWeekNums}
            {@const weekDate = week.days[0]}
            <td class="weeknum-td">
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="week-num"
                class:active={selectedId === week.uid}
                onclick={(e) => onClickWeek?.(weekDate.clone().weekday(0), isMetaPressed(e))}
                oncontextmenu={(e) => { e.preventDefault(); onContextMenuWeek?.(weekDate, e); }}
                onpointerenter={(e) => onHoverWeek?.(weekDate, e)}
                role="button"
                tabindex="0"
                onkeydown={(e) => e.key === "Enter" && onClickWeek?.(weekDate.clone().weekday(0), false)}
              >
                {weekLabel(weekDate)}
                {@render dotList($dotCounts[week.uid] ?? 0)}
              </div>
            </td>
          {/if}

          {#each week.days as date (date.format())}
            {@const dayId = periodKey("day", date)}
            <td>
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="day"
                class:today={date.isSame(today, "day")}
                class:active={selectedId === dayId}
                class:adjacent-month={!date.isSame(displayedMonth, "month")}
                onclick={(e) => onClickDay?.(date, isMetaPressed(e))}
                oncontextmenu={(e) => { e.preventDefault(); onContextMenuDay?.(date, e); }}
                onpointerenter={(e) => onHoverDay?.(date, e)}
                role="button"
                tabindex="0"
                onkeydown={(e) => e.key === "Enter" && onClickDay?.(date, false)}
              >
                {date.format("D")}
                {@render dotList($dotCounts[dayId] ?? 0)}
              </div>
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .container {
    --color-background-day: transparent;
    --color-background-weeknum: transparent;
    --color-arrow: var(--text-muted);
    --color-button: var(--text-muted);
    --color-text-title: var(--text-normal);
    --color-text-heading: var(--text-muted);
    --color-text-day: var(--text-normal);
    --color-text-today: var(--interactive-accent);
    --color-text-weeknum: var(--text-muted);
    padding: 0 8px;
  }

  /* Navigation */
  .nav {
    align-items: center;
    display: flex;
    margin: 0.6em 0 1em;
    padding: 0 8px;
    width: 100%;
  }

  .title {
    color: var(--color-text-title);
    cursor: pointer;
    font-size: 1.5em;
    margin: 0;
  }

  .month {
    font-weight: 500;
    text-transform: capitalize;
  }

  .year {
    color: var(--interactive-accent);
  }

  .right-nav {
    display: flex;
    justify-content: center;
    margin-left: auto;
  }

  .reset-button {
    cursor: pointer;
    border-radius: 4px;
    color: var(--color-button);
    font-size: 0.7em;
    font-weight: 600;
    letter-spacing: 1px;
    margin: 0 4px;
    padding: 0 4px;
    text-transform: uppercase;
  }

  .arrow {
    align-items: center;
    cursor: pointer;
    display: flex;
    justify-content: center;
    width: 24px;
  }

  .arrow.right {
    transform: rotate(180deg);
  }

  .arrow svg {
    color: var(--color-arrow);
    height: 16px;
    width: 16px;
  }

  /* Table */
  .calendar {
    border-collapse: collapse;
    width: 100%;
  }

  .calendar th {
    background-color: transparent;
    color: var(--color-text-heading);
    font-size: 0.7em !important;
    letter-spacing: 0.9px !important;
    padding: 4px;
    text-align: center;
    text-transform: uppercase;
  }

  .calendar .japanese-weekdays th {
    font-size: 0.85em !important;
  }

  /* Day cells */
  .day {
    background-color: var(--color-background-day);
    border-radius: 4px;
    color: var(--color-text-day);
    cursor: pointer;
    font-size: 0.8em;
    height: 100%;
    padding: 4px;
    position: relative;
    text-align: center;
    transition: background-color 0.1s ease-in, color 0.1s ease-in;
    vertical-align: baseline;
  }

  .day:hover {
    background-color: var(--interactive-hover);
  }

  .day.adjacent-month {
    opacity: 0.25;
  }

  .day.today {
    color: var(--color-text-today);
  }

  .day:active,
  .day.active,
  .day.active.today {
    background-color: var(--interactive-accent);
    color: var(--text-on-accent);
  }

  .day.active:hover {
    background-color: var(--interactive-accent-hover);
  }

  /* Week number cells */
  .weeknum-td {
    border-right: 1px solid var(--background-modifier-border);
  }

  .week-num {
    background-color: var(--color-background-weeknum);
    border-radius: 4px;
    color: var(--color-text-weeknum);
    cursor: pointer;
    font-size: 0.65em;
    font-variant-numeric: tabular-nums;
    height: 100%;
    padding: 4px;
    text-align: center;
    transition: background-color 0.1s ease-in, color 0.1s ease-in;
    vertical-align: baseline;
  }

  .week-num:hover {
    background-color: var(--interactive-hover);
  }

  .week-num.active:hover {
    background-color: var(--interactive-accent-hover);
  }

  .week-num.active {
    background-color: var(--interactive-accent);
    color: var(--text-on-accent);
  }

  /* Dots */
  .dot-container {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    line-height: 6px;
    min-height: 6px;
  }

  .dot {
    display: inline-block;
    fill: currentColor;
    height: 6px;
    margin: 0 1px;
    width: 6px;
  }
</style>
