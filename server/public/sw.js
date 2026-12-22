/* Scramjet service worker. Must live at the site root so its scope covers /~/sj/ (the proxy prefix).
   It only intercepts requests under that prefix; everything else on the site is left alone. */

// Scramjet's bundle captures URL.createObjectURL / revokeObjectURL at load time, but service workers
// don't expose them, so the load would throw. Blob URLs are only ever made in pages, never here.
if (typeof URL.createObjectURL !== "function") URL.createObjectURL = () => { throw new Error("createObjectURL is unavailable in a service worker"); };
if (typeof URL.revokeObjectURL !== "function") URL.revokeObjectURL = () => {};

importScripts("/scramjet/scramjet.js", "/controller/controller.sw.js");

addEventListener("fetch", (event) => {
  if ($scramjetController.shouldRoute(event)) {
    event.respondWith($scramjetController.route(event));
  }
});
