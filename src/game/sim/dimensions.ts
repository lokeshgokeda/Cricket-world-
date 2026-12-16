/** Real cricket dimensions in metres. World: pitch runs along Z, striker's stumps at +Z, off side of a right-hander is +X. */
export const G = 9.81;
export const PITCH_LENGTH = 20.12;
export const HALF_PITCH = PITCH_LENGTH / 2;
export const STRIKER_STUMPS_Z = HALF_PITCH;
export const BOWLER_STUMPS_Z = -HALF_PITCH;
export const POPPING_CREASE = 1.22;
export const STRIKER_CREASE_Z = STRIKER_STUMPS_Z - POPPING_CREASE;
export const BOWLER_CREASE_Z = BOWLER_STUMPS_Z + POPPING_CREASE;
export const PITCH_WIDTH = 3.05;
export const RETURN_CREASE_HALF = 1.32;
export const STUMP_HEIGHT = 0.711;
export const STUMP_RADIUS = 0.019;
export const WICKET_WIDTH = 0.2286;
export const BAIL_LENGTH = 0.111;
export const BALL_RADIUS = 0.036;
export const BAT_BLADE = 0.56;
export const BAT_HANDLE = 0.29;
export const BAT_WIDTH = 0.108;
export const CIRCLE_RADIUS = 27.43;
/** Where the bat normally meets the ball: a stride in front of the popping crease. */
export const CONTACT_Z = STRIKER_CREASE_Z - 0.2;
