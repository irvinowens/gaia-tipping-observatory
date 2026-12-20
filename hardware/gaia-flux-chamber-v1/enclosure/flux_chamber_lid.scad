// =============================================================================
// GAIA Open Flux Chamber v1 — Parametric 200 mm Bastviken Lid, Hinge & Vent CAD
// License: CERN-OHL-P-2.0 OR MIT
// Print Material: Bright-White ASA (preferred) or UV-PETG — wrap dome in
//                 aluminized Mylar foil tape (albedo > 0.90) to prevent solar
//                 greenhouse heating! ZERO silicone rubber or RTV sealant!
// Fits: DN200 / 8-inch Schedule 40 / SDR-35 PVC Collar (OD ~219 mm / ID ~200 mm)
// Actuator: DS3218MG Waterproof 20 kg*cm servo elevated >=60 mm above mudline
// =============================================================================

$fn = 96;

// Render selector: "assembly", "collar_ring", "lid_dome", "xu_vent_baffle", "fan_diffuser"
part = "assembly";

// --- Core Parametric Geometry (mm) ---
collar_id       = 200.0;   // DN200 / 8-inch nominal footprint (A = 0.03142 m^2)
collar_od       = 219.1;   // Standard 8-inch Sch-40 PVC OD
wall_t          = 3.2;
ring_h          = 28.0;
gasket_w        = 10.5;    // Groove for 10x6 mm closed-cell EPDM sponge rubber gasket (ZERO silicone!)
gasket_d        = 3.5;

dome_h          = 140.0;   // Effective headspace ~5.4-6.3 L (H_eff ~ 0.17-0.20 m)
hinge_elev_z    = 65.0;    // >= 60 mm above ground/waterline for mud/silt immunity
hinge_pin_d     = 6.3;     // 6 mm 316 SS pin + 0.3 mm loose mud-flush clearance (PTFE/POM bushing)

// Xu et al. (2006) anti-Venturi dual-disk pressure equilibration baffle
vent_disk_d     = 60.0;
vent_gap_h      = 10.0;
vent_tube_od    = 6.4;     // Clearance for 4 mm ID / 6 mm OD PTFE/PU vent tube (L = 150 mm)

// --- Part 1: Collar Adapter Ring w/ EPDM Gasket Groove, Clevis Hinge, Coaxial Servo & EVA Tabs ---
module collar_ring() {
    difference() {
        union() {
            // Outer slip sleeve over 8-inch PVC collar
            cylinder(d = collar_od + 2 * wall_t + 16, h = ring_h);
            // Elevated hinge clevis tower (52 mm total Y-width -> two 7 mm cheek walls around 38 mm slot)
            translate([collar_od / 2 + 12, -26, 0])
                cube([32, 52, hinge_elev_z + 18]);
            // Coaxial side-mounted DS3218MG waterproof servo housing on +Y outer cheek (clear of 0..110 deg lid arm!)
            translate([collar_od / 2 + 6, 26, hinge_elev_z - 14])
                cube([44, 24, 42]);
            // 110-degree gravity open backstop ear on outer cheek rear
            translate([collar_od / 2 + 34, -26, hinge_elev_z - 6])
                cube([14, 7, 12]);
            // Opposite reed/Hall magnetic seal switch pocket (at 180 deg)
            translate([-(collar_od / 2 + 24), -12, ring_h - 14])
                cube([20, 24, 14]);
            // 3x stainless quick-pin lugs rotated to [90, 210, 330] — completely clear of 180 deg reed pocket!
            for (a = [90, 210, 330]) {
                rotate([0, 0, a])
                    translate([collar_od / 2 + 16, 0, 0])
                        cylinder(d = 22, h = 10);
            }
        }
        // Inner clear gas aperture (DN200)
        translate([0, 0, -1])
            cylinder(d = collar_id, h = ring_h + 2);
        // Bottom slip socket onto 8-inch PVC collar (20 mm engagement)
        translate([0, 0, -1])
            cylinder(d = collar_od + 0.8, h = 21);
        // Top 10x6 mm closed-cell EPDM sponge gasket groove
        translate([0, 0, ring_h - gasket_d])
            difference() {
                cylinder(d = collar_id + 2 * gasket_w + 4, h = gasket_d + 1);
                cylinder(d = collar_id + 4, h = gasket_d + 1);
            }
        // 38 mm wide clevis slot (y in [-19, +19]) leaving two 7 mm cheek walls for collision-free 0..110 deg arm sweep!
        translate([collar_od / 2 + 10, -19, ring_h - 1])
            cube([36, 38, hinge_elev_z + 24]);
        // Elevated 6 mm SS hinge pin bore coaxial with servo spline axis
        translate([collar_od / 2 + 26, -30, hinge_elev_z + 6])
            rotate([-90, 0, 0])
                cylinder(d = hinge_pin_d, h = 62);
        // DS3218MG waterproof servo pocket (40.5 x 20.5 mm) cleanly outside +Y cheek wall
        translate([collar_od / 2 + 8, 28, hinge_elev_z - 10])
            cube([40.5, 20.5, 36]);
        // Waterproof reed switch bore (6.5 mm)
        translate([-(collar_od / 2 + 15), 0, ring_h - 8])
            cylinder(d = 6.5, h = 12);
        // Quick-pin / M6 thumbscrew holes at [90, 210, 330]
        for (a = [90, 210, 330]) {
            rotate([0, 0, a])
                translate([collar_od / 2 + 16, 0, -1])
                    cylinder(d = 6.4, h = 14);
        }
    }
}

// --- Part 2: Lightweight Hinged Chamber Lid Dome (Wrap Exterior in Aluminized Mylar!) ---
module lid_dome() {
    difference() {
        union() {
            // Knife-edge EPDM compression flange
            cylinder(d = collar_od + 16, h = 5.0);
            // Tapered dome shell
            translate([0, 0, 5.0])
                cylinder(d1 = collar_od + 6, d2 = collar_id - 18, h = dome_h - 5.0);
            // Hinged arm reaching elevated hinge pin
            translate([collar_od / 2 - 4, -18, 0])
                cube([38, 36, hinge_elev_z - ring_h + 14]);
            // Opposite N52 magnet boss (pot with EPOXY, NEVER silicone!)
            translate([-(collar_od / 2 + 15), 0, 0])
                cylinder(d = 14, h = 10);
        }
        // Hollow headspace cavity
        translate([0, 0, -1])
            cylinder(d1 = collar_id, d2 = collar_id - 24, h = dome_h - wall_t);
        // Hinge pin clearance bore
        translate([collar_od / 2 + 26, -24, hinge_elev_z - ring_h + 6])
            rotate([-90, 0, 0])
                cylinder(d = hinge_pin_d, h = 48);
        // Side Xu vent tube bulkhead bore (6.4 mm)
        rotate([0, 0, 90])
            translate([collar_id / 2 - 12, 0, dome_h * 0.55])
                rotate([0, 90, 0])
                    cylinder(d = vent_tube_od, h = 30);
        // N52 6x3 mm magnet recess
        translate([-(collar_od / 2 + 15), 0, -0.5])
            cylinder(d = 6.4, h = 4.0);
    }
}

// --- Part 3: Xu et al. (2006) Horizontal Dual-Disk Anti-Venturi Wind Baffle ---
module xu_vent_baffle() {
    difference() {
        union() {
            // Lower disk (4 mm ID PTFE vent tube terminates flush at center!)
            cylinder(d = vent_disk_d, h = 2.6);
            // 3x aerodynamic standoffs (10 mm gap; wrap perimeter in 100-mesh 316 SS screen)
            for (a = [0, 120, 240]) {
                rotate([0, 0, a])
                    translate([vent_disk_d / 2 - 6, 0, 2.6])
                        cylinder(d = 4.5, h = vent_gap_h);
            }
            // Upper horizontal wind-shield disk (eliminates Bernoulli suction)
            translate([0, 0, 2.6 + vent_gap_h])
                cylinder(d = vent_disk_d, h = 2.6);
            // Bottom tube barb sleeve
            translate([0, 0, -10])
                cylinder(d = 12, h = 10);
        }
        translate([0, 0, -11])
            cylinder(d = vent_tube_od, h = 14.5);
    }
}

// --- Part 4: Tangential Mixing Fan Diffuser Bracket (30x30 mm Fan on EPDM Grommets) ---
module fan_diffuser() {
    difference() {
        union() {
            cube([38, 38, 3.0], center = true);
            // Curved horizontal air deflector (directs <0.25 m/s swirl parallel to dome, NEVER at soil!)
            translate([0, 16, 10])
                rotate([35, 0, 0])
                    cube([38, 22, 2.4], center = true);
        }
        cylinder(d = 28.0, h = 10, center = true);
        for (x = [-12, 12], y = [-12, 12]) {
            translate([x, y, 0])
                cylinder(d = 4.5, h = 10, center = true);  // Oversized for EPDM vibration grommets
        }
    }
}

// --- Assembly Dispatcher ---
if (part == "collar_ring") {
    collar_ring();
} else if (part == "lid_dome") {
    lid_dome();
} else if (part == "xu_vent_baffle") {
    xu_vent_baffle();
} else if (part == "fan_diffuser") {
    fan_diffuser();
} else {
    color("White") collar_ring();
    color("Silver") translate([0, 0, ring_h]) lid_dome();
    color("GhostWhite") translate([0, collar_od / 2 + 24, ring_h + dome_h * 0.55]) xu_vent_baffle();
}
