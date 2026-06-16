export const CAMERA_VIEW = {
  FIRST_PERSON: "first-person",
  THIRD_PERSON: "third-person",
};

export function createCameraView(overrides = {}) {
  return {
    mode: CAMERA_VIEW.THIRD_PERSON,
    ...overrides,
  };
}

export function toggleCameraView(cameraView) {
  return {
    ...cameraView,
    mode:
      cameraView.mode === CAMERA_VIEW.THIRD_PERSON
        ? CAMERA_VIEW.FIRST_PERSON
        : CAMERA_VIEW.THIRD_PERSON,
  };
}

export function getCameraRig({ cameraView, player }) {
  const forward = getForwardVector(player.angle);

  if (cameraView.mode === CAMERA_VIEW.FIRST_PERSON) {
    return {
      fov: 74,
      showFullPlayerModel: false,
      position: {
        x: player.x + forward.x * 0.2,
        y: player.y + 1.62,
        z: player.z + forward.z * 0.2,
      },
      target: {
        x: player.x + forward.x * 9,
        y: player.y + 1.54,
        z: player.z + forward.z * 9,
      },
    };
  }

  return {
    fov: 62,
    showFullPlayerModel: true,
    position: {
      x: player.x - forward.x * 5.8,
      y: 4.2 + player.y * 0.25,
      z: player.z - forward.z * 5.8,
    },
    target: {
      x: player.x + forward.x * 1.4,
      y: 1.35 + player.y * 0.35,
      z: player.z + forward.z * 1.4,
    },
  };
}

function getForwardVector(angle) {
  const radians = (angle * Math.PI) / 180;

  return {
    x: Math.sin(radians),
    z: -Math.cos(radians),
  };
}
