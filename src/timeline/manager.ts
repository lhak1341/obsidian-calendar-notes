import type { Moment } from "moment";
import { App, Component, MarkdownView } from "obsidian";
import { mount, unmount } from "svelte";

import { today } from "src/today";
import type { IPeriodicNoteController } from "src/types";

import { createTimeline } from "./timeline";
import Timeline from "./Timeline.svelte";

// Keeps one timeline mounted in every open markdown view. What a timeline shows,
// and when it looks again, is decided in `createTimeline`.
export default class TimelineManager extends Component {
  // Maps each view's containerEl → its mounted Timeline instance
  private timelines = new Map<HTMLElement, ReturnType<typeof mount>>();

  constructor(
    readonly app: App,
    readonly plugin: IPeriodicNoteController
  ) {
    super();
  }

  onload(): void {
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.workspace.on("layout-change", this.onLayoutChange, this));
      this.onLayoutChange();
    });
  }

  onunload(): void {
    for (const instance of this.timelines.values()) {
      void unmount(instance);
    }
    this.timelines.clear();
  }

  private onLayoutChange(): void {
    const openViews = new Map<HTMLElement, MarkdownView>();
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) {
        openViews.set(leaf.view.containerEl, leaf.view);
      }
    });

    // Remove timelines for closed views
    for (const [target, instance] of this.timelines) {
      if (!openViews.has(target)) {
        void unmount(instance);
        this.timelines.delete(target);
      }
    }

    // Add timelines for new views
    for (const [container, view] of openViews) {
      if (!this.timelines.has(container)) {
        this.timelines.set(container, this.mountIn(container, view));
      }
    }
  }

  private mountIn(target: HTMLElement, view: MarkdownView): ReturnType<typeof mount> {
    const { workspace } = this.app;
    const timeline = createTimeline({
      note: () => this.plugin.cache.find(view.file?.path),
      onChange: (refresh) => {
        const refs = [
          workspace.on("file-open", () => refresh()),
          // A pane in the background changes file without a file-open.
          workspace.on("layout-change", () => refresh()),
          workspace.on("periodic-notes:index-changed", () => refresh()),
        ];
        return () => refs.forEach((ref) => workspace.offref(ref));
      },
      settings: this.plugin.settings,
      today,
    });
    return mount(Timeline, {
      target,
      props: {
        timeline,
        onClickDay: async (date: Moment) => {
          const file = await this.plugin.getOrCreatePeriodicNote("day", date);
          if (file) await view.leaf.openFile(file, { active: true });
        },
      },
    });
  }
}
