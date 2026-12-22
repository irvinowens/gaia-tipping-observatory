// =============================================================================
// GAIA Open Flux Chamber v1 — Parametric Bastviken Lid, Modular Hinge, Vent &
//                             Floating Wetland Collar CAD (Rev 2.1 Alpha)
// License: CERN-OHL-P-2.0 OR MIT
//
// Print Material: Bright-White ASA (preferred) or UV-PETG — wrap lid_dome in
//                 3 mm closed-cell foam + HVAC UL-181A-P 3M 425 aluminum foil tape
//                 (albedo > 0.90) to prevent solar greenhouse heating!
//                 ZERO silicone rubber, RTV sealant, or silicone grease!
//
// Print Bed Compatibility (<= 240 x 240 mm Desktop 3D Printers):
//   Hinge tower, lid hinge arm, keyed Oldham crank disk, reed/storm-park bracket,
//   lid magnet ear, 2-piece support-free Xu baffle, and float clamp quadrants are
//   modular pieces (M4/M6 hardware), so ALL printed parts fit <= 240 x 240 mm:
//     - US_8IN_SCH40 (worst-case largest):
//         collar_ring() : 238.10 x 234.10 x 40.0 mm  (<= 240 x 240 mm PASS)
//         lid_dome()    : 234.70 x 224.70 x 141.0 mm (<= 240 x 240 mm PASS)
//     - US_8IN_SDR35:
//         collar_ring() : 232.40 x 228.40 x 40.0 mm  (<= 240 x 240 mm PASS)
//         lid_dome()    : 233.20 x 223.20 x 140.7 mm (<= 240 x 240 mm PASS)
//     - EU_DN200_SN4:
//         collar_ring() : 220.20 x 216.20 x 40.0 mm  (<= 240 x 240 mm PASS)
//         lid_dome()    : 222.20 x 212.20 x 138.7 mm (<= 240 x 240 mm PASS)
//
// Exact Net Dome-Only Cavity Volume (Above PVC Collar Top Rim, Minus 0.150 L
// Internal Sensors + Fan + Diffuser — Zero Double-Counting with collar_height_cm!):
//   NOTE: ring_h = 40.0 mm, pipe_engage_h = 28.0 mm -> upper ring cavity = 12.0 mm
//   (IDENTICAL cavity height to Rev 2.0, preserving exact dome-only volumes!):
//   V_dome_net = V_ring_cav(12.0 mm) + V_gasket_gap(3.5 mm)
//              + V_frustum(h=110.0 mm, d1=collar_id, d2=collar_id-18.0)
//              + V_cone_roof(20.0 deg slope to 32.0 mm apex cap) - 0.150 L
//     - US_8IN_SCH40 (ID=202.7, A=0.03227 m^2):
//         V_ring+gask=0.5002 L, V_frust=3.2438 L, V_cone=0.2986 L, V_gross=4.0426 L
//         => V_dome_net = 3.8926 L (firmware default: 3.893 L)
//         => + 5.0 cm exposed PVC collar (1.6135 L) = 5.5061 L (H_eff = 0.1706 m)
//     - US_8IN_SDR35 (ID=201.2, A=0.03179 m^2):
//         => V_dome_net = 3.8280 L (+ 5.0 cm collar 1.5897 L = 5.4177 L)
//     - EU_DN200_SN4 (ID=190.2, A=0.02841 m^2):
//         => V_dome_net = 3.3711 L (+ 5.0 cm collar 1.4206 L = 4.7917 L)
//
// Rev 2.1 Kinematic & Clearance Guarantees (All Verified Interference-Free):
//   1. Non-overlapping Z bands on collar_ring():
//        z in [0.0,  8.0] : 4x quick-pin lugs at [45, 135, 225, 315] deg
//        z in [9.5, 23.0] : unobstructed 360-deg 13.5 mm hose-clamp band
//        z in [13.0,19.5] : internal 6.5 mm radial EPDM gasket groove
//        z in [24.0,40.0] : +X / -X M4 mounting pads (1.0 mm clear above clamp!)
//   2. Keyed 6 mm x 75 mm 316SS hinge shaft transmits torque through center cheek:
//        lid_hinge_arm() stays strictly inside y in [-18, +9] (ZERO bypass bridge!)
//        oldham_crank_disk() sits purely in coupler bay y in [17.5, 23.0] (ZERO cheek collision!)
//   3. Outboard reed switch at reed_x = -(collar_pad_x + 8.0) aligned coaxially
//        with bolt-on lid_magnet_ear() -> ZERO collar_ring wall intersection!
//   4. Automated seal = 5.4 N lid weight (+ optional 1.5-2.0 N calibrated magnetic
//        catch <= 1.21 N*m total breakaway < 2.01 N*m DS3218MG stall). Manual
//        180-deg draw-latch clevis is STRICTLY Storm-Park / Transport Lock ONLY!
//   5. floating_wetland_collar() lives strictly in z in [-24.0, 0.0] (ZERO overlap
//        with collar_ring z >= 0), parameterized to collar_od, with exact [45,135,225,315]
//        quick-pin alignment and bolt-on 180-deg Box 2 counterweight plate!
// =============================================================================

$fn = 96;

// --- Part Render Selector ---
// "assembly", "assembly_wetland", "collar_ring", "lid_dome",
// "hinge_tower_bracket", "lid_hinge_arm", "oldham_crank_disk",
// "reed_latch_bracket", "lid_magnet_ear", "xu_vent_baffle_lower",
// "xu_vent_baffle_cap", "fan_diffuser", "floating_wetland_collar",
// "box2_counterweight_plate", "soil_collar_printable", "wetland_skirt_printable"
part = "assembly";

// --- Collar Standard Selector ---
// Supported: "US_8IN_SCH40", "US_8IN_SDR35", "EU_DN200_SN4"
collar_standard = "US_8IN_SCH40";

assert(
    collar_standard == "US_8IN_SCH40" ||
    collar_standard == "US_8IN_SDR35" ||
    collar_standard == "EU_DN200_SN4",
    "Unsupported collar_standard! Use US_8IN_SCH40, US_8IN_SDR35, or EU_DN200_SN4."
);

// Exact Pipe OD / ID (mm) and Footprint Area A = pi * (ID/2000)^2 (m^2)
collar_od = (collar_standard == "US_8IN_SCH40") ? 219.1 :
            (collar_standard == "US_8IN_SDR35") ? 213.4 : 200.0;

collar_id = (collar_standard == "US_8IN_SCH40") ? 202.7 :
            (collar_standard == "US_8IN_SDR35") ? 201.2 : 190.2;

collar_area_m2 = (collar_standard == "US_8IN_SCH40") ? 0.03227 :
                 (collar_standard == "US_8IN_SDR35") ? 0.03179 : 0.02841;

// --- Derived Parametric Dimensions (mm) ---
wall_t          = 3.2;
ring_h          = 40.0;      // 28.0 mm PVC engagement skirt + 12.0 mm upper cavity (exact V_dome preserved!)
pipe_engage_h   = 28.0;      // PVC pipe top rim seats solidly against internal step at z = 28.0 mm
ring_od         = max(collar_od + 15.0, collar_id + 26.0);  // 234.1 (SCH40), 228.4 (SDR35), 216.2 (EU)
ring_r          = ring_od / 2.0;

// Non-Overlapping Collar-to-PVC Airtight Radial Seal Z-Bands:
//   Quick-pin lugs     : z in [ 0.0,  8.0]
//   Hose-clamp channel : z in [ 9.5, 23.0] (13.5 mm wide, completely unobstructed 360 deg!)
//   Internal EPDM seal : z in [13.0, 19.5] (6.5 mm tall, centered under hose clamp!)
//   Compliance slits   : z in [ 0.0, 11.5] (4x 1.2 mm slits BELOW EPDM seal -> clamp squeezes skirt cleanly!)
//   +X/-X M4 pads      : z in [24.0, 40.0] (1.0 mm clear above hose clamp!)
radial_gasket_comp_t = 1.8;  // 3.0 mm EPDM compressed to 1.8 mm
radial_gasket_z0     = 13.0;
radial_gasket_h      = 6.5;
clamp_ch_z0          = 9.5;
clamp_ch_w           = 13.5; // 12.7 mm (1/2") 316SS worm-gear hose clamp band channel
clamp_ch_d           = 1.4;
pad_z0               = 24.0;

// Top Lid Seal: 6-8 mm Hollow Tubular EPDM D-Bulb (2-4 N/m -> 1.4-2.7 N total @ 30% comp < 5.4 N lid weight)
r_seal          = collar_id / 2.0 + 6.0;  // 107.35 (SCH40), 106.60 (SDR35), 101.10 (EU)
dbulb_groove_w  = 8.5;
dbulb_groove_d  = 1.5;
gasket_gap_h    = 3.5;       // Compressed seal standoff above collar_ring top deck
bead_w          = 2.2;       // Knife-edge rounded compression bead width (R = 1.1 mm)
bead_r          = bead_w / 2.0;

// Lid Dome Geometry (Rain-Shedding 20 deg Conical Roof)
lid_flange_od   = 2.0 * (r_seal + 5.0);   // 224.7 (SCH40), 223.2 (SDR35), 212.2 (EU)
lid_flange_r    = lid_flange_od / 2.0;
lid_z0          = ring_h + gasket_gap_h;  // 43.5 mm world Z when lid is sealed
frustum_h       = 110.0;
taper_drop      = 18.0;
flat_cap_d      = 32.0;
roof_angle_deg  = 20.0;      // >= 18 deg rain-shedding roof slope
cone_r_base     = (collar_id - taper_drop) / 2.0;
cone_r_top      = flat_cap_d / 2.0;
cone_h          = (cone_r_base - cone_r_top) * tan(roof_angle_deg); // 27.79 mm (SCH40)

// Modular M4 Mounting Interfaces (keeps collar_ring & lid_dome strictly <= 240 x 240 mm)
collar_pad_x    = ring_r + 2.0;        // +/-119.05 mm -> 238.10 mm X-span (SCH40)
lid_hinge_pad_x = lid_flange_r + 4.0;  // +116.35 mm (SCH40)
lid_latch_x     = lid_flange_r + 6.0;  // -118.35 mm -> 234.70 mm X-span (SCH40)
reed_x          = -(collar_pad_x + 8.0); // -127.05 mm (SCH40) -> 8.0 mm OUTBOARD of collar_ring!

// Coaxial Hinge & DS3218MG Servo Kinematics (+8 mm radial insulation clearance!)
insul_clear_r   = lid_flange_r + 8.0;  // +8 mm for 3 mm closed-cell foam + 3M 425 aluminum foil wrap
x_pin           = max(ring_r, insul_clear_r) + 18.0; // 138.35 mm (SCH40)
z_pin           = 81.0;                // 41.0 mm above ring deck (40.0 mm) -> >= 10.0 mm mud clearance!
hinge_pin_d     = 6.3;                 // 6.0 mm 316SS shaft + 0.3 mm clearance in PTFE bushings
shaft_key_d     = 6.15;                // Snug keyed/M3-pinned fit for lid_hinge_arm & oldham_crank_disk

// DS3218MG Servo (40.0 x 20.0 mm face in XZ plane; spline 10.0 mm from +Z end, coaxial along -Y)
servo_body_x     = 20.4;
servo_body_z     = 40.4;
servo_spline_off = 10.0;
servo_center_z   = z_pin - servo_spline_off; // 71.0 mm
servo_face_y     = 30.0;               // Shifted +3 mm -> 14.0 mm wide coupler bay (y = +16..+30)!

// Xu et al. (2006) Dual-Disk Anti-Venturi Wind Baffle (60 mm OD, 10 mm gap, 400-600 um screen)
vent_disk_d     = 60.0;
vent_gap_h      = 10.0;      // Perimeter area = pi * 60 * 10 = 1,885 mm^2 (30-40 mesh 316SS screen!)
vent_tube_od    = 6.4;       // Clearance for 4 mm ID / 6 mm OD PTFE/PU vent tube (L = 150 mm)
vent_z_lid      = 72.0;

// Floating Wetland Collar Spec (OD 520 x ID 220 x 90 mm EVA float + 150 mm skirt + 600-800 g ballast)
float_eva_od    = 520.0;
float_eva_id    = 220.0;
float_eva_h     = 90.0;
float_skirt_h   = 150.0;

// =============================================================================
// PART 1: Collar Adapter Ring (Fits <= 238.1 x 234.1 mm Bed; Clean Z-Bands!)
// =============================================================================
module collar_ring() {
    difference() {
        union() {
            // Main cylindrical adapter body (z in [0, 40])
            cylinder(d = ring_od, h = ring_h);

            // Integrated +X (hinge tower) and -X (reed/storm-park) M4 flat pads (z in [24, 40])
            // Strictly 1.0 mm above the z = [9.5, 23.0] hose-clamp channel!
            translate([collar_pad_x - 12.0, -42, pad_z0])
                cube([12.0, 84, ring_h - pad_z0]);
            translate([-collar_pad_x, -42, pad_z0])
                cube([12.0, 84, ring_h - pad_z0]);

            // 4x Symmetric Quick-Pin / Float-Ring Lugs at [45, 135, 225, 315] deg (z in [0, 8.0])
            // Strictly 1.5 mm below the z = [9.5, 23.0] hose-clamp channel -> ZERO interference!
            for (a = [45, 135, 225, 315]) {
                rotate([0, 0, a])
                    translate([ring_r + 5.5, 0, 0])
                        cylinder(d = 20.0, h = 8.0);
            }
        }

        // 1) Clear inner gas aperture (exact collar_id)
        translate([0, 0, -1])
            cylinder(d = collar_id, h = ring_h + 2);

        // 2) Bottom slip socket over PVC collar (28.0 mm engagement -> leaves exact 12.0 mm upper cavity!)
        translate([0, 0, -1])
            cylinder(d = collar_od + 0.6, h = pipe_engage_h + 1);
        translate([0, 0, -0.1])
            cylinder(d1 = collar_od + 3.0, d2 = collar_od + 0.6, h = 2.5);

        // 3) Internal 360-deg radial EPDM gasket groove (z in [13.0, 19.5], centered under hose clamp!)
        translate([0, 0, radial_gasket_z0])
            cylinder(d = collar_od + 2.0 * radial_gasket_comp_t, h = radial_gasket_h);

        // 4) Unobstructed 360-deg external 316SS worm-gear hose-clamp channel (z in [9.5, 23.0])
        translate([0, 0, clamp_ch_z0])
            difference() {
                cylinder(d = ring_od + 2.0, h = clamp_ch_w);
                cylinder(d = ring_od - 2.0 * clamp_ch_d, h = clamp_ch_w);
            }

        // 5) 4x narrow vertical compliance slits BELOW gasket (z in [0, 11.5]) so hose clamp compresses skirt cleanly!
        for (a = [0, 90, 180, 270]) {
            rotate([0, 0, a])
                translate([collar_od / 2.0 - 1.0, -0.6, -0.5])
                    cube([ring_r - collar_od / 2.0 + 4.0, 1.2, 12.0]);
        }

        // 6) Top locator groove for 6-8 mm hollow tubular EPDM D-bulb seal
        translate([0, 0, ring_h - dbulb_groove_d])
            difference() {
                cylinder(r = r_seal + dbulb_groove_w / 2.0, h = dbulb_groove_d + 1.0);
                cylinder(r = r_seal - dbulb_groove_w / 2.0, h = dbulb_groove_d + 1.0);
            }

        // 7) M4 bolt-on mounting holes (4x on +X pad @ z=28.5/35.5; 2x on -X pad @ z=32.0)
        for (y_off = [-34, 34]) {
            for (z_off = [28.5, 35.5]) {
                translate([collar_pad_x - 14.0, y_off, z_off])
                    rotate([0, 90, 0])
                        cylinder(d = 4.3, h = 16.0);
            }
            translate([-collar_pad_x - 2.0, y_off, 32.0])
                rotate([0, 90, 0])
                    cylinder(d = 4.3, h = 16.0);
        }

        // 8) 4x Quick-pin / M6 stainless bolt holes at [45, 135, 225, 315] deg
        for (a = [45, 135, 225, 315]) {
            rotate([0, 0, a])
                translate([ring_r + 5.5, 0, -1])
                    cylinder(d = 6.4, h = 10.0);
        }
    }
}

// =============================================================================
// PART 2: Bolt-On Hinge Tower, Centered Backstop & Open-Side Coaxial Servo Bracket
//   - Bolts onto collar_ring +X pad (z in [24, 40]) with 4x M4x20 316SS bolts.
//   - Double-shear 6 mm x 75 mm 316SS keyed shaft rides in PTFE bushings inside
//     -Y cheek (y=-27..-20) and center cheek (y=+10..+16), transmitting torque
//     cleanly from oldham_crank_disk (y=+17.5..+23.0) to lid_hinge_arm (y=-18..+9)!
//   - Open-side DS3218MG mount at y=+30..+36 (14 mm coupler bay, zero interference!).
// =============================================================================
module hinge_tower_bracket() {
    tower_x0 = collar_pad_x;
    tower_w  = (x_pin + 22.0) - tower_x0;

    difference() {
        union() {
            // 1) M4 mounting flange plate mating flush against collar_ring +X pad (z in [24, 40])
            translate([tower_x0, -42, pad_z0])
                cube([7.0, 84, ring_h - pad_z0]);

            // 2) Clevis floor bridge (top at z = ring_h = 40.0 mm -> 10.0 mm mud clearance to arm!)
            translate([tower_x0, -27, 30.0])
                cube([tower_w, 54, 10.0]);

            // 3) -Y structural clevis cheek (y in [-27, -20], carries 6 mm 316SS shaft)
            translate([tower_x0 + 4.0, -27, 30.0])
                cube([tower_w - 4.0, 7.0, (z_pin + 14.0) - 30.0]);

            // 4) Center double-shear bearing cheek (y in [+10, +16], carries 6 mm 316SS shaft)
            translate([tower_x0 + 4.0, 10, 30.0])
                cube([tower_w - 4.0, 6.0, (z_pin + 14.0) - 30.0]);

            // 5) Centered 110-deg gravity backstop lug strictly inside y in [-12, +6] (4 mm clear of center cheek!)
            translate([x_pin + 10.0, -12, ring_h])
                cube([12.0, 18, (z_pin - 10.0) - ring_h]);

            // 6) Open-side coaxial DS3218MG servo mounting plate at y in [+30, +36]
            translate([x_pin - 16.0, servo_face_y, servo_center_z - 31.0])
                cube([32.0, 6.0, 62.0]);
            // Gusset connecting clevis floor to servo plate (below coupler bay at z = 30..42)
            translate([x_pin - 16.0, 16, 30.0])
                cube([32.0, servo_face_y - 16.0 + 6.0, 12.0]);
        }

        // 1) 4x M4 mounting holes matching collar_ring +X pad
        for (y_off = [-34, 34]) {
            for (z_off = [28.5, 35.5]) {
                translate([tower_x0 - 1.0, y_off, z_off])
                    rotate([0, 90, 0])
                        cylinder(d = 4.4, h = 12.0);
            }
        }

        // 2) Double-shear 6 mm 316SS shaft bore through -Y cheek and center cheek
        translate([x_pin, -29, z_pin])
            rotate([-90, 0, 0])
                cylinder(d = hinge_pin_d, h = 47.0);

        // 3) DS3218MG body cutout (40.4 mm along Z x 20.4 mm along X, spline at (x_pin, z_pin)!)
        translate([x_pin - servo_body_x / 2.0, servo_face_y - 1.0, servo_center_z - servo_body_z / 2.0])
            cube([servo_body_x, 8.0, servo_body_z]);

        // 4) 4x M3 DS3218MG servo flange mounting bores (+/-24.5 mm along Z, +/-5.0 mm along X)
        for (dx = [-5.0, 5.0]) {
            for (dz = [-24.5, 24.5]) {
                translate([x_pin + dx, servo_face_y - 1.0, servo_center_z + dz])
                    rotate([-90, 0, 0])
                        cylinder(d = 3.2, h = 8.0);
            }
        }

        // 5) Open cable exit slot at bottom of DS3218MG servo cutout (zero wire pinching!)
        translate([x_pin - 3.5, servo_face_y - 1.0, servo_center_z - servo_body_z / 2.0 - 7.0])
            cube([7.0, 8.0, 8.0]);
    }
}

// =============================================================================
// PART 3A: Bolt-On Lid Hinge Arm (Keyed to 6 mm 316SS Shaft — ZERO Cheek Collision!)
//   - Bolts onto lid_dome +X M4 heat-set insert pad (AFTER 3 mm foam + 3M 425 foil!).
//   - 100% of flange, yoke arm, hub, and stop ear stay strictly inside y in [-18, +9]
//     (strictly disjoint from center cheek y in [+10, +16] across 0..360 deg on ALL 3 pipes!).
//   - Keyed to the 6 mm x 75 mm 316SS hinge shaft via M3 cross-pin / set-screw bore.
// =============================================================================
module lid_hinge_arm() {
    arm_x0 = lid_hinge_pad_x;
    arm_z_bot = 50.0; // 10.0 mm mud clearance above clevis floor (z = 40.0 mm) across full 0..110 deg sweep!

    difference() {
        union() {
            // 1) Lid-mounting flange mating to lid_dome +X pad (strictly y in [-18, +9], z = 50..84 mm!)
            translate([arm_x0, -18, arm_z_bot])
                cube([7.0, 27.0, 34.0]);

            // 2) Structural yoke arm reaching x_pin (strictly y in [-18, +9] inside clevis!)
            translate([arm_x0, -18, z_pin - 10.0])
                cube([(x_pin - arm_x0), 27.0, 20.0]);
            // Diagonal stiffening web (>= z = 50.0 mm -> 10.0 mm mud clearance!)
            hull() {
                translate([arm_x0, -14, arm_z_bot])
                    cube([7.0, 22.0, 8.0]);
                translate([x_pin - 8.0, -14, z_pin - 10.0])
                    cube([8.0, 22.0, 8.0]);
            }

            // 3) Main keyed 6 mm shaft hub barrel (y in [-18, +9])
            translate([x_pin, -18, z_pin])
                rotate([-90, 0, 0])
                    cylinder(d = 20.0, h = 27.0);

            // 4) 110-deg stop ear strictly inside y in [-12, +6] (4 mm clear of center cheek!)
            translate([x_pin - 4.0, -12, z_pin])
                cube([8.0, 18.0, 20.0]);
        }

        // 1) 4x M4 bolt clearance bores to lid_dome +X heat-set brass inserts (y = -12, +3)
        for (y_off = [-12, 3]) {
            for (z_off = [56.0, 76.0]) {
                translate([arm_x0 - 1.0, y_off, z_off])
                    rotate([0, 90, 0])
                        cylinder(d = 4.4, h = 10.0);
            }
        }

        // 2) Keyed 6 mm 316SS hinge shaft bore (snug fit)
        translate([x_pin, -20, z_pin])
            rotate([-90, 0, 0])
                cylinder(d = shaft_key_d, h = 31.0);

        // 3) M3 cross-pin / set-screw bore locking lid_hinge_arm onto the 6 mm 316SS shaft!
        translate([x_pin - 12.0, -4.5, z_pin])
            rotate([0, 90, 0])
                cylinder(d = 3.2, h = 24.0);
    }
}

// =============================================================================
// PART 3B: Keyed Oldham Crank Disk (Mounted on +Y End of 6 mm Shaft in Coupler Bay!)
//   - Sits strictly in open coupler bay y in [+17.0, +23.0] (1.0 mm clear of center
//     cheek at y = +16, 7.0 mm clear of servo plate at y = +30 -> ZERO collision 0..360 deg!).
//   - Cross-pinned (M3) to the +Y end of the 6 mm x 75 mm 316SS shaft.
//   - Radial 4.4 mm slot (r = 11..19 mm) engages 4 mm pin on DS3218MG 25T aluminum horn
//     -> pure torque transmission, ZERO radial load on servo bearings!
// =============================================================================
module oldham_crank_disk() {
    disk_y0 = 17.5;
    disk_t  = 5.5;

    difference() {
        union() {
            // Circular Oldham crank disk (OD 44 mm -> clears gusset z=42 by 17 mm!)
            translate([x_pin, disk_y0, z_pin])
                rotate([-90, 0, 0])
                    cylinder(d = 44.0, h = disk_t);
            // Reinforced M3 cross-pin shaft hub collar (y in [16.8, 24.0])
            translate([x_pin, disk_y0 - 0.7, z_pin])
                rotate([-90, 0, 0])
                    cylinder(d = 16.0, h = disk_t + 1.4);
        }

        // 1) Keyed 6 mm 316SS shaft bore
        translate([x_pin, disk_y0 - 2.0, z_pin])
            rotate([-90, 0, 0])
                cylinder(d = shaft_key_d, h = disk_t + 4.0);

        // 2) M3 cross-pin / set-screw bore locking disk to 6 mm shaft (at y = 20.25)
        translate([x_pin - 10.0, disk_y0 + disk_t / 2.0, z_pin])
            rotate([0, 90, 0])
                cylinder(d = 3.2, h = 20.0);

        // 3) Radial Oldham drive slot (r = 11..19 mm along +X) for 4 mm drive pin on 25T servo horn
        hull() {
            translate([x_pin + 11.0, disk_y0 - 1.0, z_pin])
                rotate([-90, 0, 0])
                    cylinder(d = 4.4, h = disk_t + 2.0);
            translate([x_pin + 19.0, disk_y0 - 1.0, z_pin])
                rotate([-90, 0, 0])
                    cylinder(d = 4.4, h = disk_t + 2.0);
        }
    }
}

// =============================================================================
// PART 4A: Bolt-On Outboard Reed Switch & Manual Storm-Park Lock Bracket (-X, 180 deg)
//   - Through-drilled 6.5 mm reed bore at reed_x = -(collar_pad_x + 8.0) -> 100%
//     OUTBOARD of collar_ring wall & hose clamp (ZERO solid interference!).
//   - Optional calibrated 1.5-2.0 N magnetic rim catch recess (<= 0.51 N*m breakaway
//     + 0.70 N*m gravity = 1.21 N*m < 2.01 N*m DS3218MG stall torque!).
//   - Clevis ears accept a MANUAL Storm-Park / Transport draw latch ONLY — MUST be
//     unlatched during automated 48-closures/day logging!
// =============================================================================
module reed_latch_bracket() {
    b_x0 = -collar_pad_x;

    difference() {
        union() {
            // 1) M4 mounting flange mating flush against collar_ring -X pad (z in [24, 40])
            translate([b_x0 - 7.0, -42, pad_z0])
                cube([7.0, 84, ring_h - pad_z0]);

            // 2) Outboard reed switch housing boss (x in [reed_x - 8, b_x0], y in [-12, +17] -> 100% encases y=+13 catch pocket!)
            translate([reed_x - 8.0, -12, 0])
                cube([b_x0 - (reed_x - 8.0), 29, ring_h]);

            // 3) MANUAL Storm-Park / Transport Lock clevis ears (y = +/-20, z in [24, 40])
            //    WARNING: Unlatch during automated logging (manual latch locks lid shut!).
            for (sy = [-1, 1]) {
                translate([b_x0 - 24.0, sy * 20.0 - 3.5, pad_z0])
                    cube([24.0, 7.0, ring_h - pad_z0]);
            }
        }

        // 1) 2x M4 mounting holes matching collar_ring -X pad (z = 32.0)
        for (y_off = [-34, 34]) {
            translate([b_x0 - 10.0, y_off, 32.0])
                rotate([0, 90, 0])
                    cylinder(d = 4.4, h = 14.0);
        }

        // 2) THROUGH-DRILLED 6.5 mm waterproof reed switch bore at exact outboard reed_x!
        translate([reed_x, 0, -1])
            cylinder(d = 6.5, h = ring_h + 2);

        // 3) Optional calibrated 1.5-2.0 N magnetic catch pocket (off-center at y = +13, recessed 3 mm below top)
        translate([reed_x, 13.0, ring_h - 3.0])
            cylinder(d = 5.2, h = 3.5);

        // 4) Manual Storm-Park draw-latch M4 pivot bore across both clevis ears
        translate([b_x0 - 16.0, -26, 34.0])
            rotate([-90, 0, 0])
                cylinder(d = 4.3, h = 52.0);
    }
}

// =============================================================================
// PART 4B: Bolt-On Lid Magnet Ear & Storm-Park Striker (-X, 180 deg)
//   - Bolts to lid_dome -X M4 heat-set brass inserts -> keeps lid_dome <= 234.7 mm!
//   - Positions epoxy-potted 4x2 mm N35 reed magnet at exact x = reed_x (coaxial!).
// =============================================================================
module lid_magnet_ear() {
    ear_x_in  = -lid_latch_x;       // Mates flush against lid_dome -X pad face
    ear_x_out = reed_x - 7.0;       // Extends cleanly over outboard reed_x

    difference() {
        union() {
            // 1) M4 mounting flange mating against lid_dome -X pad (z = lid_z0 + [4..22])
            translate([ear_x_in - 6.0, -22, lid_z0 + 4.0])
                cube([6.0, 44, 18.0]);

            // 2) Outboard magnet carrier arm + Manual Storm-Park striker bar (y in [-16, +18] -> 2.4 mm solid wall past y=+13 catch!)
            translate([ear_x_out, -16, lid_z0])
                cube([ear_x_in - ear_x_out, 34, 12.0]);
        }

        // 1) 2x M4 clearance holes to lid_dome -X heat-set brass inserts
        for (y_off = [-14, 14]) {
            translate([ear_x_in - 8.0, y_off, lid_z0 + 13.0])
                rotate([0, 90, 0])
                    cylinder(d = 4.4, h = 10.0);
        }

        // 2) 4x2 mm N35 reed magnet recess at EXACT x = reed_x (pot w/ EPOXY, NEVER silicone!)
        translate([reed_x, 0, lid_z0 - 0.5])
            cylinder(d = 4.3, h = 2.6);

        // 3) Optional calibrated 1.5-2.0 N magnetic catch mating steel washer / magnet seat (y = +13)
        translate([reed_x, 13.0, lid_z0 - 0.5])
            cylinder(d = 5.2, h = 2.6);

        // 4) Manual Storm-Park striker notch on top edge (for manual transport/storm lock ONLY!)
        translate([ear_x_out - 1.0, -10, lid_z0 + 7.0])
            cube([6.0, 20, 6.0]);
    }
}

// =============================================================================
// PART 5: Rain-Shedding Chamber Lid Dome (Fits <= 234.7 x 224.7 mm Bed!)
//   - Real 2.2 mm rounded knife-edge bead (R = 1.1 mm) for 6-8 mm hollow EPDM D-bulb!
//   - 20.0 deg sloped conical roof (>= 18 deg) sheds rain cleanly!
//   - Blind d = 5.6 mm bosses on +X & -X pads for M4 x 6-8 mm heat-set brass inserts
//     (zero through-wall bolt holes -> 100% airtight headspace!).
// =============================================================================
module lid_dome() {
    outer_r_bot  = collar_id / 2.0 + wall_t;
    outer_r_top  = cone_r_base + wall_t;
    outer_r_cap  = cone_r_top + wall_t;
    outer_cone_h = cone_h;

    difference() {
        union() {
            // 1) Base compression flange ring
            cylinder(d = lid_flange_od, h = 5.0);

            // 2) Real 2.2 mm wide rounded knife-edge compression bead rib (R = 1.1 mm)
            rotate_extrude($fn = 96)
                translate([r_seal, 0, 0]) {
                    translate([0, -bead_r]) circle(r = bead_r, $fn = 24);
                    translate([-bead_r, -bead_r]) square([bead_w, bead_r + 0.5]);
                }

            // 3) Tapered frustum shell
            translate([0, 0, 4.5])
                cylinder(r1 = outer_r_bot, r2 = outer_r_top, h = frustum_h - 4.5);

            // 4) >= 18 deg (20.0 deg exact) rain-shedding conical dome roof
            translate([0, 0, frustum_h])
                cylinder(r1 = outer_r_top, r2 = outer_r_cap, h = outer_cone_h + wall_t);

            // 5) +X M4 heat-set insert pad for lid_hinge_arm() (strictly y in [-18, +9] -> ZERO cheek collision!)
            translate([outer_r_bot - 6.0, -18, 6.5])
                cube([lid_hinge_pad_x - (outer_r_bot - 6.0), 27.0, 34.0]);

            // 6) -X M4 heat-set insert pad for bolt-on lid_magnet_ear() (flush at x = -lid_latch_x)
            translate([-lid_latch_x, -22, 4.0])
                cube([lid_latch_x - (outer_r_bot - 6.0), 44, 18.0]);

            // 7) PG7 waterproof cable bulkhead boss on hinge-side wall (+X, -18 deg, z = 24)
            rotate([0, 0, -18])
                translate([outer_r_bot - 4.0, 0, 24.0])
                    rotate([0, 90, 0])
                        cylinder(d = 22.0, h = 10.0);

            // 8) External Xu vent bulkhead boss at +Y (90 deg)
            rotate([0, 0, 90])
                translate([outer_r_bot - 10.0, 0, vent_z_lid])
                    rotate([0, 90, 0])
                        cylinder(d = 16.0, h = 16.0);

            // 9) Internal STEMMA QT Sensor Mounting Bosses (SCD-41, SHT45, BMP580 @ z = 62 mm)
            for (ang = [150, 210]) {
                rotate([0, 0, ang])
                    translate([cone_r_base - 4.0, 0, 62.0])
                        cube([10.0, 32.0, 8.0], center = true);
            }

            // 10) Internal Tangential Fan Diffuser Mounting Tabs (2x M3 @ -Y / 270 deg, z = 65 mm)
            rotate([0, 0, 270])
                translate([cone_r_base - 4.0, 0, 65.0])
                    cube([10.0, 44.0, 8.0], center = true);

            // 11) Internal Baffled TGS2611-E00 Pocket Boss near Dome Apex (>= 80 mm downstream of SHT45!)
            translate([0, 0, frustum_h + outer_cone_h - 14.0])
                difference() {
                    cylinder(d = 28.0, h = 14.0);
                    translate([0, 0, -1]) cylinder(d = 22.0, h = 13.0);
                    for (a = [0, 90, 180, 270])
                        rotate([0, 0, a]) translate([0, 0, 5.0]) cube([30.0, 5.0, 6.0], center = true);
                }
        }

        // 1) Exact hollow headspace cavity: frustum (110 mm) + 20 deg conical roof (27.79 mm)
        translate([0, 0, -1.0])
            cylinder(d1 = collar_id, d2 = collar_id - taper_drop, h = frustum_h + 1.0);
        translate([0, 0, frustum_h - 0.1])
            cylinder(r1 = cone_r_base, r2 = cone_r_top, h = cone_h + 0.1);

        // 2) 4x blind M4 heat-set brass insert bores (d = 5.6 mm x 9.0 mm deep) on +X pad (y = -12, +3)
        for (y_off = [-12, 3]) {
            for (z_off = [56.0 - lid_z0, 76.0 - lid_z0]) {
                translate([lid_hinge_pad_x - 9.0, y_off, z_off])
                    rotate([0, 90, 0])
                        cylinder(d = 5.6, h = 10.0);
            }
        }

        // 3) 2x blind M4 heat-set brass insert bores (d = 5.6 mm x 9.0 mm deep) on -X pad for lid_magnet_ear()
        for (y_off = [-14, 14]) {
            translate([-lid_latch_x - 1.0, y_off, 13.0])
                rotate([0, 90, 0])
                    cylinder(d = 5.6, h = 10.0);
        }

        // 4) PG7 waterproof cable gland bulkhead bore (12.5 mm)
        rotate([0, 0, -18])
            translate([outer_r_bot - 10.0, 0, 24.0])
                rotate([0, 90, 0])
                    cylinder(d = 12.5, h = 24.0);

        // 5) Side Xu vent bulkhead bore (6.4 mm for 6 mm OD / 4 mm ID PTFE vent tube)
        rotate([0, 0, 90])
            translate([cone_r_base - 8.0, 0, vent_z_lid])
                rotate([0, 90, 0])
                    cylinder(d = vent_tube_od, h = 32.0);

        // 6) M2.5 sensor boss pilot holes & M3 fan diffuser mounting holes
        for (ang = [150, 210]) {
            rotate([0, 0, ang])
                for (y_s = [-10, 10])
                    translate([cone_r_base - 5.0, y_s, 56.0])
                        cylinder(d = 2.6, h = 12.0);
        }
        rotate([0, 0, 270])
            for (y_f = [-16, 16])
                translate([cone_r_base - 5.0, y_f, 59.0])
                    cylinder(d = 3.2, h = 12.0);
    }
}

// =============================================================================
// PART 6A & 6B: 2-Piece Support-Free External 60 mm Dual-Disk Xu Wind Baffle
//   - Prints 100% flat without internal supports!
//   - Wrap 400-600 um (30-40 mesh) 316SS screen cleanly around the 10 mm gap
//     (~1,885 mm^2 area -> zero capillary plug!), then snap/epoxy cap onto pins.
//   - Connects to lid_dome side bore via drainable 150 mm x 4 mm ID / 6 mm OD
//     PTFE tube pushed directly into the 6.2 mm bottom socket!
// =============================================================================
module xu_vent_baffle_lower() {
    difference() {
        union() {
            // Lower aerodynamic disk + 1.4 mm perimeter mesh-retention lip
            cylinder(d = vent_disk_d, h = 2.6);
            difference() {
                translate([0, 0, 2.6]) cylinder(d = vent_disk_d, h = 1.4);
                translate([0, 0, 2.5]) cylinder(d = vent_disk_d - 3.0, h = 1.6);
            }
            // 3x slim aerodynamic standoffs (10.0 mm gap) + 2.5 mm top alignment pegs
            for (a = [0, 120, 240]) {
                rotate([0, 0, a]) {
                    translate([vent_disk_d / 2.0 - 6.0, 0, 2.6])
                        cylinder(d = 4.6, h = vent_gap_h);
                    translate([vent_disk_d / 2.0 - 6.0, 0, 2.6 + vent_gap_h])
                        cylinder(d = 2.6, h = 2.2);
                }
            }
            // Bottom flush PTFE tube coupling boss (accepts 6 mm OD / 4 mm ID PTFE tube cleanly!)
            translate([0, 0, -10.0])
                cylinder(d = 12.0, h = 10.0);
        }
        // 4.0 mm ID flush vent port through lower disk + 6.2 mm x 8.0 mm PTFE tube socket
        translate([0, 0, -11.0])
            cylinder(d = 4.2, h = 15.0);
        translate([0, 0, -10.5])
            cylinder(d = 6.2, h = 8.5);
    }
}

module xu_vent_baffle_cap() {
    // Print upside-down (flat top face on bed -> ZERO supports!)
    difference() {
        union() {
            cylinder(d = vent_disk_d, h = 2.6);
            difference() {
                translate([0, 0, -1.4]) cylinder(d = vent_disk_d, h = 1.4);
                translate([0, 0, -1.5]) cylinder(d = vent_disk_d - 3.0, h = 1.6);
            }
            for (a = [0, 120, 240]) {
                rotate([0, 0, a])
                    translate([vent_disk_d / 2.0 - 6.0, 0, -2.4])
                        cylinder(d = 6.2, h = 2.4);
            }
        }
        for (a = [0, 120, 240]) {
            rotate([0, 0, a])
                translate([vent_disk_d / 2.0 - 6.0, 0, -2.6])
                    cylinder(d = 2.9, h = 3.2);
        }
    }
}

// =============================================================================
// PART 7: Tangential Mixing Fan Diffuser Bracket (30x30 mm Fan on EPDM Grommets)
// =============================================================================
module fan_diffuser() {
    difference() {
        union() {
            cube([38, 38, 3.0], center = true);
            translate([0, 16, 10])
                rotate([35, 0, 0])
                    cube([38, 22, 2.4], center = true);
            translate([0, -19, 0])
                cube([44, 8, 3.0], center = true);
        }
        cylinder(d = 28.0, h = 10, center = true);
        for (x = [-12, 12], y = [-12, 12]) {
            translate([x, y, 0])
                cylinder(d = 4.5, h = 10, center = true); // EPDM vibration grommets
        }
        for (x = [-16, 16]) {
            translate([x, -19, 0])
                cylinder(d = 3.4, h = 10, center = true);
        }
    }
}

// =============================================================================
// PART 8A & 8B: Upgraded Floating Wetland Collar (Strictly z in [-24, 0]!)
//   - Lives 100% BELOW z = 0.0 -> ZERO vertical interference with collar_ring (z >= 0)!
//   - Inner skirt bore parameterized to collar_od + 0.6 (works on SCH40, SDR35 & EU_DN200!).
//   - 4x quadrants rotated by q * 90 -> each quadrant's 45 deg bisector aligns
//     0.000 mm dead-center under collar_ring's [45, 135, 225, 315] deg quick-pin lugs!
//   - Bolt-on box2_counterweight_plate() spans across the 180 deg (-X) splice seam!
// =============================================================================
module floating_wetland_collar_quadrant() {
    clamp_id = collar_od + 0.6;        // Parameterized to exact collar_standard!
    clamp_od = 300.0;                  // Rigid clamping flange over OD 520 mm EVA float
    flange_t = 8.0;

    difference() {
        union() {
            // 90-deg rigid clamping quadrant (z in [-8, 0]) + DOWNWARD inner skirt lip (z in [-24, 0])
            intersection() {
                union() {
                    translate([0, 0, -flange_t])
                        cylinder(d = clamp_od, h = flange_t);
                    translate([0, 0, -24.0])
                        cylinder(d = clamp_id + 14.0, h = 24.0);
                }
                translate([0, 0, -26.0]) cube([clamp_od, clamp_od, 28.0]);
            }
            // Downward radial splice flanges along 0 deg & 90 deg seams (z in [-18, 0], recessed into EVA!)
            translate([clamp_id / 2.0 + 6.0, 0, -18.0])
                cube([36.0, 10.0, 18.0]);
            translate([0, clamp_id / 2.0 + 6.0, -18.0])
                cube([10.0, 36.0, 18.0]);
        }

        // 1) Clear inner bore for exact collar_standard submerged 150 mm PVC skirt
        translate([0, 0, -26.0])
            cylinder(d = clamp_id, h = 28.0);

        // 2) Exact 45 deg bisector quick-pin bore (0.000 mm aligned to collar_ring [45,135,225,315] lugs!)
        rotate([0, 0, 45]) {
            translate([ring_r + 5.5, 0, -10.0])
                cylinder(d = 6.5, h = 12.0);
            // Outer M6 316SS through-bolt clamping 90 mm EVA float + 600-800 g bottom ballast rod!
            translate([clamp_od / 2.0 - 16.0, 0, -10.0])
                cylinder(d = 6.5, h = 12.0);
        }

        // 3) M6 quadrant-to-quadrant splice bolt holes (below flange at z = -13.0)
        translate([clamp_id / 2.0 + 24.0, -1, -13.0])
            rotate([-90, 0, 0]) cylinder(d = 6.4, h = 14.0);
        translate([-1, clamp_id / 2.0 + 24.0, -13.0])
            rotate([0, 90, 0]) cylinder(d = 6.4, h = 14.0);

        // 4) Pair of M5 mounting holes near 0 deg & 90 deg edges for bolt-on box2_counterweight_plate()
        translate([clamp_od / 2.0 - 14.0, 18.0, -10.0])
            cylinder(d = 5.4, h = 12.0);
        translate([18.0, clamp_od / 2.0 - 14.0, -10.0])
            cylinder(d = 5.4, h = 12.0);
    }
}

module box2_counterweight_plate() {
    // Bolts cleanly across the 180 deg (-X) seam of q=1 & q=2 at z in [-16, -8] (strictly <= 0!)
    // Mounts Box 2 IP65 dry electronics pod 180 deg opposite +X hinge -> <0.9 deg calm heel!
    clamp_r = 150.0;
    difference() {
        translate([-clamp_r - 68.0, -38.0, -16.0])
            cube([88.0, 76.0, 8.0]);
        // Clearance notch straddling the 180 deg downward quadrant splice flange & M6 bolt head (all 3 pipes!)
        translate([-156.0, -13.0, -17.0])
            cube([30.0, 26.0, 10.0]);
        // 2x M5 attachment bores matching q=1 & q=2 outer rim holes at y = +/-18 mm
        for (sy = [-1, 1]) {
            translate([-(clamp_r - 14.0), sy * 18.0, -17.0])
                cylinder(d = 5.4, h = 10.0);
        }
        // 4x M5 Box 2 IP65 enclosure mounting bores
        for (dx = [20.0, 50.0], dy = [-24.0, 24.0]) {
            translate([-clamp_r - dx, dy, -17.0])
                cylinder(d = 5.4, h = 10.0);
        }
    }
}

module floating_wetland_collar() {
    for (q = [0 : 3]) {
        rotate([0, 0, q * 90])
            floating_wetland_collar_quadrant();
    }
    box2_counterweight_plate();
}

// =============================================================================
// PART 10: Optional 3D-Printable Soil Collar & Floating Wetland Skirt (Zero Sawing!)
//   - Print orientation: TOP-RIM DOWN on build plate (z = 0 = dead-flat top rim seating
//     against collar_ring internal shelf at z = 28.0 mm; 0.8 mm x 45 deg outer chamfer
//     prevents first-layer elephant's foot from rolling/slicing radial EPDM gasket!).
//   - Strictly cylindrical inner bore (d = collar_id, ZERO inner chamfer) -> 100.00%
//     identical A_collar, V_dome, V_eff, firmware math, and Lean 4 F7.5 proofs!
//   - 0..55.0 mm smooth uninterrupted OD seal/clamp zone (0..28 mm collar_ring radial
//     EPDM + 28..52 mm floating_wetland_collar inner lip + 3 mm margin).
//   - Material: Bright-White ASA (preferred, enclosed) or UV-PETG ONLY (NO PLA, NO SLA
//     resin VOCs, NO Nylon, NO bare ABS, ZERO silicone).
//   - Slicer: 100% solid concentric perimeters (ZERO sparse infill gas-capacitor voids!),
//     0.20 mm layers, 102% flow, random Z-seam (or wet-sand top 28 mm), XY shrinkage
//     comp (100.5% ASA / 100.2% PETG). Recommend EU_DN200_SN4 or US_8IN_SDR35 for 3D
//     printing (US_8IN_SCH40 8.2 mm wall >1 kg spool -> buy pre-cut PVC stub instead!).
//   - Field rule: Soft loam/compost/turf/wetland ONLY (trowel pre-slit + flat wood push
//     block; NEVER hammer printed rim; hard clay/rocky soil still requires extruded PVC!).
// =============================================================================
printable_collar_h           = 160.0; // Default 160 mm soil collar (5-10 cm insertion + 6-10 cm exposed)
printable_wetland_skirt_h    = 180.0; // 28 mm collar_ring + 24 mm float lip + 128 mm submerged (= 152 mm below ring)
printable_collar_bevel_deg   = 35.0;  // Support-free exterior-only cutting bevel from vertical
printable_collar_nose_t      = 1.5;   // Blunt 1.5 mm nose flat (3-4 perimeters; resists pebble chipping)
printable_collar_top_chamfer = 0.8;   // 0.8 mm x 45 deg outer top-rim anti-elephant's-foot chamfer
printable_collar_seal_zone_h = 55.0;  // Uninterrupted smooth OD band from z = 0 top rim

module printable_collar_depth_tick(z_tick, arc_deg = 15.0) {
    // 4x raised 0.6 mm exterior ribs at 45 deg diagonals (0 mm XY bbox growth, 45 deg support-free,
    // zero wall thinning or Z-layer notch stress riser!).
    r_od = collar_od / 2.0;
    for (ang = [45, 135, 225, 315]) {
        rotate([0, 0, ang - arc_deg / 2.0])
            rotate_extrude(angle = arc_deg, convexity = 4)
                polygon(points = [
                    [r_od - 0.4, z_tick - 1.0],
                    [r_od,       z_tick - 1.0],
                    [r_od + 0.6, z_tick - 0.4],
                    [r_od + 0.6, z_tick + 0.4],
                    [r_od,       z_tick + 1.0],
                    [r_od - 0.4, z_tick + 1.0]
                ]);
    }
}

module printable_collar_inner_ruler_ticks(h) {
    // Shallow 0.4 mm debossed internal 1 cm ruler ticks (3..10 cm from z = 0 top rim) at 0 & 180 deg
    // so operators can read exact collar_height_cm even when the 90 mm EVA float covers the exterior!
    // (<0.001% volume impact; strictly 0.4 mm deep so 4.5+ mm solid wall remains everywhere.)
    r_id = collar_id / 2.0;
    for (cm = [3 : 10]) {
        z_m = cm * 10.0;
        if (z_m < h - 18.0) {
            arc_d = (cm == 5 || cm == 10) ? 16.0 : 9.0;
            for (ang = [0, 180]) {
                rotate([0, 0, ang - arc_d / 2.0])
                    rotate_extrude(angle = arc_d, convexity = 4)
                        polygon(points = [
                            [r_id - 0.2, z_m - 0.6],
                            [r_id + 0.4, z_m],
                            [r_id - 0.2, z_m + 0.6]
                        ]);
            }
        }
    }
}

module printable_collar_ballast_lugs(z_lug) {
    // 4x external M6 316SS ballast lugs at [45, 135, 225, 315] deg (0.0 mm XY bbox growth!).
    // 45 deg underside gusset prints 100% support-free when oriented top-rim down.
    // 2.75 mm balanced radial wall around 6.5 mm M6 bore (inner & outer) + 4.75 mm side walls.
    r_od    = collar_od / 2.0;
    lug_ext = 12.0;
    lug_w   = 16.0;
    lug_h   = 14.0;
    for (ang = [45, 135, 225, 315]) {
        rotate([0, 0, ang])
            difference() {
                hull() {
                    translate([r_od - 1.0, -lug_w / 2.0, z_lug])
                        cube([lug_ext + 1.0, lug_w, lug_h]);
                    translate([r_od - 1.0, -lug_w / 2.0, z_lug - lug_ext])
                        cube([1.0, lug_w, lug_ext]);
                }
                // Vertical 6.5 mm bore for M6 316SS ballast rod / bolt / UV shackle
                translate([r_od + 6.0, 0, z_lug - lug_ext - 1.0])
                    cylinder(d = 6.5, h = lug_h + lug_ext + 2.0, $fn = 32);
            }
    }
}

module printable_collar_body(h = 160.0, add_depth_ticks = true, add_ballast_lugs = false) {
    r_od    = collar_od / 2.0;
    r_id    = collar_id / 2.0;
    r_tip   = min(r_od, r_id + printable_collar_nose_t);
    h_bevel = (r_od > r_tip) ? (r_od - r_tip) / tan(printable_collar_bevel_deg) : 0.0;
    ch      = printable_collar_top_chamfer;

    assert(h > printable_collar_seal_zone_h + h_bevel + 10.0,
           "printable_collar_h too short to preserve 0..55 mm smooth seal zone + cutting bevel!");

    difference() {
        union() {
            // Strictly manifold solid wall: dead-flat z=0 top rim with 0.8 mm outer anti-elephant's-foot
            // chamfer, strictly cylindrical inner bore (r = r_id), exterior-only 35 deg cutting bevel.
            rotate_extrude(angle = 360, convexity = 4)
                polygon(points = [
                    [r_id,      0.0],
                    [r_od - ch, 0.0],
                    [r_od,      ch],
                    [r_od,      h - h_bevel],
                    [r_tip,     h],
                    [r_id,      h]
                ]);

            // Optional exterior soil insertion depth ticks (5 cm & 8 cm from cutting tip)
            if (add_depth_ticks) {
                z_5cm = h - 50.0;
                z_8cm = h - 80.0;
                if (z_5cm > printable_collar_seal_zone_h + 3.0 && z_5cm < h - h_bevel - 3.0)
                    printable_collar_depth_tick(z_5cm, arc_deg = 15.0);
                if (z_8cm > printable_collar_seal_zone_h + 3.0 && z_8cm < h - h_bevel - 3.0)
                    printable_collar_depth_tick(z_8cm, arc_deg = 25.0);
            }

            // Optional 4x submerged M6 ballast lugs for floating wetland skirt
            if (add_ballast_lugs) {
                z_lug = h - h_bevel - 18.0;
                assert(z_lug - 12.0 > printable_collar_seal_zone_h + 2.0,
                       "Ballast lug gusset encroaches on 0..55 mm smooth seal/clamp zone!");
                printable_collar_ballast_lugs(z_lug);
            }
        }

        // Internal 1 cm height/waterline gauge ticks (3..10 cm from top rim)
        printable_collar_inner_ruler_ticks(h);
    }
}

module soil_collar_printable() {
    printable_collar_body(
        h = printable_collar_h,
        add_depth_ticks = true,
        add_ballast_lugs = false
    );
}

module wetland_skirt_printable() {
    printable_collar_body(
        h = printable_wetland_skirt_h,
        add_depth_ticks = false,
        add_ballast_lugs = true
    );
}

// =============================================================================
// Assembly Dispatcher
// =============================================================================
if (part == "collar_ring") {
    collar_ring();
} else if (part == "lid_dome") {
    lid_dome();
} else if (part == "hinge_tower_bracket") {
    hinge_tower_bracket();
} else if (part == "lid_hinge_arm") {
    lid_hinge_arm();
} else if (part == "oldham_crank_disk") {
    oldham_crank_disk();
} else if (part == "reed_latch_bracket") {
    reed_latch_bracket();
} else if (part == "lid_magnet_ear") {
    lid_magnet_ear();
} else if (part == "xu_vent_baffle_lower") {
    xu_vent_baffle_lower();
} else if (part == "xu_vent_baffle_cap") {
    xu_vent_baffle_cap();
} else if (part == "fan_diffuser") {
    fan_diffuser();
} else if (part == "floating_wetland_collar") {
    floating_wetland_collar_quadrant();
} else if (part == "box2_counterweight_plate") {
    box2_counterweight_plate();
} else if (part == "soil_collar_printable") {
    soil_collar_printable();
} else if (part == "wetland_skirt_printable") {
    wetland_skirt_printable();
} else if (part == "assembly_wetland") {
    color("White") collar_ring();
    color("LightGray") hinge_tower_bracket();
    color("LightGray") reed_latch_bracket();
    color("Silver") translate([0, 0, lid_z0]) lid_dome();
    color("DarkGray") lid_hinge_arm();
    color("DimGray") oldham_crank_disk();
    color("DarkGray") lid_magnet_ear();
    color("GhostWhite")
        translate([0, (collar_id / 2.0 + wall_t) + 36.0, lid_z0 + vent_z_lid + 14.0]) {
            xu_vent_baffle_lower();
            translate([0, 0, 2.6 + vent_gap_h]) xu_vent_baffle_cap();
        }
    // Strictly below z = 0.0 -> ZERO intersection with collar_ring!
    color("SteelBlue") floating_wetland_collar();
    %translate([0, 0, -float_eva_h])
        difference() {
            cylinder(d = float_eva_od, h = float_eva_h);
            translate([0, 0, -1]) cylinder(d = collar_od + 0.6, h = float_eva_h + 2);
        }
    %translate([0, 0, -float_skirt_h])
        difference() {
            cylinder(d = collar_od, h = float_skirt_h);
            translate([0, 0, -1]) cylinder(d = collar_id, h = float_skirt_h + 2);
        }
} else {
    // Default "assembly": Soil Mode Complete Assembly
    color("White") collar_ring();
    color("LightGray") hinge_tower_bracket();
    color("LightGray") reed_latch_bracket();
    color("Silver") translate([0, 0, lid_z0]) lid_dome();
    color("DarkGray") lid_hinge_arm();
    color("DimGray") oldham_crank_disk();
    color("DarkGray") lid_magnet_ear();
    color("GhostWhite")
        translate([0, (collar_id / 2.0 + wall_t) + 36.0, lid_z0 + vent_z_lid + 14.0]) {
            xu_vent_baffle_lower();
            translate([0, 0, 2.6 + vent_gap_h]) xu_vent_baffle_cap();
        }
}
