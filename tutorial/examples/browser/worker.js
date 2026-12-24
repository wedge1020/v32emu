// A worker has its own globals, its own event loop, no window and no document.
onmessage = e => {
  const { id, data } = e.data;
  let sum = 0;
  const end = performance.now() + 1000;
  while (performance.now() < end) {}                 // blocking is fine here: the page goes on
  for (const b of data) sum += b;
  postMessage({ id, sum, document: typeof document });
};
