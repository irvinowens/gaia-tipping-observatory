// =============================================================================
// GAIA Open GHG Ground Node v1 — Parametric Louvered Stevenson Radiation Shield
// License: CERN-OHL-P-2.0 OR MIT
// Print Material: Bright/Titanium-White ASA (preferred) or UV-stabilized white PETG
//                 DO NOT print in PLA or dark filament!
// Print Bed Fit: 125 mm outer diameter (fits Prusa MINI, Bambu A1 mini, Ender 3)
// Hardware: 3x M4x160mm A4/316 stainless threaded rods, M4 nyloc nuts + washers,
//           316 stainless 40-60 mesh insect screen cylinder (ID 60 mm x H 65 mm)
// =============================================================================

$fn = 96;

// --- Render selector ---
// "assembly"     : Full stacked visualization
// "top_cap"      : Double-walled upper solar cap + MCU housing lid
// "mcu_housing"  : Sealed Zone-C ESP32-S3 upper electronics chamber + drip-loop cable exit
// "bulkhead"     : Open-topped 12 mm dead-air thermal bulkhead (closed by mcu_housing floor; 100% support-free!)
// "louver"       : Print 5x identical 40-degree louvered annular plates w/ 4.5 mm inner rain dam
// "bottom_baffle": Solid lower albedo/glare baffle w/ matching 40-deg outer rim (zero collision w/ Louver #1!)
// "spacer"       : Print 18x M4 10.4 mm vertical pitch spacers (2.6 mm plate + 10.4 mm spacer = 13.0 mm pitch)
part = "assembly";

// --- Core Parametric Geometry (mm) ---
outer_d         = 125.0;   // Fits 180x180 mm mini print beds
inner_d         = 62.0;    // Sensor chamber diameter (31.5 mm radial rain/sun overhang)
plate_thick     = 2.6;     // Robust 6-perimeter wall thickness (flush with rod bosses!)
louver_angle    = 40.0;    // 40 deg downward exterior slope (blocks low-angle sun & wind-rain)
louver_drop     = 11.0;    // Vertical skirt drop of angled louver rim
drip_lip_h      = 3.0;     // Outer perimeter drip lip
rain_dam_h      = 4.5;     // Upturned inner rain dam around 62 mm central opening
rain_dam_wall   = 2.2;
pitch_z         = 13.0;    // Exact vertical pitch: plate_thick (2.6) + spacer (10.4) = 13.0 mm
num_louvers     = 5;

rod_circle_r    = 44.0;    // 3x M4x160mm stainless rods at 120 deg spacing
rod_hole_d      = 4.5;     // Clearance for M4 threaded rod
boss_d          = 10.0;

mcu_housing_d   = 82.0;    // Zone C upper electronics compartment OD
mcu_housing_h   = 32.0;    // Fits QT Py / Feather / XIAO ESP32-S3 + USB-C right-angle plug
bulkhead_h      = 12.0;    // Dead-air thermal barrier (open-topped, closed by mcu_housing floor)
cable_gland_d   = 12.5;    // PG7 / M12 downward cable gland (enforce >=50 mm U drip loop!)

// --- Helper: 3x M4 Rod Hole Pattern ---
module rod_holes(h = 45, z0 = -5) {
    for (a = [0, 120, 240]) {
        rotate([0, 0, a])
            translate([rod_circle_r, 0, z0])
                cylinder(d = rod_hole_d, h = h);
    }
}

module rod_bosses(h = plate_thick) {
    for (a = [0, 120, 240]) {
        rotate([0, 0, a])
            translate([rod_circle_r, 0, 0])
                cylinder(d = boss_d, h = h);
    }
}

// --- Shared 40-Degree Louver Outer Rim Profile ---
module outer_louver_skirt() {
    translate([0, 0, -louver_drop + plate_thick])
        difference() {
            cylinder(d1 = outer_d, d2 = inner_d + 36, h = louver_drop);
            translate([0, 0, -0.5])
                cylinder(d1 = outer_d - 2 * plate_thick / sin(louver_angle),
                         d2 = inner_d + 36 - 2 * plate_thick / sin(louver_angle),
                         h = louver_drop + 1.0);
        }
    translate([0, 0, -louver_drop + plate_thick - drip_lip_h])
        difference() {
            cylinder(d = outer_d, h = drip_lip_h);
            translate([0, 0, -0.5])
                cylinder(d = outer_d - 4.4, h = drip_lip_h + 1.0);
        }
}

// --- Part 1: Annular Louver Plate (Print 5x; flush 2.6 mm bosses = exact 13.0 mm pitch w/ spacers) ---
module louver_plate() {
    difference() {
        union() {
            cylinder(d = inner_d + 36, h = plate_thick);
            outer_louver_skirt();
            // Upturned 4.5 mm inner rain dam
            translate([0, 0, plate_thick])
                difference() {
                    cylinder(d = inner_d + 2 * rain_dam_wall, h = rain_dam_h);
                    translate([0, 0, -0.5])
                        cylinder(d = inner_d, h = rain_dam_h + 1.0);
                }
            rod_bosses(h = plate_thick);
        }
        translate([0, 0, -20])
            cylinder(d = inner_d, h = 40);
        rod_holes(h = 40, z0 = -20);
    }
}

// --- Part 2: Solid Bottom Glare / Albedo Baffle (Matches 40-deg rim so Louver #1 has full 10.4 mm gap!) ---
module bottom_baffle() {
    difference() {
        union() {
            cylinder(d = inner_d + 36, h = plate_thick);
            outer_louver_skirt();
            // Center standoff ring for Zone-A SHT45 (coldest intake tier)
            translate([0, 0, plate_thick])
                difference() {
                    cylinder(d = inner_d - 2, h = 4.0);
                    translate([0, 0, -0.5])
                        cylinder(d = inner_d - 6.4, h = 5.0);
                }
            // Center pole/tripod boss
            translate([0, 0, -10])
                cylinder(d = 28, h = 10);
            rod_bosses(h = plate_thick);
        }
        // 8x perimeter condensation drain slots (4 mm)
        for (a = [22.5 : 45 : 359]) {
            rotate([0, 0, a])
                translate([inner_d / 2 + 4, 0, -1])
                    cylinder(d = 4.0, h = plate_thick + 5);
        }
        translate([0, 0, -11])
            cylinder(d = 6.4, h = 16);
        rod_holes(h = 30, z0 = -10);
    }
}

// --- Part 3: Open-Topped 12 mm Dead-Air Thermal Bulkhead (100% FDM Support-Free!) ---
// The solid bottom floor of mcu_housing closes this pocket cleanly when stacked on the M4 rods.
module thermal_bulkhead() {
    difference() {
        union() {
            cylinder(d = outer_d - 2, h = plate_thick);
            difference() {
                cylinder(d = mcu_housing_d + 6, h = bulkhead_h);
                translate([0, 0, plate_thick])
                    cylinder(d = mcu_housing_d - 2, h = bulkhead_h - plate_thick + 0.5);
            }
            rod_bosses(h = bulkhead_h);
        }
        // Tight 9 mm JST-SH cable pass-through (seal around cable with non-silicone EPDM grommet)
        translate([14, 0, -1])
            cylinder(d = 9.0, h = bulkhead_h + 2);
        rod_holes(h = bulkhead_h + 10, z0 = -5);
    }
}

// --- Part 4: Zone-C Upper MCU Housing (Full-Height 32 mm M4 Ears + Radial Sidewall Weep Hole) ---
module mcu_housing() {
    difference() {
        union() {
            difference() {
                cylinder(d = mcu_housing_d, h = mcu_housing_h);
                translate([0, 0, plate_thick])
                    cylinder(d = mcu_housing_d - 5.6, h = mcu_housing_h);
            }
            // Full-height 32 mm M4 mounting columns transferring top-cap nut load cleanly to bulkhead
            for (a = [0, 120, 240]) {
                rotate([0, 0, a])
                    hull() {
                        translate([mcu_housing_d / 2 - 4, 0, 0])
                            cylinder(d = boss_d, h = mcu_housing_h);
                        translate([rod_circle_r, 0, 0])
                            cylinder(d = boss_d, h = mcu_housing_h);
                    }
            }
        }
        // Bottom JST-SH pass-through aligned with bulkhead
        translate([14, 0, -1])
            cylinder(d = 9.0, h = plate_thick + 2);
        // Side-low downward-exiting USB-C cable gland hole (PG7 / M12)
        rotate([0, 0, 180])
            translate([mcu_housing_d / 2 - 4, 0, 11])
                rotate([0, 90, 0])
                    cylinder(d = cable_gland_d, h = 10);
        // Radial 2.2 mm sidewall condensation weep hole exiting horizontally to ambient (never blocked!)
        rotate([0, 0, 60])
            translate([mcu_housing_d / 2 - 6, 0, plate_thick + 1.1])
                rotate([0, 90, 0])
                    cylinder(d = 2.2, h = 12);
        rod_holes(h = mcu_housing_h + 10, z0 = -5);
    }
}

// --- Part 5: Double-Walled Top Solar Cap (5 mm Vented Radiant Air Gap) ---
module top_solar_cap() {
    difference() {
        union() {
            cylinder(d = outer_d, h = plate_thick);
            for (a = [0, 120, 240]) {
                rotate([0, 0, a])
                    translate([rod_circle_r, 0, plate_thick])
                        cylinder(d = boss_d, h = 5.0);
            }
            translate([0, 0, plate_thick + 5.0])
                cylinder(d1 = outer_d + 4, d2 = outer_d - 14, h = 8.0);
        }
        rod_holes(h = 30, z0 = -5);
    }
}

// --- Part 6: M4 Vertical Pitch Spacer (Print 18x; exact 10.4 mm -> 13.0 mm stack pitch) ---
module spacer() {
    difference() {
        cylinder(d = 9.0, h = pitch_z - plate_thick);
        translate([0, 0, -0.5])
            cylinder(d = rod_hole_d, h = pitch_z);
    }
}

// --- Assembly Dispatcher ---
if (part == "louver") {
    louver_plate();
} else if (part == "bottom_baffle") {
    bottom_baffle();
} else if (part == "bulkhead") {
    thermal_bulkhead();
} else if (part == "mcu_housing") {
    mcu_housing();
} else if (part == "top_cap") {
    top_solar_cap();
} else if (part == "spacer") {
    spacer();
} else {
    color("White") bottom_baffle();
    for (i = [1 : num_louvers]) {
        color("Snow") translate([0, 0, i * pitch_z]) louver_plate();
    }
    z_bulk = (num_louvers + 1) * pitch_z;
    color("GhostWhite") translate([0, 0, z_bulk]) thermal_bulkhead();
    color("Ivory")      translate([0, 0, z_bulk + bulkhead_h]) mcu_housing();
    color("White")      translate([0, 0, z_bulk + bulkhead_h + mcu_housing_h]) top_solar_cap();
}
