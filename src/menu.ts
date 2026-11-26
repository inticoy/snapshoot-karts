export type MenuItem = {
  label: string;
  note: string;
  fill?: (host: HTMLElement) => void;
  act: () => void;
};

/** Left list and right panel, same arrangement as SnapShoot Classic's menu. */
export class Menu {
  private items: MenuItem[] = [];
  private index = 0;
  private onBack: (() => void) | null = null;
  private readonly title: HTMLElement;
  private readonly list: HTMLElement;
  private readonly detail: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    this.title = root.querySelector("#menu-title")!;
    this.list = root.querySelector("#menu-list")!;
    this.detail = root.querySelector("#menu-detail")!;
  }

  get visible() {
    return !this.root.hidden;
  }

  show(title: string, items: MenuItem[], onBack: (() => void) | null, index = 0) {
    this.title.textContent = title;
    this.items = items;
    this.index = Math.min(index, Math.max(0, items.length - 1));
    this.onBack = onBack;
    this.root.hidden = false;
    this.render();
  }

  hide() {
    this.root.hidden = true;
    this.items = [];
    this.onBack = null;
    if (this.root.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  move(delta: number) {
    if (!this.items.length) return;
    this.index = (this.index + delta + this.items.length) % this.items.length;
    this.mark();
    this.paintDetail();
  }

  confirm() {
    this.items[this.index]?.act();
  }

  back() {
    this.onBack?.();
  }

  private render() {
    this.list.replaceChildren();
    this.items.forEach((item, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.textContent = item.label;
      row.addEventListener("pointerenter", () => {
        this.index = index;
        this.mark();
        this.paintDetail();
      });
      row.addEventListener("click", () => {
        this.index = index;
        item.act();
      });
      this.list.append(row);
    });
    this.mark();
    this.paintDetail();
  }

  private mark() {
    [...this.list.children].forEach((child, index) => {
      child.classList.toggle("on", index === this.index);
      if (index === this.index) child.scrollIntoView({ block: "nearest" });
    });
  }

  private paintDetail() {
    const item = this.items[this.index];
    this.detail.replaceChildren();
    if (!item) return;
    const heading = document.createElement("h2");
    heading.textContent = item.label;
    const note = document.createElement("p");
    note.textContent = item.note;
    this.detail.append(heading, note);
    item.fill?.(this.detail);
  }
}
