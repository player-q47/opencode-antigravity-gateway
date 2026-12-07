import { Plugin } from "@opencode/plugin"
import { createSetup } from "./src/shaper.js"

export default Plugin.define({
  id: "antigravity-gateway",
  setup: createSetup(),
})
