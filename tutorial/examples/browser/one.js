// The top level of a classic script is shared with every other script of the page.
var counter = 1;
function say(text, kind) {
  const line = document.createElement('span');
  line.textContent = text + '\n';
  if (kind) line.className = kind;
  document.getElementById('log').append(line);
}

// An IIFE: a function that is defined and called at once, only to have a scope of its own.
(() => {
  const secret = 42;                    // like a static at file scope
  window.counterAPI = { peek: () => secret };      // the one thing that gets out
})();
say('one.js has run');
