// Loaded by the website and by desktop clients opening an older copy of the website.
(() => {
 if (typeof refresh !== "function" || typeof state === "undefined" || typeof libraryURL !== "function") return;
 const installed = Symbol.for("atlas.cloudRefresh");
 if (window[installed]) return;
 window[installed] = true;

 const interval = 5000;
 const requestLibrary = refresh;
 let timer, pending, checkingDetail=false, composing = false, retryDelay = interval;

 // Older releases also refresh on a 30-second timer. Reuse the pending read
 // only if a subsequent caller still wants the same account, query and data revision.
 function busyInterface() {
  return composing || !!document.querySelector("#modal[open], #filterPopover");
 }
 function currentQuery() {
  return JSON.stringify([state.user?.id, libraryURL(), libraryMutation]);
 }
 refresh = function (silent = false, ...options) {
  if (silent && pending && !busyInterface() && pending.key === currentQuery()) return pending.promise;
  return requestLibrary(silent, ...options);
 };

 // Older clients swallow read failures inside refresh(). Track only the network
 // calls made with the background poll's AbortSignal so foreground errors keep their original handling.
 if (!requestLibrary.supportsBackground && typeof api === "function") {
  const request = api;
  api = function (path, options = {}) {
   const result = request(path, options), poll = pending;
   if (!poll || !options.signal) return result;
   if (poll.starting && path.startsWith("/api/library?")) poll.signal = options.signal;
   if (poll.signal !== options.signal) return result;
   return result.then(value => {
    if (busyInterface()) throw new DOMException("Background refresh deferred", "AbortError");
    return value;
   }, error => {
    if (error.name === "AbortError") throw error;
    poll.failed = true;
    throw new DOMException("Background refresh failed", "AbortError");
   });
  };
 }

 function schedule(delay = interval) {
  clearTimeout(timer);
  if (!document.hidden && navigator.onLine !== false) timer = setTimeout(check, delay);
 }
 function resume() {
  retryDelay = interval;
  schedule(0);
 }
 async function check() {
  if (document.hidden || navigator.onLine === false) return;
  if (state.user && document.querySelector("#modal[open] [data-watch-revision]") && typeof checkOpenAssetRevision==="function") {
   if(checkingDetail)return;
   checkingDetail=true;
   try { await checkOpenAssetRevision(); retryDelay=interval; }
   catch { retryDelay=Math.min(retryDelay*2,60000); }
   finally { checkingDetail=false; schedule(retryDelay); }
   return;
  }
  if (!state.user || pending || loadingLibraryURL || busyInterface()) {
   schedule();
   return;
  }
  const key = currentQuery();
  if (state.view === "taxonomy" || state.view === "projects") libraryExtrasUpdated = 0;
  const poll = pending = {key, starting:true, failed:false};
  try {
   poll.promise = requestLibrary(true, {background:true});
   poll.starting = false;
   const status = await poll.promise;
   retryDelay = poll.failed || status === false ? Math.min(retryDelay * 2, 60000) : interval;
  } catch {
   retryDelay = Math.min(retryDelay * 2, 60000);
  } finally {
   pending = null;
   schedule(retryDelay);
  }
 }

 document.addEventListener("visibilitychange", resume);
 window.addEventListener("focus", resume);
 window.addEventListener("online", resume);
 window.addEventListener("offline", () => clearTimeout(timer));
 document.addEventListener("close", event => { if (event.target.id === "modal") resume(); }, true);
 document.addEventListener("compositionstart", () => { composing = true; });
 document.addEventListener("compositionend", () => { composing = false; });
 schedule();
})();
