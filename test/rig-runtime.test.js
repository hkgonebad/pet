import assert from "node:assert/strict";
import test from "node:test";
import { createPetState } from "../src/behavior.js";
import { makeSkin } from "../src/presets.js";
import { mountRig } from "../src/rig.js";

test("a mounted rig follows controller commands and skips unchanged attributes", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let frame;
  let writes = 0;
  const view = Object.assign(new EventTarget(), {
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    requestAnimationFrame(callback) {
      frame = callback;
      return 1;
    },
    cancelAnimationFrame() {
      frame = undefined;
    },
  });
  class Element {
    constructor(doc, tag) {
      this.ownerDocument = doc;
      this.tagName = tag;
      this.dataset = {};
      this.style = {};
      this.nodes = [];
      this.attrs = new Map();
    }
    get attributes() {
      return [...this.attrs.keys()].map((name) => ({ name }));
    }
    setAttribute(name, value) {
      writes++;
      this.attrs.set(name, value);
    }
    getAttribute(name) {
      return this.attrs.get(name);
    }
    removeAttribute(name) {
      this.attrs.delete(name);
    }
    append(node) {
      this.nodes.push(node);
      node.parent = this;
    }
    remove() {
      this.parent.nodes = this.parent.nodes.filter((node) => node !== this);
    }
  }
  const doc = Object.assign(new EventTarget(), {
    defaultView: view,
    createElementNS: (_, tag) => new Element(doc, tag),
  });
  const target = new Element(doc, "div");
  const skin = makeSkin();
  skin.actions.dance.repeat = true;
  const pet = createPetState(["default"], { idleAfterMs: 0 });
  t.after(() => pet.stop());
  pet.start();
  const rig = mountRig(target, skin, { pet });
  const bone = (node, id) =>
    node.dataset.bone === id ? node : node.nodes.map((child) => bone(child, id)).find(Boolean);
  const arm = bone(rig.element, "right-arm");
  rig.command({ action: "dance" });
  frame(performance.now() + 400);
  const dancing = arm.getAttribute("transform");
  assert.equal(pet.getSnapshot().action, "dance");
  pet.act("wave");
  frame(performance.now() + 400);
  assert.equal(pet.getSnapshot().action, "wave");
  assert.notEqual(arm.getAttribute("transform"), dancing);
  const version = pet.getSnapshot().actionVersion;
  pet.act("wave");
  assert.equal(pet.getSnapshot().actionVersion, version + 1);
  const now = performance.now() + 400;
  frame(now);
  writes = 0;
  frame(now);
  assert.equal(writes, 0);
  rig.destroy();
  assert.equal(target.nodes.length, 0);
  assert.equal(frame, undefined);
});
