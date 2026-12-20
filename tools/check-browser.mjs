import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { blankSkin } from "../src/editor.js";
import { zipFiles } from "./pack-fixture.mjs";
import { publicFiles, siteFiles } from "./site-files.mjs";

const pages = process.argv.includes("--pages");
const testPack = zipFiles({
  "one.json": { ...blankSkin(), name: "Test one", id: "first" },
  "two.json": { ...blankSkin(), name: "Test two", id: "second" },
});
if (pages) {
  // Jekyll parses double braces in JSX even inside Markdown code fences.
  assert.match(await readFile("_config.yml", "utf8"), /^ +- README\.md$/m);
}
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.setDefaultTimeout(4500);
const errors = [];
page.on("pageerror", (error) => {
  console.error(error);
  errors.push(error.message);
});
const imports = {
  xstate: "/node_modules/xstate/dist/xstate.esm.js",
  "@floating-ui/core": "/node_modules/@floating-ui/core/dist/floating-ui.core.browser.mjs",
  "@floating-ui/dom": "/node_modules/@floating-ui/dom/dist/floating-ui.dom.browser.mjs",
};
for (const name of ["skin", "behavior", "world", "rig", "command"])
  imports["@hkgonebad/pet/" + name] = "/src/" + name + ".js";
// Intercept every request. No page, form or AI data leaves this test.
await page.route("**/*", async (route) => {
  const { pathname, origin } = new URL(route.request().url());
  if (origin !== "http://pet.test") return route.abort();
  if (pathname === "/fixture")
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
    <link rel="stylesheet" href="/src/companion/styles.css">
    <script type="importmap">${JSON.stringify({ imports })}</script>
    <body><main></main><form><input aria-label="Name"></form><dialog>Waiting</dialog>`,
    });
  const name = pathname.slice(1);
  if (name === (pages ? "pet/" : "") + "packs/animals.zip")
    return route.fulfill({ contentType: "application/zip", body: testPack });
  if (pages && name.startsWith("pet/")) {
    const file = name.slice(4) || "index.html";
    if (!publicFiles.has(file) || file === "studio.html")
      throw Error("Unexpected request on Pages " + file);
    assert.equal(publicFiles.get(file), file, "Pages must load repo files at their original paths");
    return route.fulfill({ path: file });
  }
  const path =
    siteFiles.get(name) ??
    (/^(lib\/companion\/|node_modules\/(xstate|@floating-ui)\/|src\/companion\/styles.css$)/.test(
      name,
    )
      ? name
      : null);
  if (!path) return route.fulfill({ status: 404, body: "Unknown file" });
  const contentType = path.endsWith(".css")
    ? "text/css"
    : path.endsWith(".html")
      ? "text/html"
      : "text/javascript";
  return route.fulfill({ contentType, body: await readFile(path) });
});

try {
  if (!pages) {
    await page.goto("http://pet.test/fixture");
    await page.evaluate(async () => {
      const { createPet } = await import("/src/mount.js");
      const { makeBody } = await import("/src/bodies.js");
      const { makeSkin } = await import("/src/presets.js");
      const { createBrowserPet, createPetHostBridge } = await import(
        "/lib/companion/browser/index.js"
      );
      const check = (ok, message) => {
        if (!ok) throw new Error(message);
      };
      const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const until = async (fn, message) => {
        for (let i = 0; i < 100; i++) {
          if (fn()) return;
          await delay(20);
        }
        throw new Error(message);
      };
      const form = document.querySelector("form");
      const entries = [{ id: "profile", kind: "form", element: form }];
      const pet = createPet(document.body, { skin: makeBody("bird") });
      check(
        pet.getCapabilities().bones.some((b) => b.id === "wing-left"),
        "Missing wing",
      );
      const eye = pet.element.shadowRoot.querySelector("[data-part=eye]");
      for (let i = 0; i < 10; i++) eye.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await until(
        () => pet.getState().feelings.annoyance >= 20 && eye.getAttribute("ry") === "1",
        "Repeated taps did not change the face",
      );
      pet.hide();
      check(!pet.element.offsetWidth, "Hidden pet takes up space");
      pet.show();
      check(pet.element.offsetWidth > 0, "Simple pet failed to reappear");
      const old = pet.observe(entries);
      const off = pet.observe(entries);
      old();
      form.elements[0].focus();
      await until(() => pet.getState().suspended, "Focus did not pause pet");
      off();
      check(!pet.getState().suspended && !pet.getEnvironment().length, "Form listener leaked");
      form.elements[0].blur();
      pet.setSkin(makeBody("cheshire-cat"));
      pet.command({ action: "last-grin" });
      const words = pet.element.shadowRoot.querySelector(".pet-line");
      check(!words.hidden && words.textContent.includes("screen"), "Dialogue did not appear");
      pet.setSkin(makeSkin("moon-ninja"));
      check(words.hidden, "Dialogue leaked after skin change");
      check(pet.getAvailableActions().includes("vanish"), "Skin swap missed new action");
      pet.destroy();
      const looks = makeBody("robot");
      looks.outfits.mint = { parts: { "body-shape": { fill: "#00ffaa" } } };
      const preferences = "pet-tests";
      localStorage.setItem(
        preferences,
        JSON.stringify({ appearance: "missing", side: "left", auto: false, paused: "yes" }),
      );
      sessionStorage.setItem(preferences + ":position", JSON.stringify({ x: 240, y: 1 }));
      const actor = createPet(document.body, {
        skin: looks,
        storageKey: preferences,
        insets: () => ({ top: 50, right: 20, bottom: 24 }),
      });
      const art = actor.element.shadowRoot.querySelector(".pet-art span");
      check(
        actor.getState().position.y === 58 &&
          actor.getState().side === "left" &&
          !actor.getState().auto &&
          !actor.getState().paused,
        "Dock restore failed",
      );
      actor.hide();
      window.dispatchEvent(new Event("resize"));
      actor.show();
      check(actor.getState().position.x === 240, "A hidden resize lost the saved position");
      actor.dock("right");
      check(!actor.getState().position, "Dock failed to clear the saved position");
      const dock = actor.element.getBoundingClientRect();
      check(
        dock.right <= innerWidth - 32 && dock.bottom <= innerHeight - 36,
        "Dock ignored insets",
      );
      actor.place({ x: 240, y: 58 });
      const card = document.createElement("div");
      card.style.cssText = "width:80px;height:120px";
      document.body.append(card);
      const unwatch = actor.observe([
        { id: "card", element: card, kind: "image", reaction: "inspect" },
      ]);
      card.dispatchEvent(new PointerEvent("pointerenter"));
      check(actor.getState().action === "look", "Declared place did not react");
      unwatch();
      card.remove();
      for (const reason of ["chat", "drag", "scroll", "focus", "phase", "route"]) {
        const changed = actor.changeOutfit("mint");
        check(art.getAnimations().length === 1, "No change to interrupt");
        if (reason === "chat") actor.setBusy(true, "chat");
        if (reason === "drag") actor.drag(true);
        if (reason === "scroll") window.dispatchEvent(new Event("scroll"));
        if (reason === "focus") form.elements[0].focus();
        if (reason === "phase") actor.setPhase("talking");
        if (reason === "route") actor.cancelChange();
        check(
          !(await changed) &&
            !art.getAnimations().length &&
            actor.getState().appearance === "default",
          "Interrupted change leaked " + reason,
        );
        actor.setBusy(false, "chat");
        actor.drag(false);
        actor.setPhase("idle");
        form.elements[0].blur();
      }
      const caught = actor.changeOutfit();
      art.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      check(!(await caught) && actor.getState().action === "shy", "No catch reaction");
      actor.setReducedMotion(true);
      check(
        (await actor.changeOutfit()) && actor.getState().appearance === "mint",
        "Random look repeated",
      );
      actor.destroy();
      const restored = createPet(document.body, { skin: looks, storageKey: preferences });
      check(
        restored.getState().appearance === "mint" && restored.getState().position.y === 58,
        "Preferences did not survive remount",
      );
      restored.hide();
      window.dispatchEvent(new Event("resize"));
      restored.show();
      check(restored.getState().position.x === 240, "Resizing while hidden moved the pet");
      restored.destroy();
      const { spriteSkin } = await import("/src/editor.js");
      const sprite = spriteSkin({
        href: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        columns: 2,
        moves: { idle: 0, wink: 1 },
      });
      sprite.parts.push({
        id: "eye",
        bone: "body",
        shape: "ellipse",
        attrs: { cx: 64, cy: 50, rx: 7, ry: 6, fill: "#111111" },
      });
      sprite.expressions.wink = { parts: { eye: { ry: 1 } } };
      sprite.outfits.coat = { parts: { picture: { frame: 1 } } };
      const dressed = createPet(document.body, { skin: sprite });
      const face = dressed.element.shadowRoot;
      for (const look of ["default", "coat"]) {
        dressed.setAppearance(look, false);
        dressed.command({ expression: "wink", pose: { bones: { body: { rotate: 14 } } } });
        check(
          face.querySelector("[data-part=eye]").getAttribute("ry") === "1" &&
            face.querySelector("[data-bone=body]").getAttribute("transform").includes("rotate(14)"),
          "Outfit blocked face or body",
        );
        check(
          face
            .querySelector("[data-part=picture]")
            .getAttribute("viewBox")
            .startsWith(look === "coat" ? "128 " : "0 "),
          "Wrong coat cell",
        );
      }
      dressed.destroy();
      localStorage.removeItem(preferences);
      sessionStorage.removeItem(preferences + ":position");
      const mount = document.querySelector("main");
      const hostId = "fixture";
      const context = {
        version: 1,
        hostId,
        pageId: "test",
        revision: 1,
        phase: "ready",
        topicIds: [],
        actionIds: ["review"],
        facts: {},
        ai: "off",
      };
      let count = 0;
      const companion = createBrowserPet({
        mount,
        hostId,
        context,
        skin: makeSkin(),
        appearanceDelayMs: 40,
        preferences: { movement: "dock", tips: false, firstVisit: false },
        actions: ["review", "unlisted"].map((id) => ({
          id,
          label: id,
          handler: () => {
            count++;
          },
        })),
      });
      window.companion = companion;
      const box = mount.querySelector("[data-pet-container]");
      const visible = () => box.offsetWidth > 0;
      const events = [];
      const bridge = createPetHostBridge(companion, window, {
        onEvent: (e) => events.push(e.type),
      });
      const dialog = document.querySelector("dialog");
      dialog.showModal();
      await until(
        () => events.includes("overlay.open"),
        "Dialog did not open " + JSON.stringify(dialog.getBoundingClientRect()),
      );
      await delay(90);
      check(
        !visible(),
        "Pet appeared under dialog " + box.style.cssText + JSON.stringify(companion.getState()),
      );
      companion.setSuppressed("panel", true);
      dialog.close();
      await until(() => events.includes("overlay.close"), "Dialog did not close");
      check(!visible(), "Dialog close cleared unrelated pause");
      companion.setSuppressed("panel", false);
      await until(visible, "Pet stuck after startup dialog");
      const action = (id) => mount.querySelector('[data-action-id="' + id + '"]');
      companion.send({ type: "pet.click" });
      check(
        !count && action("host:review") && !action("host:unlisted"),
        "Host approval list ignored",
      );
      const stale = action("host:review");
      companion.setContext({ ...context, actionIds: [] });
      stale.click();
      check(!count && !action("host:review"), "Stale approval survived");
      companion.setContext({ ...context, phase: "blocked" });
      check(
        mount.textContent.includes("needs your help") && box.dataset.blocked === "true",
        "Blocked help not refreshed",
      );
      action("host:review").click();
      check(count === 1, "Approved action must run once");
      companion.setContext(context);
      check(box.dataset.blocked === "false", "Blocked pose stuck");
      companion.send({ type: "pet.click" });
      action("play").click();
      action("move:cast").click();
      check(companion.getState().action === "cast", "Play did not use skin action");
      const bird = makeBody("bird");
      bird.behavior.events["build.passed"] = "wave";
      bird.behavior.feelingChanges = { "build.passed": { trust: 8 } };
      companion.setSkin(bird);
      const initialTrust = companion.getState().feelings.trust;
      check(companion.feel("build.passed"), "Companion missed a feeling rule");
      check(companion.getState().feelings.trust === initialTrust + 8, "Trust did not change");
      check(
        companion.event("build.passed") && companion.getState().action === "wave",
        "Custom event failed",
      );
      check(companion.getState().feelings.trust === initialTrust + 16, "Task missed the rule");
      check(!companion.event("unregistered"), "Unexpected event accepted");
      check(companion.getPersonality().confidence === 80, "Companion missed personality");
      const stop = companion.observe(entries);
      await until(() => companion.getEnvironment().length === 1, "Page geometry missing");
      form.elements[0].focus();
      await until(() => !visible(), "Active form ignored");
      form.elements[0].blur();
      await until(visible, "Pet stuck after form");
      stop();
      companion.setAi({
        async askStream(_input, _signal, send) {
          send({ type: "text", text: "partial" });
          send({ type: "error" });
          return { actionIds: ["review"], sourceIds: [] };
        },
      });
      companion.setContext({ ...context, ai: "ready" });
      const ask = () => {
        companion.send({ type: "pet.click" });
        action("ask-pet").click();
        const input = mount.querySelector("input");
        input.value = "What next?";
        input.form.requestSubmit();
      };
      ask();
      await until(() => mount.textContent.includes("failed"), "Failed stream did not end");
      check(
        !action("stop-ai") && !mount.textContent.includes("partial") && count === 1,
        "Failed stream leaked",
      );
      companion.send({ type: "bubble.dismiss" });
      let aborted = false;
      companion.setAi({
        ask: (_input, signal) =>
          new Promise(() =>
            signal.addEventListener("abort", () => {
              aborted = true;
            }),
          ),
      });
      ask();
      companion.setContext({ ...context, revision: 2 });
      check(aborted && !action("stop-ai"), "Old page request still active");
      companion.send({ type: "bubble.dismiss" });
      bridge.destroy();
    });
    const anchor = page.locator("main svg[role=button]");
    await anchor.click({ button: "right" });
    await page.locator('[data-action-id="play"]').waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.companion.send({ type: "bubble.dismiss" }));
    await page.evaluate(() =>
      window.companion.setPlaces([
        {
          id: "card",
          kind: "card",
          reaction: "wave",
          rect: { x: 260, y: 420, width: 300, height: 100 },
        },
      ]),
    );
    const rect = await anchor.boundingBox();
    await page.mouse.move(rect.x + 40, rect.y + 40);
    await page.mouse.down();
    await page.mouse.move(360, 373, { steps: 5 });
    await page.waitForTimeout(160);
    await page.mouse.up();
    await page.waitForFunction(
      () =>
        window.companion.getState().action === "wave" &&
        Math.abs(window.companion.getState().position.y - 340) < 1,
    );
    await page.evaluate(() => {
      const pet = window.companion;
      pet.setPlaces([]);
      pet.hide();
      if (!pet.getState().hidden) throw Error("Companion still visible");
      pet.show();
      if (pet.getState().hidden) throw Error("Companion failed to resume");
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      const pet = window.companion;
      pet.send({ type: "task.completed", eventId: "complete" });
      if (
        !document.querySelector("[data-pet-container]").offsetWidth ||
        !pet.getState().reducedMotion
      )
        throw new Error("Reduced motion hid the pet");
      pet.destroy();
      if (document.querySelector("[data-pet-container]")) throw new Error("Mount leaked");
      if (pet.event("build.passed") || pet.feel("build.passed"))
        throw Error("Destroyed pet accepted a task");
    });
    console.log("Browser engine passed");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(pages ? "http://pet.test/pet/" : "http://pet.test/studio.html");
    assert.equal(await page.locator("#ask").isVisible(), false);
    await page.waitForSelector("#art svg", { timeout: 5000 });
    assert.equal(await page.locator("#list button").count(), 56);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.PET_SCREENSHOTS)
      await page.screenshot({ path: ".pack-check/studio-" + width + ".png" });
    await page
      .locator("#art [data-part=eye-left]")
      .dispatchEvent("pointermove", { pointerType: "mouse", clientX: 300, clientY: 300 });
    assert.equal(await page.locator("#art svg").getAttribute("data-hover-zone"), "head");
    await page.locator("#moves button[data-signature]").click();
    assert.equal(
      await page.locator("#moves button[data-signature]").getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("searchbox").fill("robot");
    assert.equal(await page.locator("#list button:visible").count(), 1);
    await page.locator("#list button:visible").click();
    await page.getByRole("slider", { name: "Confidence" }).fill("73");
    assert.equal(
      JSON.parse(await page.locator("#code").inputValue()).behavior.personality.confidence,
      73,
    );
    await page.locator("[data-tab=body]").click();
    assert(
      await page
        .locator(".joint-tools > button")
        .evaluateAll(
          (buttons) => buttons.length === 2 && buttons.every((b) => b.scrollWidth <= b.clientWidth),
        ),
    );
    assert(
      await page
        .locator("#colors input")
        .evaluateAll(
          (inputs) =>
            inputs.length > 2 &&
            inputs.every(
              (input) =>
                Math.abs(input.offsetWidth - input.offsetHeight) <= 1 &&
                getComputedStyle(input).marginTop === "0px",
            ),
        ),
    );
    if (process.env.PET_SCREENSHOTS) {
      await page.locator("#colors").scrollIntoViewIfNeeded();
      await page.screenshot({ path: ".pack-check/body-" + width + ".png" });
    }
    await page.locator("#joint-name").fill("fin");
    await page.locator("#add").click();
    assert.equal(await page.locator("#joint").inputValue(), "fin");
    await page.locator("#remove").click();
    assert(!(await page.locator("#joint").innerText()).includes("Fin"));
    await page.locator("[data-tab=motion]").click();
    assert.equal(await page.locator("#draft-line").isVisible(), false);
    assert.equal(await page.locator("#voice-picker").isVisible(), false);
    assert.equal(await page.locator("#clip").inputValue(), "truck-mode");
    await page.locator("#clip").selectOption("wave");
    await page.locator("#moving").selectOption("head");
    await page.locator("#angle").fill("14");
    await page.locator("#angle").press("Tab");
    assert.equal(
      JSON.parse(await page.locator("#code").inputValue()).actions.wave.frames[1].pose.bones.head
        .rotate,
      14,
    );
    const current = async () => JSON.parse(await page.locator("#code").inputValue());
    await page.locator("#move-name").fill("Quick nod");
    await page.locator("#create").click();
    assert.equal(await page.locator("#clip").inputValue(), "quick-nod");
    await page.locator("#angle").fill("-16");
    await page.locator("#angle").press("Tab");
    await page.locator("#duration").fill("950");
    await page.locator("#duration").press("Tab");
    await page.locator("#time").evaluate((el) => {
      el.value = "25";
      el.dispatchEvent(new Event("input"));
    });
    await page.locator("#insert").click();
    assert.equal((await current()).actions["quick-nod"].frames[1].pose.bones.head.rotate, -8);
    await page.locator("#delete-frame").click();
    assert.equal((await current()).actions["quick-nod"].frames.length, 3);
    await page.locator("#line").fill("Hello <b>viewer</b>");
    await page.locator("#line").press("Tab");
    await page.locator("#frame").selectOption("1");
    await page.locator("#moving").selectOption("arm-right");
    await page.locator("#effect").selectOption("bolt");
    await page.locator("#add-effect").click();
    assert.equal(await page.locator("#part").inputValue(), "bolt");
    assert.equal((await current()).bones.at(-1).parent, "arm-right");
    await page.locator("#part").selectOption("cab");
    await page.locator("#opacity").fill("75");
    await page.locator("#smooth").check();
    assert.equal((await current()).actions["quick-nod"].smooth, true);
    assert.equal((await current()).actions["quick-nod"].frames[1].pose.parts.cab.opacity, 0.75);
    await page.locator("#signature").click();
    const changed = await current();
    assert.equal(changed.nature.signature, "quick-nod");
    assert.equal(changed.behavior.events["task.done"], "quick-nod");
    assert.equal(changed.behavior.actions["quick-nod"].durationMs, 950);
    await page.locator("#play").click();
    assert.equal(await page.locator("#line-view").textContent(), "Hello <b>viewer</b>");
    assert.equal(await page.locator("#line-view b").count(), 0);
    assert.equal(
      await page.locator("#moves button[data-signature]").getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#stop").click();
    if (process.env.PET_SCREENSHOTS) {
      if (width < 600) await page.locator("#motion").scrollIntoViewIfNeeded();
      await page.screenshot({ path: ".pack-check/motion-" + width + ".png" });
    }
    await page.locator("#move-name").fill("Copy nod");
    await page.locator("#duplicate").click();
    assert.deepEqual((await current()).actions["copy-nod"], changed.actions["quick-nod"]);
    await page.locator("#undo").click();
    assert(!(await current()).actions["copy-nod"]);
    await page.locator("[data-tab=json]").click();
    await page.locator("#code").fill("{}");
    await page.locator("#apply").click();
    assert.equal(await page.locator("#status").getAttribute("data-error"), "true");
    await page.locator("#revert").click();
    const download = page.waitForEvent("download");
    await page.locator("#export").click();
    const file = await download;
    assert.equal(file.suggestedFilename(), "robot.json");
    const bytes = await readFile(await file.path());
    assert.equal(JSON.parse(bytes).nature.signature, "quick-nod");
    await page.locator("#file").setInputFiles({
      name: "dot.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="#ff0000"/></svg>',
      ),
    });
    await page.locator("#name").getByText("dot", { exact: true }).waitFor({ timeout: 3000 });
    await page
      .locator("#file")
      .setInputFiles({ name: "robot.json", mimeType: "application/json", buffer: bytes });
    await page.locator("#moves [data-signature][value=quick-nod]").waitFor();
    assert.equal((await current()).actions["quick-nod"].duration, 950);
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d"),
        pixels = ctx.createImageData(512, 512);
      const bytes = new Uint8Array(pixels.data.buffer);
      for (let i = 0; i < bytes.length; i += 65536)
        crypto.getRandomValues(bytes.subarray(i, i + 65536));
      ctx.putImageData(pixels, 0, 0);
      const file = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const files = new DataTransfer();
      files.items.add(new File([file], "high-detail.png", { type: "image/png" }));
      const input = document.querySelector("#file");
      input.files = files.files;
      input.dispatchEvent(new Event("change"));
    });
    await page.locator("#name").getByText("high-detail", { exact: true }).waitFor();
    const photo = await current();
    assert(photo.width < 512 && photo.parts[0].attrs.href.length <= 900000);
    await page.locator("#import").click();
    if (process.env.PET_SCREENSHOTS)
      await page.screenshot({ path: ".pack-check/import-" + width + ".png" });
    await page
      .locator("#file")
      .setInputFiles({ name: "pets.zip", mimeType: "application/zip", buffer: testPack });
    await page.locator("#name").getByText("Test one", { exact: true }).waitFor();
    assert.equal(await page.locator("#list button").count(), 2);
    await page.locator("#list button").last().click();
    assert.equal((await current()).id, "second");
    assert(await page.locator("#share").isHidden());
    const starters = page.getByRole("radio", { name: /Starters/ });
    const fan = page.getByRole("radio", { name: /Fan gallery/ });
    await starters.check();
    assert.equal(await page.locator("#list button").count(), 56);
    await page.getByRole("radio", { name: /pets \(2\)/ }).check();
    assert.equal((await current()).id, "first");
    await page.locator("#list button").last().click();
    await page.locator("#import").click();
    await page.locator("#file").setInputFiles({
      name: "broken.zip",
      mimeType: "application/zip",
      buffer: Buffer.from("bad"),
    });
    await page.locator("#import-error").waitFor();
    assert.equal((await current()).id, "second");
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 96;
      canvas.getContext("2d").fillRect(0, 0, 32, 48);
      return canvas.toDataURL().split(",")[1];
    });
    await page.locator("#sheet").setInputFiles({
      name: "poses.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    await page.locator("#cell").waitFor();
    const sprite = await current();
    assert.deepEqual([sprite.width, sprite.height, sprite.actions.idle.frames.length], [32, 48, 9]);
    await page.locator("#cell").fill("6");
    await page.locator("#cell").press("Tab");
    assert.equal((await current()).actions.idle.frames[1].pose.parts.picture.frame, 6);
    await page.goto("about:blank");
    await page.goto(
      (pages ? "http://pet.test/pet/" : "http://pet.test/studio.html") + "#pack=animals&pet=second",
    );
    await page.locator("#name").getByText("Test two", { exact: true }).waitFor();
    assert.equal((await current()).id, "second");
    assert.equal(await page.locator("#share").textContent(), "Copy pack link");
    await page.evaluate(() => {
      location.hash = "pack=animals&pet=first";
    });
    await page.locator("#name").getByText("Test one", { exact: true }).waitFor();
    // Load the shared link from scratch so the Studio reads the hash at startup.
    await page.goto("about:blank");
    await page.goto(
      (pages ? "http://pet.test/pet/" : "http://pet.test/studio.html") + "#pet=cheshire-cat",
    );
    await page.locator("#name").getByText("Cheshire Cat", { exact: true }).waitFor();
    assert.equal(await page.getByRole("radio").count(), 2);
    const packPath = "**/packs/pet-moves-102.zip";
    const pending = Promise.withResolvers();
    await page.route(packPath, (route) => pending.resolve(route), { times: 1 });
    await fan.check();
    await page.locator("#list[aria-busy]").waitFor();
    const delayed = await pending.promise;
    assert.equal(await page.locator("#list").getAttribute("aria-busy"), "true");
    await starters.check();
    await delayed.fulfill({ contentType: "application/zip", body: testPack });
    assert.equal(await page.locator("#list").getAttribute("aria-busy"), null);
    assert.equal((await current()).id, "cheshire-cat");
    await page.route(packPath, (route) => route.fulfill({ status: 404 }), { times: 1 });
    await starters.press("ArrowRight");
    await page.locator("#status[data-error=true]").waitFor();
    assert(await starters.isChecked());
    assert.equal((await current()).id, "cheshire-cat");
    assert.equal(await page.locator("#list button").count(), 56);
    await starters.press("ArrowRight");
    await page.locator('#list button[value="ref-zoro"]').waitFor({ state: "attached" });
    assert.equal(await page.locator("#list button").count(), 102);
    assert(await fan.isChecked());
    assert(await fan.evaluate((input) => document.activeElement === input));
    assert.equal(await page.locator('#list button[tabindex="0"]').count(), 1);
    const first = page.locator("#list button").first();
    await first.press("ArrowRight");
    assert(
      await page
        .locator("#list button")
        .nth(1)
        .evaluate((button) => button === document.activeElement),
    );
    assert.equal((await current()).id, await first.getAttribute("value"));
    await page.locator("#undo").click();
    assert(await starters.isChecked());
    assert.equal(await page.locator("#list button").count(), 56);
    assert.equal(
      await page.locator("#list [aria-pressed=true]").getAttribute("value"),
      "cheshire-cat",
    );
    await fan.check();
    await page.locator('#list button[value="ref-zoro"]').waitFor({ state: "attached" });
    await page.locator("#next").click();
    assert.equal(
      (await current()).id,
      await page.locator("#list button").nth(1).getAttribute("value"),
    );
    await page.locator("#prev").click();
    assert.equal(
      (await current()).id,
      await page.locator("#list button").first().getAttribute("value"),
    );
    await page.locator("#search").fill("zzzzzzz");
    assert(await page.locator("#next").isDisabled());
    await page.locator("#search").fill("zoro");
    await page.locator('#list button[value="ref-zoro"]').click();
    await page.locator("#search").clear();
    assert(
      await page.locator("#list").evaluate((list) => {
        const area = list.getBoundingClientRect();
        const pet = list.querySelector('[aria-pressed="true"]').getBoundingClientRect();
        return (
          pet.left >= area.left &&
          pet.right <= area.right &&
          pet.top >= area.top &&
          pet.bottom <= area.bottom
        );
      }),
      "Clearing search should keep the selected pet in view",
    );
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.locator("#feelings meter").count(), 5);
    if (process.env.PET_SCREENSHOTS)
      await page.screenshot({ path: ".pack-check/fan-" + width + ".png" });
    await page.locator("#moves [data-signature]").click();
    assert.match(await page.locator("#status").innerText(), /Playing/);
    await page.goto(pages ? "http://pet.test/pet/closet.html" : "http://pet.test/closet.html");
    await page.locator("#moves button").first().waitFor();
    const art = page.locator(".pet-art");
    const coat = page.locator("#coats button[value=mint]");
    await page.locator("form button.primary").click();
    await page.waitForFunction(() => {
      const root = document
        .querySelector("[data-pet]")
        .shadowRoot.querySelector('[data-bone="root"]');
      return Number(root.getAttribute("transform").match(/rotate\(([^)]+)/)[1]) > 45;
    });
    await page.locator("#again").click();
    assert.match(await page.locator("#result").innerText(), /Playing again/);
    await page.locator("#request").fill("roll up sales");
    await page.locator("form button.primary").click();
    assert.match(await page.locator("#result").innerText(), /No move matched/);
    await coat.click();
    await page.locator(".pet-menu-trigger").click();
    await page.getByRole("menuitem", { name: "Close menu" }).click();
    assert.equal(await coat.getAttribute("aria-pressed"), "false");
    await coat.click();
    await page.locator("#coats button[value=mint][aria-pressed=true]").waitFor();
    await page.waitForFunction(
      () =>
        document
          .querySelector("[data-pet]")
          .shadowRoot.querySelector(".pet-art span")
          .getAnimations().length === 0,
    );
    assert.equal(await art.locator('[data-part="body-shape"]').getAttribute("fill"), "#71cfab");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.PET_SCREENSHOTS)
      await page.screenshot({ path: ".pack-check/closet-" + width + ".png" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#coats button[value=berry]").click();
    assert.equal(await art.locator('[data-part="body-shape"]').getAttribute("fill"), "#cf6989");
    await art.press("Shift+F10");
    assert(await page.getByRole("menuitem", { name: "Roll", exact: true }).isDisabled());
    await page.getByRole("menuitem", { name: "Hide Tick" }).click();
    await page.locator("#restore").click();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => localStorage.removeItem("pet-demo"));
    console.log("Studio passed at " + width + "px");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
