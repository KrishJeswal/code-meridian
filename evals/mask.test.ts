import assert from "node:assert/strict";
import { test } from "node:test";
import { mask } from "./mask";

test("masking hides the filename stem and folders named after a role, and nothing else", () => {
  assert.equal(mask("src/services/user.service.js"), "src/dir/file.js");
  assert.equal(mask("src/models/plugins/toJSON.plugin.js"), "src/dir/plugins/file.js");
  assert.equal(mask("components/ui/use-toast.ts"), "dir/ui/file.ts");
  assert.equal(mask("next.config.mjs"), "file.mjs");
  assert.equal(mask("app/(auth)/login/form.tsx"), "app/(auth)/login/file.tsx");
});
