import { createPet } from "./mount.js";

export function definePetElement(name = "web-pet") {
  const existing = customElements.get(name);
  if (existing) return existing;
  class WebPet extends HTMLElement {
    #skin;
    #pet;

    get pet() {
      return this.#pet;
    }
    get skin() {
      return this.#skin;
    }
    set skin(value) {
      this.#pet?.setSkin(value);
      this.#skin = value;
    }
    connectedCallback() {
      if (this.#pet) return;
      if (Object.hasOwn(this, "skin")) {
        const skin = this.skin;
        delete this.skin;
        this.skin = skin;
      }
      this.#pet = createPet(this, {
        skin: this.#skin,
        side: this.getAttribute("side") === "left" ? "left" : "right",
      });
      this.dispatchEvent(new CustomEvent("petready", { detail: this.#pet }));
    }
    disconnectedCallback() {
      this.#pet?.destroy();
      this.#pet = undefined;
    }
  }
  customElements.define(name, WebPet);
  return WebPet;
}
