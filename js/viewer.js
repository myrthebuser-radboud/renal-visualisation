// Initialise constants
const viewer = document.querySelector("#viewer");
const controls = document.querySelector("#controls");
const status = document.querySelector("#status");
const panel = document.querySelector("#panel");
const orientationViewer = document.querySelector("#orientation-viewer");
const tooltip = document.querySelector("#hover-tooltip");
const HOVER_OPACITY_THRESHOLD = 0.10;
const segmentOpacities = {};
const languageSelect = document.querySelector("#language-select");

// Set inital language to English if not specified in URL
function getInitialLanguage() {
  const params = new URLSearchParams(window.location.search);
  const requestedLanguage = params.get("lang");

  if (requestedLanguage && translations[requestedLanguage]) {
    return requestedLanguage;
  }

  return "en";
}

let currentLanguage = getInitialLanguage();

// Set current language
function setLanguage(language) {
  if (!translations[language]) return;

  currentLanguage = language;

  const url = new URL(window.location);
  url.searchParams.set("lang", language);

  window.history.replaceState({}, "", url);

  updateTranslations();
}

languageSelect.value = currentLanguage;

// Dropdown menu functionality
languageSelect.addEventListener("change", () => {
  setLanguage(languageSelect.value);
});
updateTranslations();

//Translate labels
function getTranslatedLabel(name) {
  const key = name.toLowerCase();
  return translations[currentLanguage][key] || name;
}

function updateTranslations() {
  const language = translations[currentLanguage];

  document.querySelectorAll("[data-i18n]").forEach(element => {
    const key = element.dataset.i18n;

    if (language[key] !== undefined) {
      element.textContent = language[key];
    }
  });
}

//Functionality for 'hover-over' labels
function getHoverStructure(event) {
  const sceneSymbol = Object.getOwnPropertySymbols(viewer)
    .find(symbol => symbol.description === "scene");

  const hierarchySymbol = Object.getOwnPropertySymbols(viewer.model)
    .find(symbol => symbol.description === "hierarchy");

  const scene = viewer[sceneSymbol];
  const hierarchy = viewer.model[hierarchySymbol];

  // Convert mouse coordinates into normalized device coordinates.
  const rect = viewer.getBoundingClientRect();

  const point = {
    x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
    y: 1 - ((event.clientY - rect.top) / rect.height) * 2
  };

  // Find the intersection with each individual structure.
  const hits = hierarchy.map(node => {
    node.mesh.userData.noHit = false;

    return {
      name: node.name,
      intersection: scene.hitFromPoint(point, node.mesh)
    };
  });

  // Ignore structures below the opacity threshold.
  const eligibleHits = hits.filter(({ name, intersection }) =>
    intersection &&
    (segmentOpacities[name] ?? 1) > HOVER_OPACITY_THRESHOLD
  );

  if (eligibleHits.length === 0) {
    return null;
  }

  // Give lesions priority over the kidney.
  const priority = {
    Cystic: 0,
    Solid: 0,
    Kidney: 1
  };

  eligibleHits.sort((a, b) =>
    (priority[a.name] ?? 1) - (priority[b.name] ?? 1) ||
    a.intersection.distance - b.intersection.distance
  );

  return eligibleHits[0].name;
}
let orientationReady = false;
let syncingCamera = false;
let mainCameraReady = false;

const COLORS = {
  Kidney: "#be6955",
  Cystic: "#ccff66",
  Solid: "#33cc33",
  Artery: "#dc3c3c",
  Veins: "#4664dc",
};

const LABELS = {
  Kidney: "Kidney",
  Cystic: "Simple cyst",
  Solid: "Suspicious mass",
  Artery: "Feeding blood vessels",
  Veins: "Draining blood vessels",
};
viewer.addEventListener("load", () => {
  console.log("Model:", viewer.model);
  console.log("Model methods:", Object.getOwnPropertyNames(
    Object.getPrototypeOf(viewer.model)
  ));
});

viewer.addEventListener("pointermove", (event) => {
  const name = getHoverStructure(event);

  if (!name) {
    tooltip.hidden = true;
    return;
  }

  const displayName = getTranslatedLabel(name);;

  tooltip.textContent = displayName;
  tooltip.hidden = false;

  tooltip.style.left = `${event.clientX + 12}px`;
  tooltip.style.top = `${event.clientY + 12}px`;
});

viewer.addEventListener("pointerleave", () => {
  tooltip.hidden = true;
});

//Sync the orientation viewer with the current view
function syncOrientationView() {
  console.log("Camera ready:", mainCameraReady, orientationReady);
  if (!mainCameraReady || !orientationReady || syncingCamera) return;

  syncingCamera = true;

  try {
    const mainOrbit = viewer.getCameraOrbit();
    const guideOrbit = orientationViewer.getCameraOrbit();

    orientationViewer.cameraOrbit =
      `${mainOrbit.theta}rad ${mainOrbit.phi - 0.0}rad ${guideOrbit.radius}m`;
  } finally {
    syncingCamera = false;
  }
}


orientationViewer.addEventListener("load", () => {
  orientationReady = true;
  syncOrientationView();
});
orientationViewer.addEventListener("error", (event) => {
  console.error("Orientation model error:", event);
});

console.log("Orientation source:", orientationViewer.src);

viewer.addEventListener("camera-change", () => {
  syncOrientationView();
});

function setMaterialOpacity(material, opacity) {
  const pbr = material.pbrMetallicRoughness;
  const color = Array.from(pbr.baseColorFactor);

  pbr.setBaseColorFactor([
    color[0],
    color[1],
    color[2],
    opacity,
  ]);
}

function createSegmentControl(material) {
  const name = material.name || "Unnamed segmentation";
  const displayName = getTranslatedLabel(name);
  const initialColor = COLORS[name] || "#888888";

  const initialFactor = Array.from(
    material.pbrMetallicRoughness.baseColorFactor
  );

  const initialOpacity =
    name === "Kidney" ? 0.4 : (initialFactor[3] ?? 1);

  material.setAlphaMode("BLEND");

  const row = document.createElement("section");
  row.className = "segment-row";

  const heading = document.createElement("div");
  heading.className = "segment-heading";

  const label = document.createElement("label");
  label.className = "segment-name";

  const swatch = document.createElement("span");
  swatch.className = "swatch";
  swatch.style.backgroundColor = initialColor;

  const nameText = document.createElement("span");
  nameText.dataset.i18n = name.toLowerCase();
  nameText.textContent = displayName;

  label.append(swatch, nameText);

  const value = document.createElement("span");
  value.className = "opacity-value";
  value.textContent = `${Math.round(initialOpacity * 100)}%`;

  heading.append(label, value);

  const controlsRow = document.createElement("div");
  controlsRow.className = "segment-controls";

  const slider = document.createElement("input");
  slider.className = "opacity-slider";
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "1";
  slider.value = String(Math.round(initialOpacity * 100));
  slider.setAttribute("aria-label", `${name} opacity`);

  const visibilityLabel = document.createElement("label");
  visibilityLabel.className = "visibility-toggle";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = true;
  checkbox.setAttribute("aria-label", `Show ${name}`);

  visibilityLabel.append(checkbox, " Show");

  let visible = true;

  function updateOpacity() {
    const opacity = Number(slider.value) / 100;
  
    segmentOpacities[name] = visible ? opacity : 0;
  
    setMaterialOpacity(material, segmentOpacities[name]);
    value.textContent = `${slider.value}%`;
  }
  slider.addEventListener("input", () => {
    visible = Number(slider.value) > 0;
    checkbox.checked = visible;
    updateOpacity();
  });

  checkbox.addEventListener("change", () => {
    visible = checkbox.checked;
    slider.value = visible ? "100" : "0";
    updateOpacity();
  });

  controlsRow.append(slider, visibilityLabel);
  row.append(heading, controlsRow);

  updateOpacity();

  return row;
}

viewer.addEventListener("load", () => {
  controls.replaceChildren();

  const materials = viewer.model?.materials ?? [];

  if (materials.length === 0) {
    status.textContent =
      "The model loaded, but no materials were found.";
    return;
  }

  for (const material of materials) {
    controls.append(createSegmentControl(material));
  }

  status.textContent = "";

  requestAnimationFrame(() => {
    mainCameraReady = true;
    syncOrientationView();
  });
});

viewer.addEventListener("error", (event) => {
  console.error("Model loading error:", event);
  status.textContent =
    "Could not load the 3D model. Check the model file path and browser console.";
});

