const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const source = readFileSync(join(__dirname, '../l10n/cards.js'), 'utf8');

function carousel(dir, total = 4) {
  const window = {innerWidth: 1866, YMCardFigures: {}};
  const context = {window, document: {dir}};
  runInNewContext(source, context);
  const gsap = {set: Object.assign, killTweensOf() {}};
  const track = {scrollLeft: 0, querySelectorAll: () => []};
  const slider = {
    settings: {total, current: 1, slideWidth: 622},
    controls: {}, track, isMobile: false, isAnimating: true,
    off() {}, on() {}, ymFigureMount() {},
    buildClones() { this.settings.virtual = total * 3; }
  };
  return {
    slider,
    resize(width) {
      window.innerWidth = width;
      slider.settings.slideWidth = width <= 749 ? 320 : width / 3;
      context.ymResizeCards(slider, gsap);
    }
  };
}

for (const [dir, sign] of [['rtl', 1], ['ltr', -1]]) {
  test(`${dir}: keep the current card visible when switching between arrows and native scrolling`, () => {
    const {slider, resize} = carousel(dir);
    resize(1866);
    assert.equal(slider.track.x, sign * 5 * 622);
    assert.equal(slider.isAnimating, false);
    resize(1200);
    assert.equal(slider.track.x, sign * 5 * 400);
    resize(390);
    assert.equal(slider.track.x, 0);
    assert.equal(slider.track.scrollLeft, -sign * 320);
    assert.equal(slider.settings.virtual, 4);
    slider.track.scrollLeft = -sign * 350;
    resize(420);
    assert.equal(slider.track.scrollLeft, -sign * 350);
    resize(750);
    assert.equal(slider.track.scrollLeft, 0);
    assert.equal(slider.track.x, sign * 5 * 250);
    assert.equal(slider.settings.virtual, 12);
    assert.equal(slider.controls.autoAlpha, 1);
  });
}

test('three cards stay in place without desktop clones or arrows', () => {
  const {slider, resize} = carousel('rtl', 3);
  resize(1866);
  assert.equal(slider.track.x, undefined);
  assert.equal(slider.controls.autoAlpha, 0);
});
