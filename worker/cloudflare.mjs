import app from "../dist/server/index.js";

export default {
  scheduled: app.scheduled,
  fetch(request, env, ctx) {
    // Only the original Sites proxy authenticated this legacy migration header.
    if (request.headers.has("oai-authenticated-user-id")) {
      const headers = new Headers(request.headers);
      headers.delete("oai-authenticated-user-id");
      request = new Request(request, { headers });
    }
    return app.fetch(request, { ...env, BAIDU_PRIMARY: true, TEST_OPEN_SIGNUP: false }, ctx);
  },
};
