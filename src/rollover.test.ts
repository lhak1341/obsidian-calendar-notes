import { describe, expect, it } from "vitest";

import { extractUnfinishedBlocks, insertRolledOverItems, removeBlocks } from "./rollover";

describe("extractUnfinishedBlocks", () => {
  it("returns unfinished checkboxes and leaves out finished ones", () => {
    const content = [
      "# Plan",
      "- [ ] Task A",
      "- [x] Task B",
      "- [ ] Task C",
      "",
      "# Notes",
      "Some notes",
    ].join("\n");

    expect(extractUnfinishedBlocks(content, "# Plan")).toEqual(["- [ ] Task A", "- [ ] Task C"]);
  });

  it("takes the whole indented block with an unfinished top-level checkbox", () => {
    const content = [
      "# Plan",
      "- [ ] Task A",
      "  - [ ] Sub task",
      "  Some note under it",
      "- [x] Task B",
    ].join("\n");

    expect(extractUnfinishedBlocks(content, "# Plan")).toEqual([
      "- [ ] Task A\n  - [ ] Sub task\n  Some note under it",
    ]);
  });

  it("leaves an unfinished child behind when its parent is finished", () => {
    const content = ["# Plan", "- [x] Task A", "  - [ ] Sub task"].join("\n");

    expect(extractUnfinishedBlocks(content, "# Plan")).toEqual([]);
  });

  it("treats any non-x marker as unfinished", () => {
    expect(extractUnfinishedBlocks("# Plan\n- [/] In progress", "# Plan")).toEqual([
      "- [/] In progress",
    ]);
  });

  it("stops the section at the next heading of the same or shallower level", () => {
    const content = [
      "# Plan",
      "## Sub-heading",
      "- [ ] Still in Plan's section",
      "# Next section",
      "- [ ] Not in Plan's section",
    ].join("\n");

    expect(extractUnfinishedBlocks(content, "# Plan")).toEqual(["- [ ] Still in Plan's section"]);
  });

  it("finds nothing when the heading is missing", () => {
    expect(extractUnfinishedBlocks("# Other\n- [ ] Task", "# Plan")).toEqual([]);
  });
});

describe("removeBlocks", () => {
  it("removes the given blocks, children included, and keeps the rest", () => {
    const content = "# Plan\n- [ ] A\n  - [ ] Sub\n- [x] B\n- [ ] C\n\n# Notes\nText";

    expect(removeBlocks(content, "# Plan", ["- [ ] A\n  - [ ] Sub", "- [ ] C"])).toBe(
      "# Plan\n- [x] B\n\n# Notes\nText"
    );
  });

  it("keeps a block that was edited, finished, or gained a child", () => {
    const content = "# Plan\n- [ ] A changed\n- [x] B\n- [ ] C\n  - [ ] New child";

    expect(removeBlocks(content, "# Plan", ["- [ ] A", "- [ ] B", "- [ ] C"])).toBe(content);
  });

  it("removes one occurrence per block given", () => {
    expect(removeBlocks("# Plan\n- [ ] A\n- [ ] A", "# Plan", ["- [ ] A"])).toBe("# Plan\n- [ ] A");
  });

  it("does not touch the same task in another section, or a note without the heading", () => {
    const elsewhere = "# Plan\n\n# Later\n- [ ] A";

    expect(removeBlocks(elsewhere, "# Plan", ["- [ ] A"])).toBe(elsewhere);
    expect(removeBlocks("- [ ] A", "# Plan", ["- [ ] A"])).toBe("- [ ] A");
  });
});

describe("insertRolledOverItems", () => {
  it("appends items to the bottom of an existing section", () => {
    const content = ["# Plan", "- [ ] Existing", "", "# Notes"].join("\n");

    const result = insertRolledOverItems(content, "# Plan", "- [ ] Rolled over");

    expect(result).toBe(
      ["# Plan", "- [ ] Existing", "", "- [ ] Rolled over", "# Notes"].join("\n")
    );
  });

  it("inserts directly under an empty section", () => {
    const content = ["# Plan", "", "# Notes"].join("\n");

    const result = insertRolledOverItems(content, "# Plan", "- [ ] Rolled over");

    expect(result).toBe(["# Plan", "", "- [ ] Rolled over", "# Notes"].join("\n"));
  });

  it("appends a new heading and section when the heading is missing", () => {
    const content = "# Notes\nSome notes";

    const result = insertRolledOverItems(content, "# Plan", "- [ ] Rolled over");

    expect(result).toBe("# Notes\nSome notes\n\n# Plan\n- [ ] Rolled over\n");
  });

  it("is a no-op when there's nothing to insert", () => {
    const content = "# Plan\n";
    expect(insertRolledOverItems(content, "# Plan", "")).toBe(content);
  });
});
