// The web UI uses RN Animated only. Keep its shared component identity and
// registrations without initializing the unused Reanimated web runtime.
import './animated-interop';
export { AnimatedPressable } from './animated-interop';
