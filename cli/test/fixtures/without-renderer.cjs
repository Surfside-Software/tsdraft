// Loaded with --require, this makes the command run as without its optional PNG renderer.
const Module = require("node:module");
const load = Module._load;

Module._load = function (request, ...rest) {
  if (request !== "@resvg/resvg-js") return load.call(this, request, ...rest);
  throw Object.assign(new Error("Cannot find module '@resvg/resvg-js'"), {
    code: "MODULE_NOT_FOUND",
  });
};
