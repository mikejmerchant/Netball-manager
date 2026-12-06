/* The screen-size detection in src/device.js: which kind of device a window is. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDevice, cols, pick, setDevice } from '../src/device.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const touch = { coarse: true, hover: false };

test('phones are mobile, upright or on their side', () => {
  assert.equal(detectDevice({ width: 390, height: 844, ...touch, ua: IPHONE }), 'mobile');
  assert.equal(detectDevice({ width: 844, height: 390, ...touch, ua: IPHONE }), 'mobile');
  assert.equal(detectDevice({ width: 360, height: 740, ...touch }), 'mobile');
});

test('tablets are tablet, upright or on their side, up to an iPad Pro', () => {
  assert.equal(detectDevice({ width: 810, height: 1080, ...touch, ua: IPAD }), 'tablet');
  assert.equal(detectDevice({ width: 1080, height: 810, ...touch, ua: IPAD }), 'tablet');
  assert.equal(detectDevice({ width: 1366, height: 1024, ...touch, ua: IPAD }), 'tablet');
});

test('a desktop window is desktop, and by its width when made narrow', () => {
  assert.equal(detectDevice({ width: 1280, height: 900 }), 'desktop');
  assert.equal(detectDevice({ width: 1100, height: 900 }), 'desktop');
  assert.equal(detectDevice({ width: 800, height: 900 }), 'tablet');
  assert.equal(detectDevice({ width: 500, height: 900 }), 'mobile');
  assert.equal(detectDevice(), 'desktop');
});

test('a touch laptop with a mouse stays desktop', () => {
  assert.equal(detectDevice({ width: 1280, height: 800, coarse: true, hover: true }), 'desktop');
});

test('cols and pick leave desktop exactly as given', () => {
  const two = 'minmax(280px, 1fr) minmax(260px, 1fr)';
  setDevice('desktop');
  assert.equal(cols(two), two);
  assert.equal(pick({ desktop: 14, mobile: 10 }), 14);
  setDevice('tablet');
  assert.equal(cols(two), two);
  assert.equal(cols(two, { tablet: '1fr 1fr' }), '1fr 1fr');
  assert.equal(pick({ desktop: 14, mobile: 10 }), 14);
  setDevice('mobile');
  assert.equal(cols(two), 'minmax(0, 1fr)');
  assert.equal(pick({ desktop: 14, mobile: 10 }), 10);
  assert.equal(pick({ desktop: 14, tablet: 12 }), 12);
  setDevice('desktop');
});
