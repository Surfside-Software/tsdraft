import "./exterior.mts";
import { put } from "./draft.mts";
// Both small references use the same geometry as 1/B-5.
export function facade(left = 26.64, base = 20.58, f = 0.091) {
  put("EXTERIOR EAST", left, base, 0, f);
}
