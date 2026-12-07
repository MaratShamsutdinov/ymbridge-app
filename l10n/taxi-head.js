function ymMenuLabels() {
  return ymLabels[document.documentElement.lang] || ymLabels.en;
}

function ymSplitText(element, options) {
  if (document.documentElement.dir !== 'rtl' || !/chars|words/.test(options.type)) {
    return new Jf(element, options);
  }
  // Keep each bidirectional line intact so the browser can lay out Hebrew
  // alongside Latin names, punctuation, and numbers. Animate the line as one
  // unit, including in the rotating title that drives its timeline via chars.
  const split = new Jf(element, {type: 'lines', linesClass: options.linesClass});
  const animatedUnits = options.type.includes('chars') ? split.chars : split.words;
  animatedUnits.push(...split.lines.splice(0));
  return split;
}

function ymSyncPageHead(nextPage) {
  const selector = [
    'link[rel="canonical"]',
    'link[rel="alternate"][hreflang]',
    'meta[name="description"]',
    'meta[name="robots"]',
    'meta[name="ym-page"]',
    'meta[property^="og:"]',
    'meta[property^="twitter:"]',
    'meta[name^="twitter:"]',
  ].join(',');
  for (const tag of document.head.querySelectorAll(selector)) tag.remove();
  for (const tag of nextPage.head.querySelectorAll(selector)) {
    document.head.append(document.importNode(tag, true));
  }
  document.dispatchEvent(new Event('ym:pageview'));
}
