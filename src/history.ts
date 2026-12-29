import type { Doc } from './model';

export class History {
  #past: Doc[] = [];
  #future: Doc[] = [];
  #present: Doc;
  readonly #limit: number;

  constructor(doc: Doc, limit = 50) {
    this.#present = doc;
    this.#limit = limit;
  }

  get present() {
    return this.#present;
  }
  get canUndo() {
    return this.#past.length > 0;
  }
  get canRedo() {
    return this.#future.length > 0;
  }

  commit(doc: Doc) {
    this.#past.push(this.#present);
    if (this.#past.length > this.#limit) this.#past.shift();
    this.#future = [];
    this.#present = doc;
  }

  undo() {
    const doc = this.#past.pop();
    if (!doc) return;
    this.#future.push(this.#present);
    this.#present = doc;
  }

  redo() {
    const doc = this.#future.pop();
    if (!doc) return;
    this.#past.push(this.#present);
    this.#present = doc;
  }
}
