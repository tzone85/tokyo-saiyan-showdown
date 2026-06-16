import { describe, expect, it } from "vitest";
import {
  CAMERA_VIEW,
  createCameraView,
  getCameraRig,
  toggleCameraView,
} from "../src/core/cameraView.js";

describe("camera view toggle", () => {
  const player = { x: 3, y: 1, z: -4, angle: 90 };

  it("starts in third-person view", () => {
    expect(createCameraView().mode).toBe(CAMERA_VIEW.THIRD_PERSON);
  });

  it("toggles between third-person and first-person with C", () => {
    const firstPerson = toggleCameraView(createCameraView());
    const thirdPerson = toggleCameraView(firstPerson);

    expect(firstPerson.mode).toBe(CAMERA_VIEW.FIRST_PERSON);
    expect(thirdPerson.mode).toBe(CAMERA_VIEW.THIRD_PERSON);
  });

  it("puts first-person camera near the player's head and looking forward", () => {
    const rig = getCameraRig({
      cameraView: { mode: CAMERA_VIEW.FIRST_PERSON },
      player,
    });

    expect(rig.position.x).toBeGreaterThan(player.x);
    expect(rig.position.y).toBeCloseTo(player.y + 1.62, 5);
    expect(rig.target.x).toBeGreaterThan(rig.position.x);
    expect(rig.showFullPlayerModel).toBe(false);
  });

  it("keeps third-person camera behind the player", () => {
    const rig = getCameraRig({
      cameraView: { mode: CAMERA_VIEW.THIRD_PERSON },
      player,
    });

    expect(rig.position.x).toBeLessThan(player.x);
    expect(rig.target.x).toBeGreaterThan(player.x);
    expect(rig.showFullPlayerModel).toBe(true);
  });
});
