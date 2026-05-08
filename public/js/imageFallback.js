'use strict';

/**
 * imageFallback.js
 *
 * Delegated error handler for <img data-fallback> elements.
 * Replaces inline onerror handlers that are blocked by CSP script-src-attr 'none'.
 * When an image fails to load, hides it and shows the next sibling placeholder.
 */
document.addEventListener('error', function (e) {
  if (e.target.tagName === 'IMG' && e.target.hasAttribute('data-fallback')) {
    e.target.style.display = 'none';
    if (e.target.nextElementSibling) {
      e.target.nextElementSibling.style.display = 'flex';
    }
  }
}, true); // capture phase — catches error before it bubbles
