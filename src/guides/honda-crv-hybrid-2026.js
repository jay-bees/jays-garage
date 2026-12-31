// Summarized from the 2026 CR-V Hybrid Owner's Manual (Canadian models).
// `page` is the printed page number; the PDF page is one higher.
const MANUAL_URL = "https://www.honda.ca/Content/ownermanuals/eBizPublication/A/OwnersManual/2026/5/20/e0a080daaf18691080daaf18691086de020a____EN_20260520150358.pdf";
const WARRANTY_GUIDE_URL = "https://www.honda.ca/Content/ownermanuals/eBizPublication/A/WarrantyMaintenanceGuide/2025/3/14/7ab9d3578ef75910e24538d3591087de020a____EN_20250314143747.pdf";

const NO_STEPS = "The owner's manual gives no do-it-yourself steps for this item; use a Honda dealer or qualified technician.";

const ITEMS = [
  {
    key: "engine_oil",
    title: "Engine oil and filter",
    codes: ["A", "0"],
    months: 12,
    page: 636,
    specs: "0W-20 (Honda Genuine, or API SN or higher). 4.0 L with filter, 3.7 L without. Drain bolt torque 40 N·m.",
    summary: "Code A is oil only; code 0 is oil and filter. Change at least yearly if no message appears.",
    // Not from the owner's manual: a widely shared owner procedure for Honda two-motor hybrids.
    mode: {
      title: "Maintenance mode (keeps the engine running)",
      intro: "A hybrid's engine starts and stops on its own. Maintenance mode keeps it running, to warm the oil before draining and to check for leaks after refilling.",
      warning: "Park outdoors or somewhere well ventilated, on level ground, with the parking brake set. Keep your foot on the brake when shifting, and never get under the car while the engine is running.",
      steps: [
        "Start in P with the power off.",
        "Without touching the brake, press the POWER button twice to reach ON (not READY).",
        "In P, press the accelerator fully to the floor twice.",
        "Hold the brake, select N, then press the accelerator fully to the floor twice.",
        "Hold the brake, select P, then press the accelerator fully to the floor twice.",
        "Hold the brake and press POWER. The engine starts and the display should show Maintenance Mode.",
        "When finished, turn the power off. This exits maintenance mode.",
      ],
      note: "Honda's owner's manual does not include this sequence, and it has not been verified on your vehicle. Do steps 2–6 without long pauses. If Maintenance Mode does not appear, turn the power off and start again. Warning lights can be normal while in this mode.",
    },
    steps: [
      "Enter maintenance mode (above), warm the engine to operating temperature, then turn the power off.",
      "Open the hood and remove the oil fill cap.",
      "Remove the screws (turn the slotted ones 90° counter-clockwise) and take off the under cover.",
      "Remove the drain bolt and washer and drain the oil into a suitable container.",
      "For code 0, replace the oil filter. Check the old gasket did not stay on the engine, clean the mating surface and lightly oil the new gasket.",
      "Refit the drain bolt with a new washer.",
      "Add oil, refit the fill cap and start the engine in maintenance mode.",
      "Run for a few minutes and check for leaks. Turn the power off, wait three minutes, check the dipstick and top up if needed.",
      "Refit the under cover, reset the Maintenance Minder and recycle the used oil.",
    ],
  },
  {
    key: "tire_rotation",
    title: "Rotate tires",
    codes: ["1"],
    page: 659,
    specs: "Wheel nut torque 108 N·m (80 lbf·ft) for standard wheels.",
    summary: "Rotate when the dashboard asks.",
    steps: [
      "Follow the rotation diagram in the manual for tires with or without a direction mark.",
      "Keep directional tires on the same side (front to back only), with the arrow pointing forward.",
      "Tighten the wheel nuts to the specified torque.",
      "Recalibrate the tire pressure monitoring system (TPMS).",
    ],
  },
  {
    key: "air_filter",
    title: "Engine air cleaner element",
    codes: ["2"],
    km: 24000,
    condition: "dusty",
    page: 628,
    summary: "Replace when the dashboard asks, or every 24,000 km in dusty conditions.",
  },
  {
    key: "cabin_filter",
    title: "Dust and pollen (cabin) filter",
    codes: ["2"],
    km: 24000,
    condition: "urban_soot",
    page: 664,
    summary: "Replace when the dashboard asks, or every 24,000 km in sooty urban air. Replace sooner in very dusty areas.",
    steps: ["The manual advises contacting a dealer for replacement."],
  },
  {
    key: "transmission_fluid",
    title: "Transmission fluid",
    codes: ["3"],
    km: 76000,
    months: 36,
    condition: "mountain",
    page: 641,
    specs: "Honda HEVF-Type 1 only; about 2.8 L per change (AWD). Do not mix with other fluids.",
    summary: "Replace when the dashboard asks; with regular low-speed mountain driving, every 76,000 km or 3 years.",
    steps: ["Do not check or change this yourself. Have a dealer do it."],
  },
  {
    key: "spark_plugs",
    title: "Spark plugs",
    codes: ["4"],
    page: 721,
    specs: "NGK DILZKAR7G11Y",
    summary: "Replace when the dashboard asks.",
  },
  {
    key: "engine_coolant",
    title: "Replace engine coolant",
    codes: ["5"],
    page: 638,
    specs: "Honda Long Life Antifreeze/Coolant Type 2, 50/50 premix; 5.75 L change capacity.",
    summary: "Replace when the dashboard asks.",
  },
  {
    key: "rear_differential",
    title: "Rear differential fluid",
    codes: ["6"],
    page: 721,
    specs: "Honda DPSF-II; about 1.25 L per change.",
    summary: "Replace when the dashboard asks.",
  },
  {
    key: "brake_fluid",
    title: "Replace brake fluid",
    codes: ["7"],
    months: 36,
    page: 642,
    specs: "Honda Heavy Duty Brake Fluid DOT 3. Never use DOT 5.",
    summary: "Replace when the dashboard asks, and at least every 3 years.",
  },
  {
    key: "brake_service",
    title: "Brake service and inspections",
    codes: ["9"],
    page: 628,
    summary: "Due when the dashboard shows sub-item 9.",
    steps: [
      "Service the front and rear brakes.",
      "Check the expiry date on the temporary tire repair kit bottle.",
      "Inspect tie rod ends, steering gear box and boots, suspension and driveshaft boots.",
      "Inspect brake hoses and lines, all fluid levels and condition, exhaust system, and fuel lines and connections.",
    ],
  },
  {
    key: "tire_check",
    title: "Tire pressure and condition",
    months: 1,
    page: 652,
    summary: "Monthly and before long trips.",
    steps: [
      "Measure pressure when cold (parked 3+ hours) against the driver's doorjamb label.",
      "Look for bumps, cuts, cracks, foreign objects, uneven or excessive wear and damaged valve stems.",
      "If you adjust pressure, recalibrate the TPMS.",
    ],
  },
  {
    key: "brake_fluid_check",
    title: "Check brake fluid level",
    months: 1,
    page: 642,
    specs: "Honda Heavy Duty Brake Fluid DOT 3",
    summary: "Monthly.",
    steps: [
      "Check the level is between MIN and MAX on the reserve tank.",
      "If at or below MIN, have a dealer check for leaks or worn pads as soon as possible.",
    ],
  },
  {
    key: "lights_check",
    title: "Exterior lights",
    months: 1,
    page: 644,
    summary: "Monthly.",
    steps: [
      "Check that all exterior lights work.",
      "Most are LED assemblies that a dealer replaces; the rear turn signal uses a WY21W bulb.",
    ],
  },
  {
    key: "battery_check",
    title: "12-volt battery terminals",
    months: 1,
    page: 661,
    summary: "Check for corrosion monthly.",
    steps: [
      "Wear eye protection and protective clothing; keep sparks and flames away.",
      "Clean corrosion with baking soda and water, wipe with a damp towel, dry, and grease the terminals.",
      "If disconnecting, remove negative (−) first and reconnect it last. Never disconnect during a system update.",
    ],
  },
  {
    key: "wiper_check",
    title: "Wiper blades",
    months: 6,
    page: 648,
    summary: "Check at least every 6 months; replace if streaking or noisy.",
    steps: [
      "Set power to ON then VEHICLE OFF, and within 10 seconds hold the wiper switch in MIST for over 2 seconds to reach the maintenance position.",
      "Lift the front arms, press the lock tab, slide the old blade off and click the new one on.",
      "Lower the arms, set power to ON and press MIST once to park them.",
      "For the rear wiper, follow the rubber replacement steps on manual pages 650–651.",
    ],
  },
].map((item) => ({ ...item, steps: item.steps || [NO_STEPS] }));

const CONDITIONS = {
  dusty: "I drive in dusty conditions",
  urban_soot: "I drive mainly in urban areas with heavy soot (industry, diesel traffic)",
  mountain: "I regularly drive in mountains at very low speeds",
};

module.exports = { ITEMS, CONDITIONS, MANUAL_URL, WARRANTY_GUIDE_URL };
