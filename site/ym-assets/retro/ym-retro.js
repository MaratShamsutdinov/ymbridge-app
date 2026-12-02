/* YM Bridge retro illustrations — site-owned motion, based on the supplied kit.
 *
 * Inline each SVG, load this file, then call YMRetro.mountAll().
 * const art = YMRetro.mount(svg, { paused: false });
 * art.pause(); art.play(); art.setTime(3); art.destroy();
 *
 * Reels and controls default to quarter speed (a 48-second real-time cycle).
 * By default every animation frame is drawn at the display's refresh rate;
 * an explicit fps option can limit updates for separate callers.
 * setTime(seconds) seeks animation time deterministically and pauses. Hotkeys
 * retain absolute time so each 12-second bag has a new shuffled press order.
 * Unmarked figures respect reduced motion; marked site cards opt in on hover.
 * Paused, hidden and offscreen figures do not advance their individual clocks.
 * destroy() restores every original transform and removes the final shared
 * observer/listener when no figures remain. There is no automatic DOM scan.
 */
(function (global) {
  "use strict";

  var DURATION = 12;
  var TAU = Math.PI * 2;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var TYPES = ["reels", "carousel", "controls", "favorites", "hotkeys"];
  var instances = new Set();
  var mounted = new WeakMap();
  var frame = null;
  var observer = null;
  var media = null;
  var listening = false;
  var doc = global.document;
  var requestFrame = global.requestAnimationFrame
    ? global.requestAnimationFrame.bind(global)
    : function (callback) {
        return global.setTimeout(function () { callback(Date.now()); }, 1000 / 60);
      };
  var cancelFrame = global.cancelAnimationFrame
    ? global.cancelAnimationFrame.bind(global)
    : global.clearTimeout.bind(global);

  function wrap(seconds) {
    return ((seconds % DURATION) + DURATION) % DURATION;
  }

  function n(value) {
    var rounded = Math.round(value * 1000000) / 1000000;
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }

  function reducedMotion(instance) {
    return Boolean(media && media.matches && instance.svg.getAttribute("data-ym-motion") !== "animate");
  }

  function active(instance) {
    return !instance.destroyed && !instance.paused && instance.visible &&
      instance.speed !== 0 && !doc.hidden && !reducedMotion(instance);
  }

  function syncScheduler() {
    var needed = false;
    instances.forEach(function (instance) {
      if (active(instance)) needed = true;
    });
    if (needed && frame === null) frame = requestFrame(tick);
    if (!needed && frame !== null) {
      cancelFrame(frame);
      frame = null;
    }
  }

  function tick(now) {
    frame = null;
    instances.forEach(function (instance) {
      if (!active(instance)) {
        instance.lastTick = null;
        return;
      }
      if (instance.lastTick !== null) {
        instance.time += Math.max(0, now - instance.lastTick) * instance.speed / 1000;
        if (instance.type !== "hotkeys") instance.time = wrap(instance.time);
      }
      instance.lastTick = now;
      if (instance.fps === null || instance.lastDraw === null || now - instance.lastDraw >= 1000 / instance.fps - 0.1) {
        render(instance, instance.time);
        instance.lastDraw = now;
      }
    });
    syncScheduler();
  }

  function resetClocks() {
    instances.forEach(function (instance) {
      instance.lastTick = null;
      instance.lastDraw = null;
      render(instance, reducedMotion(instance) ? 0 : instance.time);
    });
    syncScheduler();
  }

  function startInfrastructure() {
    if (listening) return;
    listening = true;
    doc.addEventListener("visibilitychange", resetClocks);
    if (global.matchMedia) {
      media = global.matchMedia("(max-width: -1px)");
      if (media.addEventListener) media.addEventListener("change", resetClocks);
      else if (media.addListener) media.addListener(resetClocks);
    }
    if (global.IntersectionObserver) {
      observer = new global.IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var instance = mounted.get(entry.target);
          if (!instance || instance.destroyed) return;
          instance.visible = entry.isIntersecting;
          instance.lastTick = null;
          instance.lastDraw = null;
        });
        syncScheduler();
      }, { threshold: 0 });
    }
  }

  function stopInfrastructure() {
    if (instances.size || !listening) return;
    if (frame !== null) cancelFrame(frame);
    frame = null;
    if (observer) observer.disconnect();
    observer = null;
    doc.removeEventListener("visibilitychange", resetClocks);
    if (media) {
      if (media.removeEventListener) media.removeEventListener("change", resetClocks);
      else if (media.removeListener) media.removeListener(resetClocks);
    }
    media = null;
    listening = false;
  }

  function getOrigin(element) {
    var raw = element.getAttribute("data-origin");
    if (raw) {
      var values = raw.trim().split(/[\s,]+/).map(Number);
      if (values.length === 2 && values.every(Number.isFinite)) return values;
    }
    // Explicit data-origin is preferred. This fallback supports simple new parts.
    try {
      var bounds = element.getBBox();
      return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
    } catch (error) {
      return [0, 0];
    }
  }

  function canonicalName(name) {
    if (name === "left-reel" || name === "left") return "reel-left";
    if (name === "right-reel" || name === "right") return "reel-right";
    return name;
  }

  function validPart(type, name) {
    if (type === "reels") return name === "reel-left" || name === "reel-right";
    if (type === "carousel") return name === "magazine" || name === "selected-disc";
    if (type === "controls") return name === "pointer" || name === "volume-grip";
    if (type === "favorites") return name === "heart" || name === "record";
    return type === "hotkeys" && /^key-(?:[0-9]|10)$/.test(name);
  }

  function rotate(angle, origin) {
    return "rotate(" + n(angle) + " " + n(origin[0]) + " " + n(origin[1]) + ")";
  }

  function scale(amount, origin) {
    return "translate(" + n(origin[0]) + " " + n(origin[1]) + ") scale(" + n(amount) +
      ") translate(" + n(-origin[0]) + " " + n(-origin[1]) + ")";
  }

  // Randomize once per cycle, never once per frame. A seed makes any seek and
  // pause/resume reproduce the same press without flicker or lost progress.
  function randomFor(seed, cycle) {
    var state = (seed ^ Math.imul(cycle + 1, 0x9e3779b9)) >>> 0;
    if (!state) state = 0x6d2b79f5;
    return function () {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  }

  function shuffledKeys(random) {
    var keys = Array.from({ length: 11 }, function (_, index) { return index; });
    for (var i = keys.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var held = keys[i]; keys[i] = keys[j]; keys[j] = held;
    }
    return keys;
  }

  function keySchedule(instance, seconds) {
    var cycle = Math.floor(seconds / DURATION);
    if (instance.keySchedule && instance.keySchedule.cycle === cycle) return instance.keySchedule.slots;
    var random = randomFor(instance.seed, cycle);
    var keys = shuffledKeys(random);
    var previousLast = shuffledKeys(randomFor(instance.seed, cycle - 1))[10];
    if (keys[0] === previousLast) {
      var held = keys[0]; keys[0] = keys[1]; keys[1] = held;
    }
    var lengths = keys.map(function () { return 0.75 + random() * 0.6; });
    var sum = lengths.reduce(function (a, b) { return a + b; }, 0);
    var cursor = 0, slots = [];
    keys.forEach(function (key, index) {
      var duration = lengths[index] * DURATION / sum;
      slots[key] = { start: cursor, duration: duration * 0.9 };
      cursor += duration;
    });
    instance.keySchedule = { cycle: cycle, slots: slots };
    return slots;
  }

  function softPress(local) {
    if (local < 0 || local >= 1) return 0;
    // Zero velocity and acceleration at rest and at full depression. Release
    // is a little longer than the descent, with no snap back to full size.
    var progress = local < 0.45 ? local / 0.45 : (1 - local) / 0.55;
    return progress * progress * progress * (10 + progress * (-15 + 6 * progress));
  }

  function render(instance, seconds) {
    var time = wrap(seconds);
    var phase = TAU * time / DURATION;
    var sine = Math.sin(phase);
    var keys = instance.type === "hotkeys" ? keySchedule(instance, seconds) : null;
    instance.parts.forEach(function (part) {
      var motion = "";
      switch (part.name) {
        case "reel-left":
          motion = rotate(-360 * time / DURATION, part.origin);
          break;
        case "reel-right":
          motion = rotate(-360 * time / DURATION, part.origin);
          break;
        case "magazine":
          motion = rotate(4 * sine, part.origin);
          break;
        case "selected-disc":
          motion = rotate(360 * time / DURATION, part.origin);
          break;
        case "pointer":
          motion = rotate(45 * sine, part.origin);
          break;
        case "volume-grip":
          motion = "translate(0 " + n(50 * sine) + ")";
          break;
        case "heart":
          motion = scale(1 + 0.07 * sine * sine, part.origin);
          break;
        case "record":
          motion = rotate(360 * time / DURATION, part.origin);
          break;
        default:
          var keyIndex = Number(part.name.slice(4));
          var slot = keys[keyIndex];
          var local = (time - slot.start) / slot.duration;
          motion = scale(1 - 0.04 * softPress(local), part.origin);
      }
      // Motion is in the SVG group's parent coordinate system. The supplied
      // artwork places animated groups directly in viewBox coordinates.
      part.element.setAttribute("transform", motion + (part.original ? " " + part.original : ""));
    });
  }

  function mount(svg, options) {
    if (!svg || svg.namespaceURI !== SVG_NS || svg.localName !== "svg") {
      throw new TypeError("YMRetro.mount expects an inline <svg> element.");
    }
    if (mounted.has(svg)) return mounted.get(svg).controller;
    var type = svg.getAttribute("data-ym-retro");
    if (TYPES.indexOf(type) === -1) {
      throw new TypeError("Set data-ym-retro to reels, carousel, controls, favorites, or hotkeys.");
    }
    options = options || {};
    var defaultSpeed = type === "reels" || type === "controls" ? 0.25 : 1;
    var speed = options.speed === undefined ? defaultSpeed : Number(options.speed);
    var fps = options.fps === undefined ? null : Number(options.fps);
    if (!Number.isFinite(speed) || speed < 0) {
      throw new RangeError("YMRetro speed must be a finite, nonnegative number.");
    }
    if (fps !== null && (!Number.isFinite(fps) || fps <= 0 || fps > 120)) {
      throw new RangeError("YMRetro fps must be greater than zero and at most 120.");
    }
    var parts = [];
    svg.querySelectorAll("[data-part]").forEach(function (element) {
      var name = canonicalName(element.getAttribute("data-part"));
      if (!validPart(type, name)) return;
      parts.push({
        element: element,
        name: name,
        origin: getOrigin(element),
        original: element.getAttribute("transform")
      });
    });
    startInfrastructure();
    var instance = {
      svg: svg, type: type, parts: parts, speed: speed, fps: fps,
      seed: Math.floor(Math.random() * 4294967296), keySchedule: null,
      paused: Boolean(options.paused), visible: !observer, destroyed: false,
      time: 0, lastTick: null, lastDraw: null, controller: null
    };
    var controller = {
      svg: svg,
      duration: DURATION,
      get time() { return instance.time; },
      get paused() { return instance.paused; },
      get destroyed() { return instance.destroyed; },
      play: function () {
        if (instance.destroyed || !instance.paused) return controller;
        instance.paused = false;
        instance.lastTick = null;
        instance.lastDraw = null;
        syncScheduler();
        return controller;
      },
      pause: function () {
        if (instance.destroyed) return controller;
        instance.paused = true;
        instance.lastTick = null;
        instance.lastDraw = null;
        render(instance, reducedMotion(instance) ? 0 : instance.time);
        syncScheduler();
        return controller;
      },
      setTime: function (seconds) {
        if (instance.destroyed) return controller;
        if (!Number.isFinite(seconds)) throw new TypeError("YMRetro setTime expects finite seconds.");
        instance.time = type === "hotkeys" ? seconds : wrap(seconds);
        instance.paused = true;
        instance.lastTick = null;
        instance.lastDraw = null;
        render(instance, reducedMotion(instance) ? 0 : instance.time);
        syncScheduler();
        return controller;
      },
      destroy: function () {
        if (instance.destroyed) return;
        instance.destroyed = true;
        if (observer) observer.unobserve(svg);
        parts.forEach(function (part) {
          if (part.original === null) part.element.removeAttribute("transform");
          else part.element.setAttribute("transform", part.original);
        });
        instances.delete(instance);
        mounted.delete(svg);
        syncScheduler();
        stopInfrastructure();
      }
    };
    instance.controller = controller;
    instances.add(instance);
    mounted.set(svg, instance);
    render(instance, 0);
    if (observer) observer.observe(svg);
    syncScheduler();
    return controller;
  }

  function mountAll(root, options) {
    root = root || doc;
    var figures = [];
    if (root.matches && root.matches("svg[data-ym-retro]")) figures.push(root);
    root.querySelectorAll("svg[data-ym-retro]").forEach(function (svg) { figures.push(svg); });
    return figures.map(function (svg) { return mount(svg, options); });
  }

  global.YMRetro = Object.freeze({ duration: DURATION, mount: mount, mountAll: mountAll });
}(typeof window !== "undefined" ? window : globalThis));
