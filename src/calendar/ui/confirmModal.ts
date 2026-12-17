import { Modal, Setting, type App } from "obsidian";

class ConfirmCreateModal extends Modal {
  private answer = false;

  constructor(
    app: App,
    private readonly message: string,
    private readonly done: (answer: boolean) => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle("Create note");
    this.scope.register([], "Enter", () => {
      this.confirm();
      return false;
    });
    this.contentEl.createEl("p", { text: this.message });
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText("Create")
          .setCta()
          .onClick(() => this.confirm())
      );
  }

  private confirm(): void {
    this.answer = true;
    this.close();
  }

  onClose(): void {
    this.contentEl.empty();
    this.done(this.answer);
  }
}

// The Obsidian side of openWithConfirm's AskToCreate port.
export function askInModal(app: App): (message: string) => Promise<boolean> {
  return (message) =>
    new Promise((resolve) => new ConfirmCreateModal(app, message, resolve).open());
}
